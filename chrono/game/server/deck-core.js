// The question deck and how questions are chosen. No Node APIs here: the same code runs
// in the server and, for the offline solo build, in the browser.
//
// Every question in the deck was proven by the pipeline and re-proven by the independent
// checker (chrono/checker). This module only chooses among them; it never builds one.

export const TIERS = ["classic", "buff"];

/**
 * Topics for party games and Endless (never the Daily). A question belongs to a topic when its
 * prompt and at least one of the two answers do. "all" plays every question.
 * The pipeline sorts events into these (chrono/pipeline/topics.py).
 */
export const TOPICS = [
  { value: "all", label: "Everything", meta: "All topics" },
  { value: "screen", label: "Film & TV", meta: "Movies, shows" },
  { value: "music", label: "Music", meta: "Songs, bands" },
  { value: "books_art", label: "Books & art", meta: "Novels, paintings" },
  { value: "war", label: "War & conflict", meta: "Battles, wars" },
  { value: "politics", label: "Politics & power", meta: "Rulers, nations" },
  { value: "science", label: "Science & tech", meta: "Inventions, games" },
  { value: "places", label: "Places", meta: "Landmarks, cities" },
  { value: "sport", label: "Sports", meta: "Teams, contests" },
];
export const topicOf = (value) => TOPICS.find((t) => t.value === value) ?? TOPICS[0];

// ---------------------------------------------------------------- the Daily Challenge

// Five questions a day, very easy to insane, from Daily #2 on. Daily #1 had three.
// The pipeline's FIVE_FROM_DAY (pipeline/export_game.py) must agree.
export const DAILY_ROUNDS = 5;
const FIVE_FROM = "2026-12-10";
/** How many questions the Daily Challenge has on a date. */
export const roundsOn = (date) => (date < FIVE_FROM ? 3 : DAILY_ROUNDS);
/** The difficulty of each round, for showing beside the question. */
export const dailySteps = (rounds) => (rounds === 3 ? ["Easy", "Medium", "Hard"] : ["Very easy", "Easy", "Medium", "Hard", "Insane"]);
export const DAILY_LIMIT_MS = 25000;
const DAY_MS = 86400000;

/** "2026-12-09" for a Date, in the player's own time zone: a new challenge at local midnight. */
export function localDay(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Days between two "YYYY-MM-DD" strings, counted on the calendar (no time zones involved). */
export function dayDiff(from, to) {
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(to) - t(from)) / DAY_MS);
}

export class Deck {
  constructor(raw) {
    this.cards = raw.cards;
    this.built = raw.built;
    // Questions by tier, sorted from easiest to hardest by the pipeline's prior rating.
    this.byTier = TIERS.map(() => []);
    for (const row of raw.questions) {
      const [a, b, c, answer, tier, rating, gapB, gapC, surprise] = row;
      this.byTier[tier].push({ a, b, c, answer, tier, rating, gapB, gapC, surprise: !!surprise });
    }
    for (const list of this.byTier) list.sort((x, y) => x.rating - y.rating);
    // The same, per topic: the prompt and at least one answer in the topic.
    this.byTopic = new Map();
    for (const list of this.byTier) {
      list.forEach((q) => {
        const t = this.cards[q.a].topic;
        if (!t || (this.cards[q.b].topic !== t && this.cards[q.c].topic !== t)) return;
        if (!this.byTopic.has(t)) this.byTopic.set(t, TIERS.map(() => []));
        this.byTopic.get(t)[q.tier].push(q);
      });
    }
    this.rows = raw.questions;
    this.dailyPlan = raw.daily ?? null;
  }

  /** The Daily Challenge for a day: { number, date, questions: [q, q, q] } or null. */
  daily(date) {
    if (!this.dailyPlan || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const i = dayDiff(this.dailyPlan.start, date);
    const ids = this.dailyPlan.days[i];
    if (!ids) return null;
    const questions = ids.map((id) => {
      const [a, b, c, answer, tier, rating, gapB, gapC, surprise] = this.rows[id];
      return { a, b, c, answer, tier, rating, gapB, gapC, surprise: !!surprise };
    });
    return { number: i + (this.dailyPlan.firstNumber ?? 1), date, questions };
  }

  get size() {
    return this.byTier.reduce((n, l) => n + l.length, 0);
  }

  /**
   * Choose one question.
   *
   * tier        "classic" or "buff"
   * difficulty  0 (easiest in the tier) .. 1 (hardest)
   * used        Set of card indexes already seen in this room: never shown twice
   * mix         Map category -> times seen this game, to keep the categories varied
   * rng         () => [0, 1)
   * topic       a TOPICS value; "all" (or none) for every question
   */
  pick({ tier = "classic", difficulty = 0.5, used = new Set(), mix = new Map(), rng = Math.random, topic = "all" }) {
    const ti = TIERS.indexOf(tier);
    const themed = topic && topic !== "all" ? this.byTopic.get(topic) : null;
    // A topic too small for this tier (only in a thin offline deck) falls back to the other tier, then to all.
    const list = themed ? (themed[ti].length >= 30 ? themed[ti] : themed[1 - ti].length >= 30 ? themed[1 - ti] : this.byTier[ti]) : this.byTier[ti];
    if (!list || list.length === 0) throw new Error(`no questions in tier ${tier}`);
    const centre = Math.round(Math.min(Math.max(difficulty, 0), 1) * (list.length - 1));
    const fresh = (q) => !used.has(q.a) && !used.has(q.b) && !used.has(q.c);

    // Look near the wanted difficulty first, then widen.
    for (let half = Math.ceil(list.length * 0.04); ; half *= 2) {
      const lo = Math.max(0, centre - half);
      const hi = Math.min(list.length - 1, centre + half);
      const candidates = [];
      for (let tries = 0; tries < 400 && candidates.length < 24; tries++) {
        const q = list[lo + Math.floor(rng() * (hi - lo + 1))];
        if (fresh(q)) candidates.push(q);
      }
      if (candidates.length > 0) return this.#leastRepetitive(candidates, mix, rng);
      if (lo === 0 && hi === list.length - 1) {
        // Every card has been seen in this room: start over rather than stall.
        used.clear();
      }
    }
  }

  #leastRepetitive(candidates, mix, rng) {
    let best = null;
    let bestScore = Infinity;
    for (const q of candidates) {
      const score =
        [q.a, q.b, q.c].reduce((s, i) => s + (mix.get(this.cards[i].category) ?? 0), 0) + rng() * 0.5;
      if (score < bestScore) {
        best = q;
        bestScore = score;
      }
    }
    return best;
  }

  /** What players see while answering: no dates, no answer. */
  prompt(q) {
    return { a: this.face(q.a), b: this.face(q.b), c: this.face(q.c) };
  }

  face(i) {
    const c = this.cards[i];
    return { the: c.the, subject: c.subject, predicate: c.predicate, tag: c.tag, subtitle: c.subtitle };
  }

  /** What players see after the round: dates, gaps and the answer. */
  solution(q) {
    const full = (i) => ({ ...this.face(i), date: this.cards[i].date, year: this.cards[i].year, wiki: this.cards[i].wiki });
    return {
      answer: q.answer,
      a: full(q.a),
      b: full(q.b),
      c: full(q.c),
      gapB: q.gapB,
      gapC: q.gapC,
      surprise: q.surprise,
    };
  }
}

/**
 * A smaller deck for playing solo in the browser: evenly spaced through each tier's
 * difficulty order, so every level is still there. Only the cards it uses are kept.
 */
const TOPIC_MIN = 250;
export function sampleDeck(raw, keep = [14000, 5000], dailyFrom = null, dailyDays = 400) {
  const byTier = TIERS.map(() => []);
  for (const q of raw.questions) byTier[q[4]].push(q);
  const picked = [];
  // The Daily Challenge from dailyFrom on (a week back, for late players in far time zones).
  let daily = null;
  if (raw.daily) {
    const first = Math.max(0, dailyFrom ? dayDiff(raw.daily.start, dailyFrom) - 7 : 0);
    const days = raw.daily.days.slice(first, first + dailyDays);
    const at = new Map();
    const ids = days.map((day) => day.map((id) => {
      if (!at.has(id)) {
        at.set(id, picked.length);
        picked.push(raw.questions[id]);
      }
      return at.get(id);
    }));
    const start = new Date(Date.UTC(+raw.daily.start.slice(0, 4), +raw.daily.start.slice(5, 7) - 1, +raw.daily.start.slice(8, 10)) + first * DAY_MS)
      .toISOString().slice(0, 10);
    daily = { start, firstNumber: first + 1, days: ids };
  }
  const taken = new Set(picked);
  byTier.forEach((list, tier) => {
    list.sort((a, b) => a[5] - b[5]);
    const step = list.length / Math.min(keep[tier] ?? list.length, list.length || 1);
    for (let i = 0; i < list.length; i += step) {
      const q = list[Math.floor(i)];
      if (!taken.has(q)) { taken.add(q); picked.push(q); }
    }
    // Every topic keeps enough of its own questions, across the difficulty range, to play from.
    const topicOfRow = (q) => {
      const t = raw.cards[q[0]].topic;
      return t && (raw.cards[q[1]].topic === t || raw.cards[q[2]].topic === t) ? t : null;
    };
    const per = new Map();
    for (const q of list) {
      const t = topicOfRow(q);
      if (t) (per.get(t) ?? per.set(t, []).get(t)).push(q);
    }
    for (const qs of per.values()) {
      const have = qs.filter((q) => taken.has(q)).length;
      if (have >= TOPIC_MIN) continue;
      const step2 = qs.length / Math.min(TOPIC_MIN, qs.length);
      for (let i = 0; i < qs.length; i += step2) {
        const q = qs[Math.floor(i)];
        if (!taken.has(q)) { taken.add(q); picked.push(q); }
      }
    }
  });
  const remap = new Map();
  const cards = [];
  const questions = picked.map((q) => {
    const out = q.slice();
    for (const k of [0, 1, 2]) {
      if (!remap.has(q[k])) {
        remap.set(q[k], cards.length);
        cards.push(raw.cards[q[k]]);
      }
      out[k] = remap.get(q[k]);
    }
    return out;
  });
  return { ...raw, cards, questions, daily };
}
