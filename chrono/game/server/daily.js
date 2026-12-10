// The Daily Challenge on the server: five questions (three on Daily #1), the same for everyone that day, timed by
// the server so they cannot be looked up. A question is only sent when its clock starts, and
// only after the one before it has been answered. Each player gets one go per day.
//
// Results are kept per day in data/daily/<date>.jsonl (one line per answer) and read back on
// start-up, so the "how did everyone else do" numbers survive a restart.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DAILY_LIMIT_MS, dayDiff } from "./deck-core.js";
import { score } from "./scoring.js";

const GRACE_MS = 1500; // network both ways, on a phone
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export class DailyError extends Error {}

export class DailyBook {
  constructor({ deck, dir, clock = { now: () => Date.now() } }) {
    this.deck = deck;
    this.dir = dir;
    this.clock = clock;
    this.days = new Map(); // date -> Map(token -> { started: [], answers: [] })
    mkdirSync(dir, { recursive: true });
  }

  /** Accept a player's local date only if it can be "today" somewhere on Earth right now. */
  #check(date) {
    const utc = new Date(this.clock.now()).toISOString().slice(0, 10);
    const off = /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? dayDiff(utc, date) : NaN;
    if (!(off >= -1 && off <= 1)) throw new DailyError("That day's challenge is not open.");
    const today = this.deck.daily(date);
    if (!today) throw new DailyError("There is no challenge for that day.");
    return today;
  }

  #day(date) {
    let day = this.days.get(date);
    if (day) return day;
    day = new Map();
    const file = join(this.dir, `${date}.jsonl`);
    if (existsSync(file)) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line) continue;
        try {
          const r = JSON.parse(line);
          const p = day.get(r.token) ?? { started: [], answers: [] };
          if (r.kind === "start") p.started[r.n - 1] = r.at;
          else p.answers[r.n - 1] = { choice: r.choice, correct: r.correct, ms: r.ms, points: r.points };
          day.set(r.token, p);
        } catch {
          /* a torn last line after a crash: skip it */
        }
      }
    }
    this.days.set(date, day);
    return day;
  }

  #log(date, record) {
    appendFileSync(join(this.dir, `${date}.jsonl`), JSON.stringify(record) + "\n");
  }

  #player(date, token, create = false) {
    if (!TOKEN.test(token ?? "")) throw new DailyError("Missing player id.");
    const day = this.#day(date);
    let p = day.get(token);
    if (!p && create) day.set(token, (p = { started: [], answers: [] }));
    return p;
  }

  /** What a player may know before starting, and where they are if they already began. */
  info(date, token) {
    const today = this.#check(date);
    const p = TOKEN.test(token ?? "") ? this.#day(date).get(token) : null;
    return {
      date,
      number: today.number,
      rounds: today.questions.length,
      limitMs: DAILY_LIMIT_MS,
      answered: p ? p.answers.filter(Boolean).length : 0,
      results: p ? p.answers.filter(Boolean) : [],
    };
  }

  /** Start round n (or pick it up again after a reload: its clock has kept running). */
  question(date, token, n) {
    const today = this.#check(date);
    n = Number(n);
    if (!(n >= 1 && n <= today.questions.length)) throw new DailyError("No such round.");
    const p = this.#player(date, token, true);
    if (p.answers[n - 1]) throw new DailyError("Already answered.");
    if (n > 1 && !p.answers[n - 2]) throw new DailyError("Answer the round before first.");
    const now = this.clock.now();
    if (p.started[n - 1] == null) {
      p.started[n - 1] = now;
      this.#log(date, { kind: "start", token, n, at: now });
    }
    const left = Math.max(0, p.started[n - 1] + DAILY_LIMIT_MS - now);
    return { n, limitMs: DAILY_LIMIT_MS, leftMs: left, prompt: this.deck.prompt(today.questions[n - 1]) };
  }

  /** Answer round n. Late answers (or none: choice null) count as a miss. */
  answer(date, token, n, choice) {
    const today = this.#check(date);
    n = Number(n);
    const p = this.#player(date, token);
    if (!p || p.started[n - 1] == null) throw new DailyError("That round has not started.");
    if (p.answers[n - 1]) throw new DailyError("Already answered.");
    const q = today.questions[n - 1];
    const ms = this.clock.now() - p.started[n - 1];
    const inTime = ms <= DAILY_LIMIT_MS + GRACE_MS;
    const picked = inTime && (choice === "B" || choice === "C") ? choice : null;
    const correct = picked === q.answer;
    const shown = Math.min(ms, DAILY_LIMIT_MS);
    const { points } = score({ correct, ms: shown, limitMs: DAILY_LIMIT_MS, streak: 1 });
    const result = { choice: picked, correct, ms: picked ? shown : null, points };
    p.answers[n - 1] = result;
    this.#log(date, { kind: "answer", token, n, ...result });
    return { ...result, n, solution: this.deck.solution(q), round: this.#roundStats(date, n) };
  }

  #roundStats(date, n) {
    let right = 0;
    let total = 0;
    for (const p of this.#day(date).values()) {
      const a = p.answers[n - 1];
      if (!a) continue;
      total++;
      if (a.correct) right++;
    }
    return { right, total };
  }

  /** How everyone did today, and where this player stands. Only after they have finished. */
  stats(date, token) {
    const rounds = this.#check(date).questions.length;
    const p = this.#player(date, token);
    if (!p || p.answers.filter(Boolean).length < rounds) throw new DailyError("Finish today's challenge first.");
    const mine = p.answers.reduce((s, a) => s + a.points, 0);
    const done = [...this.#day(date).values()].filter((x) => x.answers.filter(Boolean).length === rounds);
    const dist = Array(rounds + 1).fill(0);
    let below = 0;
    for (const x of done) {
      dist[x.answers.filter((a) => a.correct).length]++;
      if (x.answers.reduce((s, a) => s + a.points, 0) < mine) below++;
    }
    return {
      players: done.length,
      dist,
      rounds: Array.from({ length: rounds }, (_, i) => this.#roundStats(date, i + 1)),
      // Share of other finished players you scored more than.
      beat: done.length > 1 ? below / (done.length - 1) : null,
    };
  }
}
