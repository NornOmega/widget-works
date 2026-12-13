"""Step 3c: films and TV series made in South Asia, by Wikidata's country of origin (P495).

English Wikipedia has a very large Indian readership, so an Indian film is read far more on it
than its fame among the game's players warrants (most have never heard of My Name Is Khan or
Jawan). build_events raises the bar for these. Output: data/raw/regional.json [qid, ...].
"""
from __future__ import annotations

import json
from pathlib import Path

from .http import get_json

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
SPARQL = "https://query.wikidata.org/sparql"
COUNTRIES = {"Q668": "India", "Q843": "Pakistan", "Q902": "Bangladesh"}
WORKS = {"Q11424": "film", "Q5398426": "television series"}


def main() -> None:
    found: set[str] = set()
    for country in COUNTRIES:
        for work in WORKS:
            q = f"SELECT ?x WHERE {{ ?x wdt:P31 wd:{work}; wdt:P495 wd:{country} }}"
            d = get_json(SPARQL, {"query": q, "format": "json"}, tries=4)
            ids = {b["x"]["value"].rsplit("/", 1)[1] for b in d["results"]["bindings"]}
            print(f"  {COUNTRIES[country]} {WORKS[work]}: {len(ids):,}")
            found |= ids
    (RAW / "regional.json").write_text(json.dumps(sorted(found)))
    print(f"wrote data/raw/regional.json: {len(found):,} items")


if __name__ == "__main__":
    main()
