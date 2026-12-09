"""Which broad domain each Wikidata class belongs to, so a date can be worded correctly.

'Inception' means construction for a cathedral, founding for a city, creation for a
painting. We resolve every P31 class of our items against a few root classes via
P279* (subclass of) on the Wikidata Query Service, and cache the answer.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

from .http import get_json

SPARQL = "https://query.wikidata.org/sparql"

# Order matters: the first matching domain wins. A city that is also a fortification is
# founded, not constructed; a company with a headquarters building is founded, too.
ROOTS = [
    ("human", ["Q5"]),
    ("taxon", ["Q16521"]),
    ("violence", ["Q3199915", "Q2223653", "Q21480300", "Q41397", "Q4688003", "Q217327", "Q898712"]),
    ("disaster", ["Q3839081", "Q744913", "Q8065", "Q179057", "Q852190", "Q15725976", "Q1361229"]),
    # Not events: concepts, genres, offices, peoples, movements. No card wording exists for them.
    # Kept deliberately narrow: on Wikidata, "battle" is a subclass of "mathematical concept"
    # and of "academic discipline", so broad roots remove real history.
    ("concept", ["Q188451", "Q41710", "Q4164871", "Q8432", "Q465299", "Q968159", "Q7257"]),
    ("settlement", ["Q486972"]),
    ("polity", ["Q7275", "Q6256", "Q1048835", "Q3024240"]),
    ("organization", ["Q43229", "Q4830453"]),
    ("structure", ["Q811979", "Q41176"]),
    ("software", ["Q7397", "Q35127", "Q166142", "Q1668024", "Q9143"]),
    ("screen_or_record", ["Q11424", "Q482994", "Q5398426", "Q7889"]),
    ("work", ["Q17537576", "Q838948", "Q7725634", "Q2188189", "Q386724"]),
    ("spaceflight", ["Q5916", "Q2133344"]),
    ("occurrence", ["Q1190554", "Q1656682", "Q178561", "Q198", "Q13418847"]),
    ("invention", ["Q39546", "Q11019", "Q11016", "Q42889", "Q12271"]),
    ("discovery", ["Q11344", "Q6999", "Q11173"]),
]


# The cache is keyed to ROOTS: changing a domain definition re-resolves every class.
CACHE = Path(__file__).resolve().parent.parent / ".cache" / (
    "class_domains_" + hashlib.sha256(json.dumps(ROOTS).encode()).hexdigest()[:12] + ".json")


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


# Wikimedia's own bookkeeping classes say nothing about what a thing is.
META_CLASSES = {"Q17633526", "Q4167836", "Q13406463", "Q4167410", "Q11266439", "Q17362920", "Q15184295"}


def domain_of(p31: list[str], cache: dict[str, list[str]]) -> str:
    """Prefer domains that some class of the item belongs to *exclusively*. The Colosseum
    is an amphitheatre (only a structure) and a museum (structure and organization), so
    it is a structure, not something that was founded."""
    order = [name for name, _ in ROOTS]
    p31 = [c for c in p31 if c not in META_CLASSES]
    # Violence wins outright: a hijacked flight is an attack, whatever else it is.
    if any("violence" in cache.get(c, []) for c in p31):
        return "violence"
    # A monument that is also a museum is still a building, not something "founded".
    if any(cache.get(c) == ["structure"] for c in p31) or \
            any("structure" in cache.get(c, []) and "organization" in cache.get(c, []) for c in p31):
        if not any(d in ("settlement", "polity") for c in p31 for d in cache.get(c, [])):
            return "structure"
    exclusive = {cache[c][0] for c in p31 if len(cache.get(c, [])) == 1}
    if exclusive:
        return next(n for n in order if n in exclusive)
    names = {n for c in p31 for n in cache.get(c, [])}
    return next((n for n in order if n in names), "other")
