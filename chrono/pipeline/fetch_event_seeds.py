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
    # history and world events
    ("battle", "Q178561", 15), ("siege", "Q188055", 15), ("war", "Q198", 15),
    ("revolution", "Q10931", 12), ("rebellion", "Q124734", 15), ("coup", "Q45382", 15),
    ("military operation", "Q645883", 15), ("invasion", "Q467011", 12),
    ("treaty", "Q131569", 12), ("assassination", "Q3882219", 10), ("massacre", "Q3199915", 20),
    ("terrorist attack", "Q2223653", 20), ("protest", "Q273120", 15), ("expedition", "Q2401485", 10),
    ("election", "Q40231", 30), ("summit/conference", "Q2020153", 20), ("historical event", "Q13418847", 40),
    ("economic crisis", "Q290178", 15), ("speech", "Q861911", 15),
    # disasters
    ("disaster", "Q3839081", 15), ("natural disaster", "Q8065", 15), ("volcanic eruption", "Q7692360", 10),
    ("earthquake", "Q7944", 20), ("tropical cyclone", "Q8092", 20), ("flood", "Q8068", 20),
    ("fire", "Q168983", 15), ("pandemic", "Q12184", 10), ("epidemic", "Q44512", 15),
    ("shipwreck/sinking", "Q852190", 15), ("aviation accident", "Q744913", 20),
    ("nuclear accident", "Q15725976", 10), ("industrial disaster", "Q1361229", 15),
    # science, technology, space
    ("spaceflight", "Q5916", 20), ("space probe", "Q26529", 25), ("space station", "Q25956", 15),
    ("invention (has inventor)", None, 30),
    # buildings and landmarks
    ("building", "Q41176", 45), ("tower", "Q12518", 25), ("bridge", "Q12280", 25), ("castle", "Q23413", 30),
    ("palace", "Q16560", 30), ("cathedral", "Q2977", 30), ("church", "Q16970", 40), ("temple", "Q44539", 30),
    ("monument", "Q4989906", 25), ("skyscraper", "Q11303", 25), ("canal", "Q12284", 25), ("dam", "Q12323", 25),
    ("stadium", "Q483110", 35), ("museum", "Q33506", 35), ("statue", "Q179700", 20), ("wall", "Q42948", 20),
    ("amusement park", "Q194195", 20), ("airport", "Q1248784", 40),
    # works: films, books, music, TV, games, art
    ("film", "Q11424", 20), ("literary work", "Q7725634", 20), ("television series", "Q5398426", 25),
    ("album", "Q482994", 25), ("single/song", "Q134556", 25), ("song", "Q7366", 30), ("musical", "Q2743", 15),
    ("video game", "Q7889", 25), ("painting", "Q3305213", 15), ("sculpture", "Q860861", 20),
    ("play", "Q25379", 15), ("opera", "Q1344", 20), ("musical work", "Q2188189", 30),
    ("comic", "Q1004", 25), ("religious text", "Q179461", 20), ("constitution/legal document", "Q7755", 20),
    # sport
    ("FIFA World Cup", "P3450:Q19317", 10), ("Super Bowl", "P3450:Q32096", 5),
    ("Summer Olympics", "label:Summer Olympic Games edition", 10),
    ("Winter Olympics", "label:Winter Olympic Games edition", 10),
]


def query(label: str, cls: str | None, min_sl: int) -> dict[str, str]:
    if cls is None:
        # P61 also names whoever discovered an asteroid, star or species; keep only items
        # whose class is not astronomical or biological.
        where = """?item wdt:P61 ?inventor .
      FILTER NOT EXISTS { ?item wdt:P31 ?c . VALUES ?c { wd:Q3863 wd:Q523 wd:Q318 wd:Q16521 wd:Q1931185
        wd:Q83373 wd:Q2154519 wd:Q1457376 wd:Q11344 wd:Q2247863 wd:Q4167836 wd:Q13442814 wd:Q1153690
        wd:Q204107 wd:Q71963409 wd:Q3168 wd:Q1332364 wd:Q115518 wd:Q2088753 wd:Q17444909 wd:Q6999 } }"""
    elif cls.startswith("P"):
        prop, target = cls.split(":")
        where = f"?item wdt:{prop} wd:{target} ."
    elif cls.startswith("label:"):
        where = f'?item wdt:P31 ?c . ?c rdfs:label "{cls[6:]}"@en .'
    else:
        where = f"?item wdt:P31/wdt:P279* wd:{cls} ."
    q = f"""SELECT DISTINCT ?item ?title WHERE {{
      {where}
      ?item wikibase:sitelinks ?sl . FILTER(?sl >= {min_sl})
      ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
    }}"""
    d = get_json(SPARQL, {"query": q, "format": "json"}, tries=4)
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
