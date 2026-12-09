// Builds artifact/deck.json: a smaller deck for the offline solo page.
// Keeps every difficulty level by taking evenly spaced questions from each tier.
//   node artifact/build.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const KEEP = { 0: 14000, 1: 5000 }; // classic, buff
const raw = JSON.parse(gunzipSync(readFileSync(new URL("../data/deck.json.gz", import.meta.url))).toString());
const byTier = { 0: [], 1: [] };
for (const q of raw.questions) byTier[q[4]].push(q);
const picked = [];
for (const [tier, list] of Object.entries(byTier)) {
  list.sort((a, b) => a[5] - b[5]);
  const step = list.length / Math.min(KEEP[tier], list.length);
  for (let i = 0; i < list.length; i += step) picked.push(list[Math.floor(i)]);
}
const remap = new Map();
const cards = [];
const questions = picked.map((q) => {
  const out = q.slice();
  for (const k of [0, 1, 2]) {
    if (!remap.has(q[k])) {
      remap.set(q[k], cards.length);
      const { wiki, kicker, title, tag, subtitle, date, year, category } = raw.cards[q[k]];
      cards.push({ kicker, title, tag, subtitle, date, year, category, wiki });
    }
    out[k] = remap.get(q[k]);
  }
  return out;
});
const deck = { ...raw, cards, questions };
const path = new URL("./deck.json", import.meta.url);
writeFileSync(path, JSON.stringify(deck));
console.log(`${cards.length} cards, ${questions.length} questions, ${(readFileSync(path).length / 1e6).toFixed(2)} MB`);
