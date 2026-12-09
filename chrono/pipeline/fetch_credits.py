"""Who made or starred in each screen card, for its context line.

"Film directed by Gavin O'Connor" means little to most players; "starring Ben Affleck and Anna
Kendrick" places it at once. Wikidata lists cast members (P161) in billing order; games get
their developer (P178). Only names are used, never dates.

Output: data/raw/credits.json  {enwiki title: {"cast": [name, name], "developer": [name]}}
"""
import gzip
import json
import sys
from pathlib import Path

from .http import get_json

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw" / "credits.json"
API = "https://www.wikidata.org/w/api.php"
WANT = {"film": ("P161",), "tv": ("P161",), "game": ("P178",)}


def entities(ids: list[str], props: str) -> dict:
    out = {}
    for i in range(0, len(ids), 50):
        d = get_json(API, {"action": "wbgetentities", "ids": "|".join(ids[i:i + 50]), "props": props,
                           "languages": "en|mul", "format": "json"})
        out.update(d.get("entities", {}))
    return out


def values(claims: dict, pid: str, n: int) -> list[str]:
    stmts = [s for s in claims.get(pid, []) if s.get("rank") != "deprecated"]
    preferred = [s for s in stmts if s.get("rank") == "preferred"]
    ids = []
    for s in (preferred or stmts):
        v = s["mainsnak"].get("datavalue", {}).get("value", {})
        if isinstance(v, dict) and v.get("id") and v["id"] not in ids:
            ids.append(v["id"])
    return ids[:n]


def main() -> None:
    cards = {}
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            if ev["tier"] and ev.get("kind") in WANT and ev.get("enwiki"):
                cards[ev["qid"]] = (ev["enwiki"], ev["kind"])
    print(f"{len(cards)} screen and game cards", file=sys.stderr)
    found = entities(sorted(cards), "claims")
    people = {}
    for qid, (title, kind) in cards.items():
        claims = found.get(qid, {}).get("claims", {})
        people[title] = {
            "cast": values(claims, "P161", 2) if kind in ("film", "tv") else [],
            "developer": values(claims, "P178", 1) if kind == "game" else [],
        }
    ids = sorted({x for v in people.values() for x in v["cast"] + v["developer"]})
    names = {}
    for qid, e in entities(ids, "labels").items():
        labels = e.get("labels", {})
        names[qid] = (labels.get("en") or labels.get("mul") or {}).get("value")
    out = {t: {k: [names[x] for x in v if names.get(x)] for k, v in p.items()} for t, p in people.items()}
    OUT.write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, indent=0))
    print(f"wrote {OUT.relative_to(ROOT)}: {sum(bool(v['cast'] or v['developer']) for v in out.values())} with credits",
          file=sys.stderr)


if __name__ == "__main__":
    main()
