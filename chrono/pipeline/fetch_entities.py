"""Step 2: fetch the raw Wikidata JSON for every seed that has a date, trimmed to the date properties.

Output: data/raw/entities.jsonl.gz. Each line keeps the statements exactly as Wikidata
serves them (values, rank, qualifiers), so later steps and the independent checker
work from the source rather than from anything this pipeline has derived.
"""
from __future__ import annotations

import gzip
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .http import get_json

API = "https://www.wikidata.org/w/api.php"
DATA = Path(__file__).resolve().parent.parent / "data" / "raw"

DATE_PROPS = {
    "P569": "date of birth",
    "P570": "date of death",
    "P571": "inception",
    "P576": "dissolved, abolished or demolished",
    "P577": "publication date",
    "P580": "start time",
    "P582": "end time",
    "P585": "point in time",
    "P575": "time of discovery or invention",
    "P1619": "date of official opening",
    "P1191": "date of first performance",
    "P620": "time of landing",  # fetched but unused: for spacecraft it is the return, not the Moon
    "P619": "UTC date of spacecraft launch",
}
KEEP_PROPS = set(DATE_PROPS) | {"P31"}
QUALIFIERS = {"P1319", "P1326", "P1480"}  # earliest date, latest date, sourcing circumstances


def trim(entity: dict) -> dict:
    claims = {}
    for pid, stmts in entity.get("claims", {}).items():
        if pid not in KEEP_PROPS:
            continue
        kept = []
        for s in stmts:
            q = {k: v for k, v in s.get("qualifiers", {}).items() if k in QUALIFIERS}
            kept.append({"mainsnak": s["mainsnak"], "rank": s.get("rank", "normal"), "qualifiers": q,
                         "id": s.get("id")})
        claims[pid] = kept
    sitelinks = entity.get("sitelinks", {})
    return {
        "id": entity["id"],
        "lastrevid": entity.get("lastrevid"),
        # Wikidata now often stores a name once, as the language-neutral "mul" label.
        "label": (entity.get("labels", {}).get("en") or entity.get("labels", {}).get("mul") or {}).get("value"),
        "description": (entity.get("descriptions", {}).get("en") or {}).get("value"),
        "enwiki": sitelinks.get("enwiki", {}).get("title"),
        "sitelink_count": len(sitelinks),
        "claims": claims,
    }


SPARQL = "https://query.wikidata.org/sparql"
TRIMMED_CACHE = Path(__file__).resolve().parent.parent / ".cache" / "entities"
PREFILTER_CACHE = Path(__file__).resolve().parent.parent / ".cache" / "prefilter.json"
ENTITY_DATA = "https://www.wikidata.org/wiki/Special:EntityData/{}.json"


def dated_subset(qids: list[str]) -> set[str]:
    """Cheap pre-filter on the query service: which items have any date property at all."""
    # A property-path alternation, not VALUES ?p: the query service silently matches
    # nothing when the predicate is bound through VALUES.
    path = "|".join("wdt:" + p for p in DATE_PROPS)
    # Answers are remembered (qid -> has a date), so a rerun with more seeds only asks about new ones.
    known: dict[str, bool] = json.loads(PREFILTER_CACHE.read_text()) if PREFILTER_CACHE.exists() else {}
    out: set[str] = {q for q in qids if known.get(q)}
    todo = [q for q in qids if q not in known]
    print(f"  prefilter: {len(qids) - len(todo)} known, {len(todo)} to ask", file=sys.stderr)
    for i in range(0, len(todo), 200):
        chunk = todo[i:i + 200]
        q = ("SELECT DISTINCT ?item WHERE { VALUES ?item { %s } ?item %s ?t }"
             % (" ".join("wd:" + x for x in chunk), path))
        d = get_json(SPARQL, {"query": q, "format": "json"})
        found = {b["item"]["value"].rsplit("/", 1)[1] for b in d["results"]["bindings"]}
        if not found:
            raise RuntimeError(f"no dated items among {chunk[:3]}...: the pre-filter query is broken")
        out |= found
        known.update({q: q in found for q in chunk})
        PREFILTER_CACHE.write_text(json.dumps(known))
        if i % 5000 == 0:
            print(f"  prefilter {i}/{len(todo)}: {len(out)} dated", file=sys.stderr)
    return out


def fetch_one(qid: str) -> dict | None:
    """The full raw JSON of one item (cached by Wikimedia's CDN), trimmed to what we use.
    A redirected item comes back under its new id; we keep that."""
    cached = TRIMMED_CACHE / f"{qid}.json"
    if cached.exists():
        return json.loads(cached.read_text()) or None
    d = get_json(ENTITY_DATA.format(qid), cache=False)
    ents = list(d.get("entities", {}).values())
    ent = trim(ents[0]) if ents and "missing" not in ents[0] else None
    TRIMMED_CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(ent, ensure_ascii=False))
    return ent


def main() -> None:
    qids: list[str] = []
    for name in ("seeds.jsonl.gz", "event_seeds.jsonl.gz"):  # Vital Articles + events by class
        if (DATA / name).exists():
            with gzip.open(DATA / name, "rt", encoding="utf-8") as f:
                qids += [json.loads(line)["qid"] for line in f]
    qids = sorted(set(qids), key=lambda q: int(q[1:]))
    dated = sorted(dated_subset(qids), key=lambda q: int(q[1:]))
    print(f"{len(qids)} seeds, {len(dated)} with a date property", file=sys.stderr)
    out = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for n, ent in enumerate(pool.map(fetch_one, dated)):
            if ent:
                out.append(ent)
            if n % 1000 == 0:
                print(f"  entity {n}/{len(dated)}", file=sys.stderr)
    out.sort(key=lambda e: int(e["id"][1:]))
    with gzip.open(DATA / "entities.jsonl.gz", "wt", encoding="utf-8") as f:
        for e in out:
            f.write(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"wrote {len(out)} entities", file=sys.stderr)


if __name__ == "__main__":
    main()
