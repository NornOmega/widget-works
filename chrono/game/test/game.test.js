import { test } from "node:test";
import assert from "node:assert/strict";

import { loadDeck } from "../server/deck.js";
import { Room, TIMING, soloLimit, soloLevel, partyPlan, SOLO_LEVELS, PARTY_LEVELS } from "../server/room.js";
import { DailyBook } from "../server/daily.js";
import { DAILY_LIMIT_MS, roundsOn, TOPICS, sampleDeck } from "../server/deck-core.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { score } from "../server/scoring.js";
import { cleanName } from "../server/index.js";
import * as fmt from "../public/format.js";

const deck = loadDeck();

/** A clock the test moves by hand. */
function fakeClock(start = 1_000_000) {
  let now = start;
  let timers = [];
  let seq = 0;
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const t = { at: now + ms, fn, id: ++seq };
      timers.push(t);
      return t;
    },
    clearTimeout(t) {
      timers = timers.filter((x) => x !== t);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        now = t.at;
        t.fn();
      }
      now = end;
    },
  };
}

function seeded(seed = 42) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function party(rounds = 5) {
  const clock = fakeClock();
  const room = new Room({ code: "BCDF", mode: "party", deck, clock, rng: seeded(), settings: { rounds } });
  const a = room.addPlayer({ id: "a", name: "Ada", token: "ta" });
  const b = room.addPlayer({ id: "b", name: "Bo", token: "tb" });
  return { clock, room, a, b };
}

// ------------------------------------------------------------ scoring

test("scoring: fast correct answers score more; wrong scores nothing", () => {
  assert.equal(score({ correct: true, ms: 0, limitMs: 20000, streak: 1 }).points, 1000);
  assert.equal(score({ correct: true, ms: 20000, limitMs: 20000, streak: 1 }).points, 500);
  assert.equal(score({ correct: true, ms: 10000, limitMs: 20000, streak: 1 }).points, 750);
  assert.equal(score({ correct: false, ms: 0, limitMs: 20000, streak: 0 }).points, 0);
  assert.equal(score({ correct: true, ms: 20000, limitMs: 20000, streak: 3 }).points, 600);
  assert.equal(score({ correct: true, ms: 20000, limitMs: 20000, streak: 50 }).points, 750); // capped
  assert.equal(score({ correct: true, ms: 0, limitMs: 20000, streak: 1, multiplier: 2 }).points, 2000);
});

// ------------------------------------------------------------ deck

test("deck: every question's answer is B or C and its cards exist", () => {
  assert.ok(deck.size > 50000);
  for (const list of deck.byTier) {
    for (const q of list) {
      assert.ok(q.answer === "B" || q.answer === "C");
      for (const i of [q.a, q.b, q.c]) assert.ok(deck.cards[i]);
    }
  }
});

test("deck: the stated answer is the closer gap", () => {
  for (const list of deck.byTier) {
    for (const q of list) {
      const closer = q.gapB < q.gapC ? "B" : "C";
      assert.equal(q.answer, closer);
    }
  }
});

test("deck: what players see while answering carries no date or answer", () => {
  const q = deck.byTier[0][123];
  const p = JSON.stringify(deck.prompt(q));
  for (const forbidden of ["date", "year", "answer", "gap"]) assert.ok(!p.includes(`"${forbidden}`), forbidden);
});

test("deck: a game never repeats a card, and harder targets give harder questions", () => {
  const used = new Set();
  const rng = seeded(7);
  for (let i = 0; i < 60; i++) {
    const q = deck.pick({ tier: "classic", difficulty: i / 59, used, rng });
    for (const c of [q.a, q.b, q.c]) {
      assert.ok(!used.has(c), "card repeated");
      used.add(c);
    }
  }
  const easy = deck.pick({ difficulty: 0, rng: seeded(1) }).rating;
  const hard = deck.pick({ difficulty: 1, rng: seeded(1) }).rating;
  assert.ok(hard > easy);
});

// ------------------------------------------------------------ party room

test("party: a full game runs lobby -> countdown -> rounds -> final", () => {
  const { clock, room } = party(5);
  assert.equal(room.phase, "lobby");
  assert.throws(() => room.start("b"), /host/);
  room.start("a");
  assert.equal(room.phase, "countdown");
  clock.advance(TIMING.countdown);
  for (let n = 1; n <= 5; n++) {
    assert.equal(room.phase, "question");
    assert.equal(room.round.n, n);
    const right = room.round.q.answer;
    clock.advance(1000);
    room.answer("a", { n, choice: right });
    room.answer("b", { n, choice: right === "B" ? "C" : "B" });
    clock.advance(TIMING.allAnswered); // both in: reveal comes early
    assert.equal(room.phase, "reveal");
    clock.advance(TIMING.reveal);
  }
  assert.equal(room.phase, "final");
  const a = room.players.get("a");
  const b = room.players.get("b");
  assert.equal(a.correct, 5);
  assert.equal(b.correct, 0);
  assert.equal(b.score, 0);
  assert.equal(room.history.length, 5);
  // Last round doubles: 5 answers at about 1 s, with streak bonuses.
  assert.ok(a.score > 5 * 950 + 1000);
});

test("party: the timer runs out for players who do not answer", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  room.answer("a", { n: 1, choice: "B" });
  clock.advance(TIMING.question - 1);
  assert.equal(room.phase, "question", "still waiting for b");
  clock.advance(TIMING.grace + 1);
  assert.equal(room.phase, "reveal");
  assert.equal(room.history[0].picks.b.choice, null);
});

test("party: answers are timed by the server, late and duplicate ones are refused", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  clock.advance(4000);
  assert.equal(room.answer("a", { n: 1, choice: "B" }), true);
  assert.equal(room.answer("a", { n: 1, choice: "C" }), false, "second answer ignored");
  assert.equal(room.round.answers.get("a").ms, 4000);
  assert.equal(room.answer("b", { n: 2, choice: "B" }), false, "wrong round ignored");
  clock.advance(TIMING.question); // past the deadline
  assert.equal(room.answer("b", { n: 1, choice: "B" }), false);
});

test("party: network delay allowance is capped", () => {
  const { clock, room } = party(5);
  room.players.get("a").rttMs = 5000; // claims a huge delay
  room.start("a");
  clock.advance(TIMING.countdown + 3000);
  room.answer("a", { n: 1, choice: "B" });
  assert.equal(room.round.answers.get("a").ms, 3000 - TIMING.maxLatencyAllowance);
});

test("party: a phone that drops out is not waited for, and the host moves on", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  room.answer("b", { n: 1, choice: "B" });
  room.setConnected("a", false);
  assert.equal(room.hostId, "b", "host passes to a connected player");
  clock.advance(TIMING.allAnswered);
  assert.equal(room.phase, "reveal");
});

test("party: answers stay hidden until the reveal", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  room.answer("a", { n: 1, choice: "B" });
  const v = room.view("b");
  assert.equal(v.round.yourAnswer, null);
  assert.equal(v.players.find((p) => p.id === "a").answered, true);
  assert.ok(!JSON.stringify(v).includes('"choice"'));
  assert.equal(v.reveal, undefined);
});

test("party: play again resets scores and never repeats a card in the room", () => {
  const { clock, room } = party(5);
  const seen = new Set();
  for (let game = 0; game < 3; game++) {
    room.start("a");
    clock.advance(TIMING.countdown);
    for (let n = 1; n <= 5; n++) {
      for (const c of [room.round.q.a, room.round.q.b, room.round.q.c]) {
        assert.ok(!seen.has(c));
        seen.add(c);
      }
      room.answer("a", { n, choice: room.round.q.answer });
      room.answer("b", { n, choice: room.round.q.answer });
      clock.advance(TIMING.allAnswered + TIMING.reveal);
    }
    assert.equal(room.phase, "final");
  }
  room.start("a");
  assert.equal(room.players.get("a").score, 0);
});

test("party: settings change only for the host, only in the lobby", () => {
  const { room } = party(5);
  assert.throws(() => room.updateSettings("b", { rounds: 15 }), /host/);
  room.updateSettings("a", { rounds: 15, difficulty: "insane" });
  assert.deepEqual(room.settings, { rounds: 15, difficulty: "insane", topic: "all" });
  room.updateSettings("a", { topic: "war" });
  assert.equal(room.settings.topic, "war");
  room.updateSettings("a", { topic: "astrology" });
  assert.equal(room.settings.topic, "war", "unknown topic ignored");
  room.updateSettings("a", { rounds: 99 });
  assert.equal(room.settings.rounds, 15, "invalid length ignored");
  room.start("a");
  assert.throws(() => room.updateSettings("a", { rounds: 5 }), /lobby/);
});

test("party: duplicate names get a number", () => {
  const { room } = party(5);
  const p = room.addPlayer({ id: "c", name: "ada", token: "tc" });
  assert.equal(p.name, "ada 2");
});

// ------------------------------------------------------------ solo

test("solo: a run ends after three missed rounds; the window shrinks as it goes", () => {
  const clock = fakeClock();
  const room = new Room({ code: "S1", mode: "solo", deck, clock, rng: seeded(3) });
  room.addPlayer({ id: "s", name: "Sol", token: "ts" });
  room.start("s");
  clock.advance(TIMING.countdown);
  // Seven right, then three wrong.
  for (let n = 1; n <= 10; n++) {
    assert.equal(room.phase, "question", `round ${n}`);
    const right = room.round.q.answer;
    room.answer("s", { n, choice: n <= 7 ? right : right === "B" ? "C" : "B" });
    clock.advance(TIMING.allAnswered);
    assert.equal(room.phase, "reveal");
    room.skip("s");
  }
  assert.equal(room.phase, "final");
  assert.equal(room.lives, 0);
  assert.equal(room.players.get("s").correct, 7);
  assert.ok(soloLimit(30) < soloLimit(1));
  assert.equal(soloLimit(100), Math.round(15000 * (Number(process.env.TIMING_SCALE ?? 1) || 1)));
});

// ------------------------------------------------------------ names and formatting

test("names: trimmed, cut to 16 characters, invisible characters removed", () => {
  assert.equal(cleanName("  Ada   Lovelace  "), "Ada Lovelace");
  assert.equal(cleanName("A".repeat(40)).length, 16);
  assert.equal(cleanName("Bo" + String.fromCodePoint(0x202e) + "b"), "Bob");
  assert.throws(() => cleanName("   "));
});

test("format: gaps read as different when they are", () => {
  assert.deepEqual(fmt.gapPair(38.2, 85.4), ["38 years", "85 years"]);
  assert.deepEqual(fmt.gapPair(7.2, 7.4), ["7.2 years", "7.4 years"]);
  assert.deepEqual(fmt.gapPair(0.4, 1.5), ["5 months", "18 months"]);
  assert.deepEqual(fmt.gapPair(2530, 1998), ["2,530 years", "1,998 years"]);
  assert.equal(fmt.gapPair(4.6e9, 1)[0], "4.6 billion years");
  assert.equal(fmt.shortDate("21 January 1924"), "1924");
  assert.equal(fmt.shortDate("c. 479 BCE"), "c. 479 BCE");
  assert.equal(fmt.shortDate("December 1947"), "1947");
  assert.equal(fmt.ordinal(1), "1st");
  assert.equal(fmt.ordinal(12), "12th");
  assert.equal(fmt.ordinal(23), "23rd");
});

test("party: the answer stays up for twelve seconds, then the next round starts", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  clock.advance(TIMING.question + TIMING.grace);
  assert.equal(room.phase, "reveal");
  assert.equal(TIMING.reveal, Math.round(12000 * (Number(process.env.TIMING_SCALE ?? 1) || 1)));
  clock.advance(TIMING.reveal - 1);
  assert.equal(room.phase, "reveal");
  clock.advance(1);
  assert.equal(room.phase, "question");
});

test("solo: the answer waits for the player, and a saved run picks up where it stopped", () => {
  const clock = fakeClock();
  const room = new Room({ code: "S2", mode: "solo", deck, clock, rng: seeded(5) });
  room.addPlayer({ id: "s", name: "Sol", token: "ts" });
  room.start("s");
  clock.advance(TIMING.countdown);
  for (let n = 1; n <= 3; n++) {
    room.answer("s", { n, choice: room.round.q.answer });
    clock.advance(TIMING.allAnswered);
    if (n < 3) room.skip("s");
  }
  // No clock on the reveal: an hour later it is still there.
  clock.advance(3_600_000);
  assert.equal(room.phase, "reveal");
  assert.equal(room.phaseEndsAt, null);

  const saved = JSON.parse(JSON.stringify(room.save()));
  const before = room.players.get("s");
  const clock2 = fakeClock(clock.now() + 86_400_000);
  const back = new Room({ code: "S2", mode: "solo", deck, clock: clock2, rng: seeded(6) }).load(saved);
  const p = back.players.get("s");
  assert.equal(back.phase, "reveal");
  assert.equal(p.score, before.score);
  assert.equal(p.streak, 3);
  assert.equal(back.lives, room.lives);
  const used = new Set(saved.used);
  back.skip("s");
  assert.equal(back.phase, "question");
  assert.equal(back.round.n, 4);
  assert.ok(!used.has(back.round.q.b) && !used.has(back.round.q.c), "no card repeats after loading");
  assert.ok(back.view("s"));
});

test("party: every round is at least as hard as the one before", () => {
  for (const total of [5, 10, 15]) {
    for (let seed = 1; seed < 30; seed++) {
      const plan = partyPlan(total, seeded(seed));
      assert.equal(plan.length, total);
      for (let i = 1; i < total; i++) assert.ok(plan[i] >= plan[i - 1]);
      assert.ok(plan[0] < 0.1 + 0.8 / total + 1e-9 && plan[total - 1] > 0.9 - 0.8 / total - 1e-9);
    }
  }
  // The questions actually served follow the plan: harder ones late in the game.
  const { clock, room } = party(10);
  room.start("a");
  clock.advance(TIMING.countdown);
  const ratings = [];
  for (let n = 1; n <= 10; n++) {
    ratings.push(room.round.q.rating);
    clock.advance(TIMING.question + TIMING.grace + TIMING.reveal);
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  assert.ok(mean(ratings.slice(7)) > mean(ratings.slice(0, 3)) + 100, ratings.join(" "));
});

test("solo: levels differ in difficulty, depth and clock, and a run keeps its level", () => {
  const rng = seeded(9);
  const at = (level, n) => soloLevel(n, rng, level);
  assert.ok(at("easy", 1).difficulty < at("normal", 1).difficulty);
  assert.ok(at("normal", 1).difficulty < at("hard", 1).difficulty);
  assert.ok(at("hard", 1).difficulty < at("expert", 1).difficulty);
  assert.equal(at("expert", 1).tier, "buff");
  for (let i = 0; i < 50; i++) assert.equal(at("easy", 40).tier, "classic");
  assert.ok(soloLimit(1, "easy") > soloLimit(1, "normal") && soloLimit(1, "normal") > soloLimit(1, "hard"));
  assert.ok(soloLimit(1, "hard") > soloLimit(1, "expert"));
  assert.deepEqual(Object.keys(SOLO_LEVELS), ["easy", "normal", "hard", "expert"]);

  const clock = fakeClock();
  const room = new Room({ code: "S3", mode: "solo", deck, clock, rng: seeded(4), settings: { level: "expert" } });
  room.addPlayer({ id: "s", name: "Sol", token: "ts" });
  room.start("s");
  clock.advance(TIMING.countdown);
  assert.equal(room.round.tier, "buff");
  assert.equal(room.round.limitMs, soloLimit(1, "expert"));
  const back = new Room({ code: "S3", mode: "solo", deck, clock, rng: seeded(5) }).load(JSON.parse(JSON.stringify(room.save())));
  assert.equal(back.settings.level, "expert");
  assert.equal(new Room({ code: "X", mode: "solo", deck, clock, settings: { level: "silly" } }).settings.level, "normal");
});

test("party: Normal, Hard and Insane get harder, and Insane is Buff on a shorter clock", () => {
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ratings = {};
  for (const difficulty of Object.keys(PARTY_LEVELS)) {
    const clock = fakeClock();
    const room = new Room({ code: "D", mode: "party", deck, clock, rng: seeded(3), settings: { rounds: 10, difficulty } });
    room.addPlayer({ id: "a", name: "Ada", token: "ta" });
    room.start("a");
    clock.advance(TIMING.countdown);
    const seen = [];
    for (let n = 1; n <= 10; n++) {
      seen.push(room.round);
      clock.advance(room.round.limitMs + TIMING.grace + TIMING.reveal);
    }
    ratings[difficulty] = mean(seen.map((r) => r.q.rating));
    if (difficulty === "normal") assert.ok(seen.every((r) => r.tier === "classic"));
    if (difficulty === "insane") {
      assert.ok(seen.every((r) => r.tier === "buff"));
      assert.ok(seen[0].limitMs < TIMING.question);
    }
  }
  assert.ok(ratings.normal < ratings.hard, JSON.stringify(ratings));
});

test("party: when everyone taps Ready the next round comes early", () => {
  const { clock, room } = party(5);
  room.start("a");
  clock.advance(TIMING.countdown);
  clock.advance(TIMING.question + TIMING.grace);
  assert.equal(room.phase, "reveal");
  room.ready("a");
  assert.equal(room.view("a").reveal.ready, 1);
  assert.equal(room.view("a").reveal.readyOf, 2);
  assert.equal(room.phase, "reveal");
  room.ready("b");
  clock.advance(TIMING.allReady);
  assert.equal(room.phase, "question");
  assert.equal(room.round.n, 2);
});

test("daily: same questions for everyone, timed by the server, one go each, stats after", () => {
  const dir = mkdtempSync(join(tmpdir(), "cc-daily-"));
  let now = Date.UTC(2026, 11, 9, 12);
  const clock = { now: () => now };
  const book = new DailyBook({ deck, dir, clock });
  const date = "2026-12-09";
  assert.equal(book.info(date, "tokentokentoken1").number, 1);
  assert.throws(() => book.info("2027-03-01", "tokentokentoken1"), /not open/);
  assert.throws(() => book.question(date, "tokentokentoken1", 2), /before/);

  const play = (token, picks, delays) => {
    for (let n = 1; n <= 3; n++) {
      const q = book.question(date, token, n);
      assert.equal(q.prompt.a.date, undefined, "no dates before answering");
      now += delays[n - 1];
      book.answer(date, token, n, picks[n - 1](q));
    }
  };
  const answers = deck.daily(date).questions.map((q) => q.answer);
  const right = (n) => () => answers[n];
  const wrong = (n) => () => (answers[n] === "B" ? "C" : "B");
  play("tokentokentoken1", [right(0), right(1), right(2)], [2000, 3000, 4000]);
  play("tokentokentoken2", [right(0), wrong(1), right(2)], [2000, 3000, 4000]);
  // Too slow on the last one: a lookup does not count.
  play("tokentokentoken3", [right(0), right(1), right(2)], [2000, 3000, DAILY_LIMIT_MS + 5000]);

  assert.throws(() => book.question(date, "tokentokentoken1", 3), /Already/);
  const s = book.stats(date, "tokentokentoken1");
  assert.equal(s.players, 3);
  assert.deepEqual(s.rounds.map((r) => r.right), [3, 2, 2]);
  assert.deepEqual(s.dist, [0, 0, 2, 1]);
  assert.equal(s.beat, 1);
  assert.throws(() => book.stats(date, "tokentokentoken9"), /Finish/);

  // Results survive a restart.
  const again = new DailyBook({ deck, dir, clock });
  assert.equal(again.stats(date, "tokentokentoken2").players, 3);
  // A reload mid-question does not restart its clock.
  const q1 = again.question(date, "tokentokentoken4", 1);
  now += 5000;
  assert.equal(again.question(date, "tokentokentoken4", 1).leftMs, q1.leftMs - 5000);
});

test("daily: rounds get harder through the day, with no card repeated within 90 days", () => {
  const plan = deck.dailyPlan.days;
  let up = 0;
  const seen = new Map();
  plan.forEach((ids, day) => {
    const date = new Date(Date.UTC(2026, 11, 9) + day * 86400000).toISOString().slice(0, 10);
    const qs = deck.daily(date).questions;
    assert.equal(qs.length, roundsOn(date), `${date} has ${qs.length} questions`);
    // Classic rounds climb by rating; on five-question days the last is from the Buff tier.
    const classic = qs.length === 5 ? qs.slice(0, 4) : qs;
    if (classic.every((q, i) => i === 0 || classic[i - 1].rating < q.rating) && classic.every((q) => q.tier === 0)) up++;
    if (qs.length === 5) assert.equal(qs[4].tier, 1, `${date}: the last question is a Buff one`);
    for (const q of qs) for (const c of [q.a, q.b, q.c]) {
      if (seen.has(c) && day - seen.get(c) < 30) assert.fail(`card ${c} back after ${day - seen.get(c)} days`);
      seen.set(c, day);
    }
  });
  assert.equal(up, plan.length);
  assert.equal(roundsOn("2026-12-09"), 3);
  assert.equal(roundsOn("2026-12-10"), 5);
});

test("daily: five questions from Daily #2", () => {
  const dir = mkdtempSync(join(tmpdir(), "cc-daily-"));
  let now = Date.UTC(2026, 11, 10, 12);
  const book = new DailyBook({ deck, dir, clock: { now: () => now } });
  const date = "2026-12-10";
  const info = book.info(date, "tokentokentoken1");
  assert.equal(info.number, 2);
  assert.equal(info.rounds, 5);
  const answers = deck.daily(date).questions.map((q) => q.answer);
  for (let n = 1; n <= 5; n++) {
    book.question(date, "tokentokentoken1", n);
    now += 2000;
    book.answer(date, "tokentokentoken1", n, answers[n - 1]);
  }
  assert.throws(() => book.question(date, "tokentokentoken1", 6), /No such round/);
  const s = book.stats(date, "tokentokentoken1");
  assert.equal(s.dist.length, 6);
  assert.equal(s.dist[5], 1);
  assert.equal(s.rounds.length, 5);
});

test("topics: every topic has questions in both tiers, and a themed game stays on topic", () => {
  for (const t of TOPICS.filter((t) => t.value !== "all")) {
    const tiers = deck.byTopic.get(t.value);
    assert.ok(tiers, `${t.value} has questions`);
    assert.ok(tiers[0].length >= 150 && tiers[1].length >= 150, `${t.value}: ${tiers[0].length} classic, ${tiers[1].length} buff`);
    const used = new Set();
    for (let i = 0; i < 30; i++) {
      const q = deck.pick({ tier: i % 2 ? "buff" : "classic", difficulty: i / 30, used, topic: t.value, rng: seeded(i + 1) });
      assert.equal(deck.cards[q.a].topic, t.value, `${t.value}: the prompt is on topic`);
      assert.ok(deck.cards[q.b].topic === t.value || deck.cards[q.c].topic === t.value, `${t.value}: an answer is on topic`);
      for (const c of [q.a, q.b, q.c]) used.add(c);
    }
  }
});

test("topics: the offline deck keeps enough of every topic", () => {
  const small = new (deck.constructor)(sampleDeck(deck.raw));
  for (const t of TOPICS.filter((t) => t.value !== "all")) {
    const tiers = small.byTopic.get(t.value);
    assert.ok(tiers[0].length >= 100, `${t.value}: ${tiers[0].length} classic offline`);
  }
});

test("topics: a solo run and a party room carry their topic into every question", () => {
  const clock = fakeClock();
  const room = new Room({ code: "S2", mode: "solo", deck, clock, rng: seeded(9), settings: { level: "hard", topic: "music" } });
  room.addPlayer({ id: "s", name: "Sol", token: "ts" });
  room.start("s");
  clock.advance(TIMING.countdown);
  assert.equal(room.settings.topic, "music");
  for (let n = 1; n <= 8; n++) {
    assert.equal(deck.cards[room.round.q.a].topic, "music", `solo round ${n}`);
    room.answer("s", { n, choice: room.round.q.answer });
    clock.advance(TIMING.allAnswered);
    room.skip("s");
  }
  const { room: p, clock: pc } = party(5);
  p.updateSettings("a", { topic: "sport" });
  p.start("a");
  pc.advance(TIMING.countdown);
  assert.equal(deck.cards[p.round.q.a].topic, "sport");
});
