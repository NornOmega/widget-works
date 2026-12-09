"""Step 1b: add famous events by type, straight from Wikidata.

Vital Articles are mostly biographies and concepts, and hold only a few hundred dated
events. Battles, wars, revolutions, treaties, disasters, assassinations, expeditions,
spaceflights, landmark buildings, inventions and famous works are pulled here by class
(including subclasses), restricted to items with an English article and wide coverage.
Whether players have actually heard of them is decided later, by English readership.

Output: data/raw/event_seeds.jsonl.gz, one line per item: {qid, title, lists}.
"""
from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

from .http import get_json

SPARQL = "https://query.wikidata.org/sparql"
RAW = Path(__file__).resolve().parent.parent / "data" / "raw"

# (label, class QID, minimum sitelinks). Broad classes need a higher floor to stay
# within the query service's 60-second limit and to keep the candidate list sensible.
CLASSES = [
    ("battle", "Q178561", 20), ("siege", "Q188055", 15), ("war", "Q198", 20),
    ("revolution", "Q10931", 15), ("rebellion", "Q124734", 15), ("coup", "Q45382", 15),
    ("military operation", "Q645883", 15), ("invasion", "Q467011", 15),
    ("treaty", "Q131569", 15), ("declaration", "Q3542163", 15),
    ("assassination", "Q3882219", 10), ("massacre", "Q3199915", 20), ("terrorist attack", "Q2223653", 20),
    ("disaster", "Q3839081", 20), ("natural disaster", "Q8065", 20), ("volcanic eruption", "Q7692360", 10),
    ("earthquake", "Q7944", 25), ("pandemic", "Q12184", 10), ("epidemic", "Q44512", 20),
    ("expedition", "Q2401485", 10), ("spaceflight", "Q5916", 25), ("space probe", "Q26529", 30),
    ("election", "Q40231", 40), ("Olympic Games", "Q159821", 40), ("FIFA World Cup", "Q19317", 40),
    ("summit/conference", "Q2020153", 20), ("protest", "Q273120", 20),
    ("shipwreck/sinking", "Q852190", 20), ("aviation accident", "Q744913", 25),
    ("tower", "Q12518", 40), ("bridge", "Q12280", 40), ("castle", "Q23413", 40), ("palace", "Q16560", 40),
    ("cathedral", "Q2977", 40), ("temple", "Q44539", 40), ("monument", "Q4989906", 40),
    ("skyscraper", "Q11303", 40), ("canal", "Q12284", 40), ("dam", "Q12323", 40), ("stadium", "Q483110", 50),
    ("painting", "Q3305213", 30), ("sculpture", "Q860861", 30), ("novel", "Q8261", 40),
    ("play", "Q25379", 30), ("opera", "Q1344", 30), ("film", "Q11424", 60),
    ("musical work", "Q2188189", 40), ("album", "Q482994", 50),
    ("religious text", "Q179461", 25), ("legal document/constitution", "Q7755", 25),
    ("invention (has inventor)", None, 40),
]


def query(label: str, cls: str | None, min_sl: int) -> dict[str, str]:
    if cls is None:
        # P61 also names whoever discovered an asteroid, star or species; keep only items
        # whose class is not astronomical or biological.
        where = """?item wdt:P61 ?inventor .
      FILTER NOT EXISTS { ?item wdt:P31 ?c . VALUES ?c { wd:Q3863 wd:Q523 wd:Q318 wd:Q16521 wd:Q1931185
        wd:Q83373 wd:Q2154519 wd:Q1457376 wd:Q11344 wd:Q2247863 wd:Q4167836 wd:Q13442814 wd:Q1153690
        wd:Q204107 wd:Q71963409 wd:Q3168 wd:Q1332364 wd:Q115518 wd:Q2088753 wd:Q17444909 wd:Q6999 } }"""
    else:
        where = f"?item wdt:P31/wdt:P279* wd:{cls} ."
    q = f"""SELECT DISTINCT ?item ?title WHERE {{
      {where}
      ?item wikibase:sitelinks ?sl . FILTER(?sl >= {min_sl})
      ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
    }}"""
    d = get_json(SPARQL, {"query": q, "format": "json"}, tries=3)
    return {b["item"]["value"].rsplit("/", 1)[1]: b["title"]["value"] for b in d["results"]["bindings"]}


def main() -> None:
    seeds: dict[str, dict] = {}
    for label, cls, min_sl in CLASSES:
        try:
            found = query(label, cls, min_sl)
        except RuntimeError as exc:
            print(f"  {label}: FAILED ({str(exc)[-80:]})", file=sys.stderr)
            continue
        print(f"  {label}: {len(found)}", file=sys.stderr)
        for qid, title in found.items():
            s = seeds.setdefault(qid, {"qid": qid, "title": title, "lists": []})
            s["lists"].append(f"class/{label}")
    with gzip.open(RAW / "event_seeds.jsonl.gz", "wt", encoding="utf-8") as f:
        for qid in sorted(seeds, key=lambda q: int(q[1:])):
            f.write(json.dumps(seeds[qid], ensure_ascii=False) + "\n")
    print(f"wrote {len(seeds)} event seeds", file=sys.stderr)


if __name__ == "__main__":
    main()
