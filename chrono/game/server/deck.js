// Loading the deck from disk (server only). The selection logic is in deck-core.js.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { Deck } from "./deck-core.js";

export { Deck, TIERS, sampleDeck } from "./deck-core.js";

const DEFAULT_PATH = fileURLToPath(new URL("../data/deck.json.gz", import.meta.url));

export function loadDeck(path = DEFAULT_PATH) {
  const raw = JSON.parse(gunzipSync(readFileSync(path)).toString("utf8"));
  const deck = new Deck(raw);
  deck.raw = raw;
  return deck;
}
