import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Metrics, MetricsError } from "../server/metrics.js";
import { startServer } from "../server/index.js";
import { loadDeck } from "../server/deck.js";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-01T12:00:00Z");
const tmp = () => mkdtempSync(join(tmpdir(), "cc-metrics-"));
const report = (over = {}) => ({
  mode: "daily", reason: "date", answer: "B",
  cards: [{ text: "Cleopatra died", date: "30 BCE", wiki: "Cleopatra" }, { text: "The Moon landing", date: "1969" }, { text: "The Great Pyramid was built", date: "c. 2560 BCE" }],
  ...over,
});

test("counts players, returns after 1 and 7 days, shares and party sizes", () => {
  const clock = { now: () => T0 };
  const dir = tmp();
  const m = new Metrics({ dir, clock });
  for (let i = 0; i < 10; i++) m.event("visit", 0); // ten new phones on day 0
  clock.now = () => T0 + DAY;
  for (let i = 0; i < 4; i++) m.event("visit", 1); // four come back the next day
  m.event("visit", 0);
  m.event("daily_done", 3);
  m.event("daily_done", 1);
  m.event("share", "daily");
  m.serverEvent("party_start", 4);
  m.serverEvent("party_start", 6);
  clock.now = () => T0 + 7 * DAY;
  m.event("visit", 7);
  m.event("visit", 7);

  const [d7, , , , , , d1, d0] = m.summary(8);
  assert.equal(d0.players, 10);
  assert.equal(d1.players, 5);
  assert.equal(d1.newPlayers, 1);
  assert.equal(d1.day1, 40); // 4 of yesterday's 10
  assert.equal(d1.dailyDone, 2);
  assert.equal(d1.dailyPerfect, 1);
  assert.equal(d1.shareRate, 50);
  assert.equal(d1.partyGames, 2);
  assert.equal(d1.playersPerParty, 5);
  assert.equal(d7.day7, 20); // 2 of day 0's 10
  assert.equal(d7.day1, null); // nobody new on day 6: no rate, rather than a misleading 0%

  // Read back from disk after a restart.
  const again = new Metrics({ dir, clock });
  assert.deepEqual(again.summary(8), m.summary(8));
});

test("refuses unknown events, bad values and bad reports; limits requests", () => {
  const clock = { now: () => T0 };
  const m = new Metrics({ dir: tmp(), clock });
  assert.throws(() => m.event("visit", -1), MetricsError);
  assert.throws(() => m.event("visit", "x"), MetricsError);
  assert.throws(() => m.event("party_start", 99), MetricsError); // only the server records this
  assert.throws(() => m.event("__proto__"), MetricsError);
  assert.throws(() => m.report(report({ reason: "boring" })), MetricsError);
  assert.throws(() => m.report(report({ cards: [] })), MetricsError);
  const r = m.report(report({ cards: report().cards.map((c) => ({ ...c, text: `${c.text}\u0007`.repeat(100) })) }));
  assert.ok(r.cards[0].text.length <= 160 && !r.cards[0].text.includes("\u0007"));
  for (let i = 0; i < 6; i++) assert.equal(m.allow("1.2.3.4", 6), true);
  assert.equal(m.allow("1.2.3.4", 6), false);
  assert.equal(m.allow("5.6.7.8", 6), true);
  clock.now = () => T0 + 60_000;
  assert.equal(m.allow("1.2.3.4", 6), true);
});

test("server: events, reports, the private numbers page and link previews", async (t) => {
  const server = startServer({ port: 0, deck: loadDeck(), log: () => {}, dailyDir: tmp(), metricsDir: tmp(), statsKey: "s3cret-key" });
  t.after(() => server.close());
  await new Promise((r) => (server.http.listening ? r() : server.http.once("listening", r)));
  const base = `http://localhost:${server.http.address().port}`;
  const post = (path, body) => fetch(base + path, { method: "POST", body: JSON.stringify(body) });

  assert.equal((await post("/api/event", { e: "visit", v: 0 })).status, 200);
  assert.equal((await post("/api/event", { e: "visit", v: 0 })).status, 200);
  assert.equal((await post("/api/event", { e: "nope" })).status, 400);
  assert.equal((await fetch(`${base}/api/event`)).status, 405);
  assert.equal((await post("/api/report", report())).status, 200);

  assert.equal((await fetch(`${base}/stats`)).status, 404);
  assert.equal((await fetch(`${base}/stats?key=wrong`)).status, 404);
  const page = await fetch(`${base}/stats?key=s3cret-key`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Players, last 7 days<\/span><b>2</);
  assert.match(html, /Cleopatra died/);
  assert.match(html, /Wrong date/);

  const home = await (await fetch(`${base}/`)).text();
  assert.match(home, new RegExp(`<meta property="og:image" content="${base}/og.png">`));
  assert.doesNotMatch(home, /__ORIGIN__|__URL__/);
  const room = await (await fetch(`${base}/bcdf`)).text();
  assert.match(room, /Join my game of Closer Call/);
  assert.match(room, /Room BCDF/);
  assert.equal((await fetch(`${base}/og.png`)).headers.get("content-type"), "image/png");
});

test("server: no stats key, no numbers page", async (t) => {
  const server = startServer({ port: 0, deck: loadDeck(), log: () => {}, dailyDir: tmp(), metricsDir: tmp(), statsKey: "" });
  t.after(() => server.close());
  await new Promise((r) => (server.http.listening ? r() : server.http.once("listening", r)));
  const base = `http://localhost:${server.http.address().port}`;
  assert.equal((await fetch(`${base}/stats?key=`)).status, 404);
});
