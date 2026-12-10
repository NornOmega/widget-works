// Closer Call server: serves the phone client and runs live rooms over WebSocket.
//
//   PORT=8080 node server/index.js
//
// One process holds every room in memory. That is enough for thousands of concurrent
// players; rooms do not survive a restart (a game lasts about six minutes).

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { randomBytes, randomInt } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import { gzipSync } from "node:zlib";
import { loadDeck, sampleDeck } from "./deck.js";
import { GameError, Room } from "./room.js";
import { DailyBook, DailyError } from "./daily.js";
import { nameProblem } from "./names.js";

const PORT = Number(process.env.PORT ?? 8080);
const DAILY_DIR = process.env.DAILY_DIR ?? fileURLToPath(new URL("../data/daily/", import.meta.url));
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

export function startServer({ port = PORT, deck = loadDeck(), log = console.log, dailyDir = DAILY_DIR } = {}) {
  const rooms = new Map(); // code -> Room
  const sockets = new Map(); // playerId -> ws
  const clock = { now: () => Date.now(), setTimeout, clearTimeout };
  let soloDeck = null;
  const daily = new DailyBook({ deck, dir: dailyDir });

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
    // Room links (/ABCD) and unknown paths load the app, which reads the code from the URL.
    if (path === "/" || /^\/[A-Za-z]{4}$/.test(path)) path = "/index.html";
    // The browser runs solo with the same rules code as the server.
    const SHARED = { "/room.js": 1, "/scoring.js": 1, "/deck-core.js": 1, "/names.js": 1 };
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
        return room.updateSettings(id, { rounds: Number(msg.rounds), difficulty: msg.difficulty });
      case "start":
        return room.start(id);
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

  http.listen(port, () => log(`Closer Call on http://localhost:${http.address().port} (${deck.size} questions)`));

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
