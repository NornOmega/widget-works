// Nigh server: serves the phone client and runs live rooms over WebSocket.
//
//   PORT=8080 node server/index.js
//
// One process holds every room in memory. That is enough for thousands of concurrent
// players; rooms do not survive a restart (a game lasts about six minutes).

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { randomBytes, randomInt, timingSafeEqual, createHash } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import { gzipSync } from "node:zlib";
import { loadDeck, sampleDeck } from "./deck.js";
import { GameError, Room } from "./room.js";
import { DailyBook, DailyError } from "./daily.js";
import { nameProblem } from "./names.js";
import { Metrics, MetricsError, REPORT_REASONS } from "./metrics.js";

const PORT = Number(process.env.PORT ?? 8080);
const DAILY_DIR = process.env.DAILY_DIR ?? fileURLToPath(new URL("../data/daily/", import.meta.url));
const METRICS_DIR = process.env.METRICS_DIR ?? fileURLToPath(new URL("../data/metrics/", import.meta.url));
// The private numbers page, /stats?key=<STATS_KEY>. With no key set, the page does not exist.
const STATS_KEY = process.env.STATS_KEY ?? "";
// The public address, for link previews (https://nighgame.com). Else taken from the request.
const PUBLIC_URL = (process.env.PUBLIC_URL ?? "").replace(/\/+$/, "");
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const SERVER_DIR = fileURLToPath(new URL("./", import.meta.url));
const MAX_ROOMS = 5000;
const MAX_MESSAGE_BYTES = 2048;
const LOBBY_DROP_MS = 2 * 60_000; // a phone gone this long from a lobby leaves it
const ROOM_IDLE_MS = 30 * 60_000; // a room nobody touched for this long is closed
const PING_MS = 5000;
// No vowels, and no letters that read alike (I/L/1, O/0): codes cannot spell words.
const CODE_LETTERS = "BCDFGHJKMNPQRSTVWXZ";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

async function readJSONBody(req, limit = 2048) {
  let size = 0;
  const parts = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new DailyError("Request too large.");
    parts.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
  } catch {
    throw new DailyError("Bad request.");
  }
}

export function startServer({
  port = PORT, deck = loadDeck(), log = console.log, dailyDir = DAILY_DIR, metricsDir = METRICS_DIR, statsKey = STATS_KEY,
} = {}) {
  const rooms = new Map(); // code -> Room
  const sockets = new Map(); // playerId -> ws
  const clock = { now: () => Date.now(), setTimeout, clearTimeout };
  let soloDeck = null;
  const daily = new DailyBook({ deck, dir: dailyDir });
  const metrics = new Metrics({ dir: metricsDir });

  /** Counts (POST /api/event) and question reports (POST /api/report). */
  async function metricsApi(req, res, url) {
    const reply = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method !== "POST") return reply(405, { error: "Use POST." });
      const ip = String(req.headers["fly-client-ip"] ?? req.socket.remoteAddress ?? "");
      const isReport = url.pathname === "/api/report";
      if (!metrics.allow(isReport ? `r:${ip}` : ip, isReport ? 6 : 30)) return reply(429, { error: "Slow down a little." });
      const b = await readJSONBody(req, isReport ? 4096 : 512);
      if (isReport) {
        metrics.report(b);
        return reply(200, { ok: true });
      }
      if (url.pathname === "/api/event") {
        metrics.event(String(b.e ?? ""), b.v);
        return reply(200, { ok: true });
      }
      return reply(404, { error: "Not found" });
    } catch (err) {
      if (err instanceof MetricsError || err instanceof DailyError) return reply(400, { error: err.message });
      log("metrics error", err);
      return reply(500, { error: "Something went wrong." });
    }
  }

  function statsPage(req, res, url) {
    const given = createHash("sha256").update(String(url.searchParams.get("key") ?? "")).digest();
    const want = createHash("sha256").update(statsKey).digest();
    if (!statsKey || !timingSafeEqual(given, want)) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...SECURITY_HEADERS });
    res.end(renderStats(metrics.summary(28), metrics.reports.slice(-100).reverse(), { rooms: rooms.size, players: sockets.size }));
  }

  /** The Daily Challenge API. GET /api/daily?date=&token=, POST /api/daily/{question,answer}, GET /api/daily/stats. */
  async function dailyApi(req, res, url) {
    const reply = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS });
      res.end(JSON.stringify(body));
    };
    try {
      const q = Object.fromEntries(url.searchParams);
      if (req.method === "GET" && url.pathname === "/api/daily") return reply(200, daily.info(q.date, q.token));
      if (req.method === "GET" && url.pathname === "/api/daily/stats") return reply(200, daily.stats(q.date, q.token));
      if (req.method === "POST" && url.pathname === "/api/daily/question") {
        const b = await readJSONBody(req);
        return reply(200, daily.question(b.date, b.token, b.n));
      }
      if (req.method === "POST" && url.pathname === "/api/daily/answer") {
        const b = await readJSONBody(req);
        return reply(200, daily.answer(b.date, b.token, b.n, b.choice));
      }
      return reply(404, { error: "Not found" });
    } catch (err) {
      if (err instanceof DailyError) return reply(400, { error: err.message });
      log("daily error", err);
      return reply(500, { error: "Something went wrong." });
    }
  }

  // ------------------------------------------------------------ static files

  const http = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: sockets.size, questions: deck.size }));
      return;
    }
    if (url.pathname.startsWith("/api/daily")) return dailyApi(req, res, url);
    if (url.pathname === "/api/event" || url.pathname === "/api/report") return metricsApi(req, res, url);
    if (url.pathname === "/stats") return statsPage(req, res, url);
    if (url.pathname === "/solo-deck.json") {
      // Solo runs in the browser (and is saved there), from a sample of the deck.
      // Rebuilt each day so its window of Daily Challenges moves along.
      const today = new Date().toISOString().slice(0, 10);
      if (soloDeck?.day !== today) soloDeck = { day: today, body: gzipSync(JSON.stringify(sampleDeck(deck.raw, undefined, today))) };
      res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-cache", Vary: "Accept-Encoding" });
      res.end(soloDeck.body);
      return;
    }
    let path = decodeURIComponent(url.pathname);
    // Room links (/ABCD) load the app, which reads the code from the URL.
    const roomLink = /^\/[A-Za-z]{4}$/.test(path);
    if (path === "/" || path === "/index.html" || roomLink) {
      return servePage(req, res, roomLink ? path.slice(1).toUpperCase() : null);
    }
    // The browser runs solo with the same rules code as the server. In the deployed image the
    // browser code is one minified bundle (see Dockerfile), and these modules are not served.
    const SHARED = process.env.NIGH_BUNDLED ? {} : { "/room.js": 1, "/scoring.js": 1, "/deck-core.js": 1, "/names.js": 1 };
    const file = SHARED[path] ? join(SERVER_DIR, path) : normalize(join(PUBLIC, path));
    if (!SHARED[path] && !file.startsWith(PUBLIC)) {
      res.writeHead(400).end();
      return;
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error("not a file");
      const body = await readFile(file);
      const type = MIME[extname(file)] ?? "application/octet-stream";
      const cache = /\.(woff2)$/.test(file) ? "public, max-age=31536000, immutable" : "no-cache";
      res.writeHead(200, { "Content-Type": type, "Cache-Control": cache, ...SECURITY_HEADERS });
      res.end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    }
  });

  /** index.html, with absolute addresses in its link-preview tags (chat apps need them). */
  let pageTemplate = null;
  async function servePage(req, res, code) {
    pageTemplate ??= await readFile(join(PUBLIC, "index.html"), "utf8");
    const proto = String(req.headers["x-forwarded-proto"] ?? "http").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost").replace(/[^A-Za-z0-9.:-]/g, "");
    const origin = PUBLIC_URL || `${proto === "https" ? "https" : "http"}://${host}`;
    let page = pageTemplate.replaceAll("__ORIGIN__", origin).replaceAll("__URL__", code ? `${origin}/${code}` : `${origin}/`);
    if (code) {
      page = page
        .replace(/(<meta property="og:title" content=")[^"]*/, `$1Join my game of Nigh`)
        .replace(/(<meta property="og:description" content=")[^"]*/, `$1Room ${code}. Tap to join from your phone: which happened closer in time?`);
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...SECURITY_HEADERS });
    res.end(page);
  }

  // ------------------------------------------------------------ rooms

  function newCode() {
    for (let i = 0; i < 1000; i++) {
      let code = "";
      for (let j = 0; j < 4; j++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
      if (!rooms.has(code)) return code;
    }
    throw new GameError("No room codes free. Try again in a minute.");
  }

  function broadcast(room) {
    for (const p of room.players.values()) {
      const ws = sockets.get(p.id);
      if (ws && ws.readyState === ws.OPEN) send(ws, { t: "state", state: room.view(p.id) });
    }
  }

  function createRoom(mode, settings) {
    if (rooms.size >= MAX_ROOMS) throw new GameError("The server is full right now. Try again shortly.");
    const code = mode === "solo" ? `S${randomBytes(6).toString("hex")}` : newCode();
    const room = new Room({ code, mode, deck, clock, settings, onChange: (r) => queueBroadcast(r) });
    rooms.set(code, room);
    return room;
  }

  // Coalesce several changes in one tick into one message per phone.
  const dirty = new Set();
  function queueBroadcast(room) {
    if (dirty.size === 0) queueMicrotask(flush);
    dirty.add(room);
  }
  function flush() {
    for (const room of dirty) if (rooms.get(room.code) === room) broadcast(room);
    dirty.clear();
  }

  function closeRoom(room) {
    room.dispose();
    rooms.delete(room.code);
    for (const p of room.players.values()) {
      const ws = sockets.get(p.id);
      if (ws) {
        send(ws, { t: "closed", reason: "The room closed." });
        ws.meta.roomCode = null;
      }
    }
  }

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.phase === "lobby" || room.phase === "final") {
        for (const p of [...room.players.values()]) {
          if (!p.connected && now - p.disconnectedAt > LOBBY_DROP_MS) room.removePlayer(p.id);
        }
      }
      if (room.players.size === 0 || (room.connectedCount === 0 && now - room.lastActivity > ROOM_IDLE_MS / 6) ||
          now - room.lastActivity > ROOM_IDLE_MS) {
        closeRoom(room);
      }
    }
  }, 15_000);

  // ------------------------------------------------------------ sockets

  const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: MAX_MESSAGE_BYTES });

  wss.on("connection", (ws) => {
    ws.meta = { playerId: null, roomCode: null, pingSentAt: 0, alive: true };
    ws.on("pong", () => {
      ws.meta.alive = true;
      const rtt = Date.now() - ws.meta.pingSentAt;
      const room = rooms.get(ws.meta.roomCode);
      const p = room?.players.get(ws.meta.playerId);
      if (p) p.rttMs = p.rttMs ? Math.round(p.rttMs * 0.7 + rtt * 0.3) : rtt;
    });
    ws.on("message", (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return send(ws, { t: "error", message: "Bad message." });
      }
      try {
        handle(ws, msg);
      } catch (err) {
        if (err instanceof GameError) send(ws, { t: "error", message: err.message, for: msg?.t });
        else {
          log("error", err);
          send(ws, { t: "error", message: "Something went wrong.", for: msg?.t });
        }
      }
    });
    ws.on("close", () => {
      const { playerId, roomCode } = ws.meta;
      if (playerId && sockets.get(playerId) === ws) {
        sockets.delete(playerId);
        const room = rooms.get(roomCode);
        // A phone that locks or loses signal keeps its seat; it can resume with its token.
        if (room) room.setConnected(playerId, false);
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.meta.alive) {
        ws.terminate();
        continue;
      }
      ws.meta.alive = false;
      ws.meta.pingSentAt = Date.now();
      ws.ping();
    }
  }, PING_MS);

  function attach(ws, room, player) {
    const previous = sockets.get(player.id);
    if (previous && previous !== ws) {
      previous.meta.playerId = null;
      send(previous, { t: "closed", reason: "You joined from another tab." });
      previous.close();
    }
    if (ws.meta.playerId && ws.meta.playerId !== player.id) leave(ws);
    ws.meta.playerId = player.id;
    ws.meta.roomCode = room.code;
    sockets.set(player.id, ws);
    send(ws, { t: "joined", code: room.code, mode: room.mode, you: player.id, token: player.token });
    room.setConnected(player.id, true);
  }

  function leave(ws) {
    const room = rooms.get(ws.meta.roomCode);
    if (room && ws.meta.playerId) {
      room.removePlayer(ws.meta.playerId);
      sockets.delete(ws.meta.playerId);
      if (room.players.size === 0) closeRoom(room);
    }
    ws.meta.playerId = null;
    ws.meta.roomCode = null;
  }

  function handle(ws, msg) {
    const room = rooms.get(ws.meta.roomCode);
    const id = ws.meta.playerId;
    switch (msg?.t) {
      case "time":
        return send(ws, { t: "time", c: msg.c, s: Date.now() });
      case "create": {
        const mode = "party"; // solo runs in the browser (public/solo.js)
        const name = cleanName(msg.name);
        const r = createRoom(mode, msg.settings ?? {});
        const p = r.addPlayer({ id: newId(), name, token: newId() });
        attach(ws, r, p);
        if (mode === "solo") r.start(p.id);
        return;
      }
      case "join": {
        const code = String(msg.code ?? "").toUpperCase().trim();
        const r = rooms.get(code);
        if (!r || r.mode !== "party") throw new GameError("No game with that code. Check it and try again.");
        const p = r.addPlayer({ id: newId(), name: cleanName(msg.name), token: newId() });
        return attach(ws, r, p);
      }
      case "resume": {
        const r = rooms.get(String(msg.code ?? "").toUpperCase());
        const p = r && [...r.players.values()].find((x) => x.token === msg.token);
        if (!p) return send(ws, { t: "resume-failed" });
        return attach(ws, r, p);
      }
      case "leave":
        leave(ws);
        return send(ws, { t: "left" });
    }
    if (!room || !id) throw new GameError("You are not in a game.");
    room.touch();
    switch (msg.t) {
      case "settings":
        return room.updateSettings(id, { rounds: Number(msg.rounds), difficulty: msg.difficulty, topic: msg.topic });
      case "start":
        room.start(id);
        if (room.mode === "party") metrics.serverEvent("party_start", room.players.size);
        return;
      case "answer":
        return room.answer(id, { n: Number(msg.n), choice: msg.choice });
      case "skip":
        return room.skip(id);
      case "ready":
        return room.ready(id);
      case "lobby":
        return room.toLobby(id);
      case "rename": {
        const p = room.players.get(id);
        if (p && room.phase === "lobby") {
          p.name = cleanName(msg.name);
          room.changed();
        }
        return;
      }
      default:
        throw new GameError("Unknown request.");
    }
  }

  http.listen(port, () => log(`Nigh on http://localhost:${http.address().port} (${deck.size} questions)`));

  return {
    http,
    rooms,
    close() {
      clearInterval(sweeper);
      clearInterval(heartbeat);
      for (const room of rooms.values()) room.dispose();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      http.close();
    },
  };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The private numbers page: a table per day, newest first, and the latest question reports. */
function renderStats(days, reports, live) {
  const cell = (v, suffix = "") => (v === null || v === undefined ? "–" : `${esc(v.toLocaleString("en-US"))}${suffix}`);
  const week = days.slice(0, 7);
  const sum = (k) => week.reduce((a, d) => a + (d[k] ?? 0), 0);
  const avg = (k) => {
    const xs = week.map((d) => d[k]).filter((v) => v !== null);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  // Leave out the days before anything was counted.
  let last = days.length;
  while (last > 1 && !days[last - 1].players && !days[last - 1].partyGames) last--;
  const rows = days.slice(0, last).map((d) => `<tr><th scope="row">${esc(d.date)}</th><td>${cell(d.players)}</td><td>${cell(d.newPlayers)}</td>` +
    `<td>${cell(d.day1, "%")}</td><td>${cell(d.day7, "%")}</td><td>${cell(d.dailyDone)}</td><td>${cell(d.shareRate, "%")}</td>` +
    `<td>${cell(d.soloRuns)}</td><td>${cell(d.partyGames)}</td><td>${cell(d.playersPerParty)}</td></tr>`).join("");
  const reportRows = reports.map((r) => `<tr><td>${esc(r.at.slice(0, 16).replace("T", " "))}</td><td>${esc(REPORT_REASONS[r.reason] ?? r.reason)}</td>` +
    `<td>${esc(r.mode)}</td><td>${r.cards.map((c, i) => `${"ABC"[i]}: ${esc(c.text)} <span class="muted">(${esc(c.date)})</span>`).join("<br>")}` +
    `${r.answer ? `<br><span class="muted">Answer: ${esc(r.answer)}</span>` : ""}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Nigh · numbers</title><link rel="stylesheet" href="/styles.css"></head>
<body class="stats-page"><main>
<h1>Nigh · numbers</h1>
<p class="muted">Counted on this server, without cookies or personal data. Days are UTC. Live right now: ${cell(live.players)} ${live.players === 1 ? "person" : "people"} in party games.</p>
<section class="stats-cards">
<div><span class="label">Players, last 7 days</span><b>${cell(sum("players"))}</b></div>
<div><span class="label">Back next day</span><b>${cell(avg("day1"), "%")}</b></div>
<div><span class="label">Back after a week</span><b>${cell(avg("day7"), "%")}</b></div>
<div><span class="label">Share their Daily</span><b>${cell(avg("shareRate"), "%")}</b></div>
</section>
<div class="stats-scroll"><table class="stats-table">
<thead><tr><th scope="col">Day</th><th scope="col">Players</th><th scope="col">New</th><th scope="col">Back next day</th><th scope="col">Back after 7 days</th><th scope="col">Dailies done</th><th scope="col">Shared</th><th scope="col">Solo runs</th><th scope="col">Party games</th><th scope="col">Players per party</th></tr></thead>
<tbody>${rows}</tbody></table></div>
<p class="muted small">Players = phones that opened the game that day. Back next day = of the phones that came for the first time the day before, the share that opened it again. Shared = of finished Dailies, the share whose result was shared.</p>
<h2>Question reports</h2>
${reports.length ? `<div class="stats-scroll"><table class="stats-table reports"><thead><tr><th scope="col">When (UTC)</th><th scope="col">Reason</th><th scope="col">Mode</th><th scope="col">Question</th></tr></thead><tbody>${reportRows}</tbody></table></div>` : `<p class="muted">No reports yet.</p>`}
</main></body></html>`;
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function newId() {
  return randomBytes(12).toString("base64url");
}

// Control, zero-width and text-direction characters are removed from names.
function invisible(cp) {
  return cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x2028 && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) || cp === 0xfeff;
}

export function cleanName(name) {
  const s = [...String(name ?? "").normalize("NFC")]
    .filter((ch) => !invisible(ch.codePointAt(0)))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  const short = [...s].slice(0, 16).join("").trim();
  if (!short) throw new GameError("Enter a name first.");
  const problem = nameProblem(short);
  if (problem) throw new GameError(problem);
  return short;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const server = startServer();
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (server.close(), process.exit(0)));
}
