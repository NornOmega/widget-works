// Builds artifact/solo-deck.json for the single-page build (the server makes the same
// sample on the fly at /solo-deck.json). It carries the Daily Challenge from the build date on
// (400 days); rebuild before then.   node artifact/build.mjs [YYYY-MM-DD]

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sampleDeck } from "../server/deck-core.js";

const raw = JSON.parse(gunzipSync(readFileSync(new URL("../data/deck.json.gz", import.meta.url))).toString());
const from = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const deck = sampleDeck(raw, undefined, from);
const path = new URL("./solo-deck.json", import.meta.url);
writeFileSync(path, JSON.stringify(deck));
console.log(`${deck.cards.length} cards, daily from ${from}, ${deck.questions.length} questions, ${(readFileSync(path).length / 1e6).toFixed(2)} MB`);
