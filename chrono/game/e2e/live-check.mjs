// Quick check of a deployed copy of Nigh: the pages load and two phones can meet in a party room.
//   node e2e/live-check.mjs https://nigh-game.fly.dev
// With STATS_KEY set, it also checks the private numbers page opens.
import WebSocket from "ws";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node e2e/live-check.mjs https://your-site");
  process.exit(2);
}

async function get(path, expectStatus = 200) {
  const res = await fetch(base + path, { redirect: "manual" });
  if (res.status !== expectStatus) throw new Error(`${path}: expected ${expectStatus}, got ${res.status}`);
  return res;
}

function phone(name) {
  const ws = new WebSocket(base.replace(/^http/, "ws") + "/ws");
  const seen = [];
  const waiters = [];
  ws.on("message", (data) => {
    const msg = JSON.parse(data);
    seen.push(msg);
    for (const w of [...waiters]) if (w.test(msg)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(msg); }
  });
  const opened = new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });
  return {
    name, ws, opened,
    send: (m) => ws.send(JSON.stringify(m)),
    wait(test, what, ms = 10000) {
      const hit = seen.find(test);
      if (hit) return Promise.resolve(hit);
      return new Promise((resolve, reject) => {
        const w = { test, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error(`${name}: no ${what} within ${ms / 1000}s`)), ms);
      });
    },
  };
}

const checks = [];
async function check(label, fn) {
  await fn();
  checks.push(label);
  console.log(`ok  ${label}`);
}

try {
  await check("health check", () => get("/healthz"));
  await check("home page", async () => {
    const html = await (await get("/")).text();
    if (!html.includes("<title>Nigh")) throw new Error("home page has no Nigh title");
    if (html.includes("__ORIGIN__") || html.includes("__URL__")) throw new Error("link preview placeholders were not filled in");
  });
  await check("link preview image", async () => {
    const type = (await get("/og.png")).headers.get("content-type");
    if (!type?.startsWith("image/png")) throw new Error(`og.png served as ${type}`);
  });
  await check("party room: create and join", async () => {
    const host = phone("host"), guest = phone("guest");
    await Promise.all([host.opened, guest.opened]);
    host.send({ t: "create", name: "Check" });
    const made = await host.wait((m) => m.t === "joined", "room code");
    guest.send({ t: "join", code: made.code, name: "Check 2" });
    await guest.wait((m) => m.t === "joined" && m.code === made.code, "join");
    for (const p of [host, guest]) { p.send({ t: "leave" }); p.ws.close(); }
  });
  if (process.env.STATS_KEY) {
    await check("numbers page", () => get("/stats?key=" + encodeURIComponent(process.env.STATS_KEY)));
    await check("numbers page refuses a wrong key", () => get("/stats?key=wrong", 404));
  }
  console.log(`\nLive check passed: ${checks.length} checks against ${base}`);
  process.exit(0);
} catch (err) {
  console.error(`\nLive check FAILED against ${base}: ${err.message}`);
  process.exit(1);
}
