// The Daily Challenge on the phone. Two ways to run it, one interface:
//
//   server   the game server sends each question only when its clock starts and times the
//            answer itself (server/daily.js), so a lookup cannot beat the clock
//   page     the offline page: questions from its own deck, timed on the phone, and today's
//            numbers shared through the page's database when there is one
//
// Either way the phone keeps its own record (history, streak) in localStorage.

import { DAILY_LIMIT_MS, DAILY_ROUNDS, Deck, dailySteps, dayDiff, localDay, roundsOn } from "./deck-core.js";
import { score } from "./scoring.js";

const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private browsing: not kept */
    }
  },
};

function token() {
  let t = store.get("cc.daily.token");
  if (typeof t !== "string" || t.length < 16) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    t = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    store.set("cc.daily.token", t);
  }
  return t;
}

/** The phone's own record: { [date]: { number, results: [{ correct, points, ms, choice }] } }. */
export function history() {
  return store.get("cc.daily.history") ?? {};
}

function record(date, number, n, result) {
  const h = history();
  const day = h[date] ?? { number, results: [] };
  day.results[n - 1] = { correct: result.correct, points: result.points, ms: result.ms, choice: result.choice,
    solution: result.solution, round: result.round };
  h[date] = day;
  store.set("cc.daily.history", h);
}

/** Days in a row with a finished challenge, ending today (or yesterday, if today is not played yet). */
export function streaks(today = localDay()) {
  const h = history();
  const done = (d) => (h[d]?.results ?? []).filter(Boolean).length >= roundsOn(d);
  const back = (d, k) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - k)).toISOString().slice(0, 10);
  let current = 0;
  for (let k = done(today) ? 0 : 1; done(back(today, k)); k++) current++;
  const days = Object.keys(h).filter(done).sort();
  let best = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && dayDiff(days[i - 1], d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  const all = Object.keys(h).filter(done).map((d) => h[d]);
  return { current, best, played: all.length, perfect: all.filter((d) => d.results.every((r) => r.correct)).length };
}

// ---------------------------------------------------------------- server

class ServerDaily {
  constructor(date) {
    this.date = date;
    this.token = token();
  }

  async #call(path, body) {
    const r = await fetch(path, body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: this.date, token: this.token, ...body }) }
      : undefined);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "The daily challenge is unavailable right now.");
    return j;
  }

  today() {
    return this.#call(`api/daily?date=${this.date}&token=${encodeURIComponent(this.token)}`);
  }

  question(n) {
    return this.#call("api/daily/question", { n });
  }

  answer(n, choice) {
    return this.#call("api/daily/answer", { n, choice });
  }

  stats() {
    return this.#call(`api/daily/stats?date=${this.date}&token=${encodeURIComponent(this.token)}`);
  }
}

// ---------------------------------------------------------------- page (no server)

/**
 * Today's numbers through the page's database: one document per person ("plays/<id>") holding
 * their answers by date. Everyone reads all of them; each writes only their own.
 */
class SharedPlays {
  constructor() {
    this.ready = (async () => {
      const use = globalThis.window?.claude?.use;
      if (!use) return null;
      const [db, user] = await Promise.all([use("db"), use("user")]);
      if (!db || !user) return null;
      const id = await user.id();
      return id ? { db, id } : null;
    })().catch(() => null);
  }

  async save(date, results) {
    const c = await this.ready;
    if (!c) return;
    const ref = c.db.doc(`plays/${c.id}`);
    const snap = await ref.get().catch(() => null);
    const days = snap?.exists ? { ...(snap.data().days ?? {}) } : {};
    days[date] = results.map((r) => ({ correct: !!r.correct, points: r.points | 0 }));
    // Keep it small: the last 60 days.
    for (const d of Object.keys(days).sort().slice(0, -60)) delete days[d];
    await ref.set({ days });
  }

  /** Everyone's results for a date: [[{correct, points}, ...], ...], or null without a database. */
  async all(date) {
    const c = await this.ready;
    if (!c) return null;
    const snap = await Promise.race([
      c.db.collection("plays").get(),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 10000)),
    ]).catch(() => null);
    if (!snap) return null;
    return snap.docs.map((d) => d.data()?.days?.[date]).filter((x) => Array.isArray(x));
  }
}

class PageDaily {
  constructor(date, loadDeck) {
    this.date = date;
    this.loadDeck = loadDeck;
    this.shared = new SharedPlays();
    this.key = `cc.daily.page.${date}`;
  }

  async #day() {
    const deck = await this.loadDeck();
    const today = deck.daily(this.date);
    if (!today) throw new Error("There is no challenge for today in this version.");
    return { deck, today };
  }

  #state() {
    return store.get(this.key) ?? { started: [], answers: [] };
  }

  async today() {
    const { today } = await this.#day();
    const st = this.#state();
    const results = st.answers.filter(Boolean);
    return { date: this.date, number: today.number, rounds: today.questions.length, limitMs: DAILY_LIMIT_MS, answered: results.length, results };
  }

  async question(n) {
    const { deck, today } = await this.#day();
    const st = this.#state();
    if (st.answers[n - 1]) throw new Error("Already answered.");
    if (st.started[n - 1] == null) {
      st.started[n - 1] = Date.now();
      store.set(this.key, st);
    }
    return { n, limitMs: DAILY_LIMIT_MS, leftMs: Math.max(0, st.started[n - 1] + DAILY_LIMIT_MS - Date.now()), prompt: deck.prompt(today.questions[n - 1]) };
  }

  async answer(n, choice) {
    const { deck, today } = await this.#day();
    const st = this.#state();
    const q = today.questions[n - 1];
    const ms = Date.now() - st.started[n - 1];
    const picked = ms <= DAILY_LIMIT_MS + 300 && (choice === "B" || choice === "C") ? choice : null;
    const correct = picked === q.answer;
    const shown = Math.min(ms, DAILY_LIMIT_MS);
    const { points } = score({ correct, ms: shown, limitMs: DAILY_LIMIT_MS, streak: 1 });
    const result = { choice: picked, correct, ms: picked ? shown : null, points };
    st.answers[n - 1] = result;
    store.set(this.key, st);
    await this.shared.save(this.date, st.answers.filter(Boolean)).catch(() => {});
    const everyone = await this.shared.all(this.date);
    const round = everyone ? { right: everyone.filter((r) => r[n - 1]?.correct).length, total: everyone.filter((r) => r[n - 1]).length } : null;
    return { ...result, n, solution: deck.solution(q), round };
  }

  async stats() {
    const everyone = await this.shared.all(this.date);
    if (!everyone) return null;
    const rounds = roundsOn(this.date);
    const mine = this.#state().answers.reduce((s, a) => s + (a?.points ?? 0), 0);
    const done = everyone.filter((r) => r.length === rounds);
    const dist = Array(rounds + 1).fill(0);
    for (const r of done) dist[r.filter((a) => a.correct).length]++;
    const below = done.filter((r) => r.reduce((s, a) => s + a.points, 0) < mine).length;
    return {
      players: done.length,
      dist,
      rounds: Array.from({ length: rounds }, (_, i) => ({
        right: everyone.filter((r) => r[i]?.correct).length,
        total: everyone.filter((r) => r[i]).length,
      })),
      beat: done.length > 1 ? below / (done.length - 1) : null,
    };
  }
}

// ---------------------------------------------------------------- one interface

export class Daily {
  /** server: true to use the game server; loadDeck: () => Promise<Deck> for the page version. */
  constructor({ server, loadDeck, date = localDay() }) {
    this.date = date;
    this.backend = server ? new ServerDaily(date) : new PageDaily(date, loadDeck);
  }

  today() {
    return this.backend.today();
  }

  question(n) {
    return this.backend.question(n);
  }

  async answer(n, choice, number) {
    const r = await this.backend.answer(n, choice);
    record(this.date, number, n, r);
    return r;
  }

  stats() {
    return this.backend.stats();
  }
}

/** "Nigh #12  ✅✅❌  2/3" and the points, for pasting into a group chat. */
export function shareText(number, results, url) {
  const marks = results.map((r) => (r.correct ? "🟩" : "🟥")).join("");
  const right = results.filter((r) => r.correct).length;
  const points = results.reduce((s, r) => s + r.points, 0);
  return `Nigh #${number}  ${marks}  ${right}/${results.length} · ${points.toLocaleString("en-US")} pts${url ? `\n${url}` : ""}`;
}

export { Deck, DAILY_ROUNDS, DAILY_LIMIT_MS, dailySteps, localDay, roundsOn };
