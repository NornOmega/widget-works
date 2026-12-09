// Builds artifact/solo-deck.json for the single-page build (the server makes the same
// sample on the fly at /solo-deck.json).   node artifact/build.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sampleDeck } from "../server/deck-core.js";

const raw = JSON.parse(gunzipSync(readFileSync(new URL("../data/deck.json.gz", import.meta.url))).toString());
const deck = sampleDeck(raw);
const path = new URL("./solo-deck.json", import.meta.url);
writeFileSync(path, JSON.stringify(deck));
console.log(`${deck.cards.length} cards, ${deck.questions.length} questions, ${(readFileSync(path).length / 1e6).toFixed(2)} MB`);
