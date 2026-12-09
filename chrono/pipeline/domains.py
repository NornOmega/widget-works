"""Which broad domain each Wikidata class belongs to, so a date can be worded correctly.

'Inception' means construction for a cathedral, founding for a city, creation for a
painting. We resolve every P31 class of our items against a few root classes via
P279* (subclass of) on the Wikidata Query Service, and cache the answer.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from .http import get_json

SPARQL = "https://query.wikidata.org/sparql"
CACHE = Path(__file__).resolve().parent.parent / ".cache" / "class_domains_v2.json"

# Order matters: the first matching domain wins. A city that is also a fortification is
# founded, not constructed; a company with a headquarters building is founded, too.
ROOTS = [
    ("human", ["Q5"]),
    ("taxon", ["Q16521"]),
    ("settlement", ["Q486972"]),
    ("polity", ["Q7275", "Q6256", "Q1048835", "Q3024240"]),
    ("organization", ["Q43229", "Q4830453"]),
    ("structure", ["Q811979", "Q41176"]),
    ("screen_or_record", ["Q11424", "Q482994", "Q5398426", "Q7889"]),
    ("work", ["Q17537576", "Q838948", "Q7725634", "Q2188189", "Q386724"]),
    ("spaceflight", ["Q5916", "Q2133344"]),
    ("occurrence", ["Q1190554", "Q1656682", "Q178561", "Q198", "Q13418847"]),
    ("invention", ["Q39546", "Q11019", "Q11016", "Q42889", "Q12271"]),
    ("discovery", ["Q11344", "Q6999", "Q11173"]),
]


def resolve(classes: set[str]) -> dict[str, list[str]]:
    """class QID -> every domain it falls under (domain_of applies the priority order)."""
    cache: dict[str, list[str]] = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    todo = sorted(c for c in classes if c not in cache)
    roots = {q: name for name, qs in ROOTS for q in qs}
    for i in range(0, len(todo), 150):
        chunk = todo[i:i + 150]
        q = ("SELECT ?c ?root WHERE { VALUES ?c { %s } VALUES ?root { %s } ?c wdt:P279* ?root }"
             % (" ".join("wd:" + c for c in chunk), " ".join("wd:" + r for r in roots)))
        d = get_json(SPARQL, {"query": q, "format": "json"})
        found: dict[str, set[str]] = {}
        for b in d["results"]["bindings"]:
            c = b["c"]["value"].rsplit("/", 1)[1]
            r = b["root"]["value"].rsplit("/", 1)[1]
            found.setdefault(c, set()).add(roots[r])
        for c in chunk:
            cache[c] = sorted(found.get(c, set()))
        print(f"  classes {i + len(chunk)}/{len(todo)}", file=sys.stderr)
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(cache, indent=0, sort_keys=True))
    return cache


def domain_of(p31: list[str], cache: dict[str, list[str]]) -> str:
    order = [name for name, _ in ROOTS]
    names = {n for c in p31 for n in cache.get(c, [])}
    return next((n for n in order if n in names), "other")
