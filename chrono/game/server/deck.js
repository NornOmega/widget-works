// The question deck: loading it, and choosing questions for a game.
//
// Every question in the deck was proven by the pipeline and re-proven by the independent
// checker (chrono/checker). This module only chooses among them; it never builds one.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const DEFAULT_PATH = fileURLToPath(new URL("../data/deck.json.gz", import.meta.url));

export const TIERS = ["classic", "buff"];

export function loadDeck(path = DEFAULT_PATH) {
  const raw = JSON.parse(gunzipSync(readFileSync(path)).toString("utf8"));
  return new Deck(raw);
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
   */
  pick({ tier = "classic", difficulty = 0.5, used = new Set(), mix = new Map(), rng = Math.random }) {
    const list = this.byTier[TIERS.indexOf(tier)];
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
    return { kicker: c.kicker, title: c.title, tag: c.tag, subtitle: c.subtitle };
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
