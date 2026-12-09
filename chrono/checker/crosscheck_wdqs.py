"""Cross-check the checker's calendar handling against Wikimedia's own conversion.

The Wikidata Query Service publishes each date as an xsd:dateTime in astronomical year
numbering, already converted to the proleptic Gregorian calendar (for day precision).
We fetch the same statements by statement ID and compare:

* day precision: the checker's day (from the JSON, via its own Julian/Gregorian code)
  must be the exact day the query service reports;
* year/month precision: the astronomical years must match.

This catches BCE off-by-one and Julian conversion errors with an implementation we did
not write. Writes reports/crosscheck_wdqs.md.

Usage: python -m checker.crosscheck_wdqs [sample_size]
"""
from __future__ import annotations

import gzip
import json
import random
import sys
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

from .check_bank import JULIAN_MODEL, fixed_gregorian, parse, to_fixed

ROOT = Path(__file__).resolve().parent.parent
SPARQL = "https://query.wikidata.org/sparql"
UA = "chrono-trivia-checker/0.1 (offline question-bank verification)"


def sparql(query: str) -> list[dict]:
    body = urllib.parse.urlencode({"query": query}).encode()
    req = urllib.request.Request(SPARQL, data=body, headers={
        "User-Agent": UA, "Accept": "application/sparql-results+json",
        "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["results"]["bindings"]


def main(n: int = 600) -> int:
    rnd = random.Random(7)
    used = set()
    with gzip.open(ROOT / "data" / "bank.jsonl.gz", "rt") as f:
        for line in f:
            q = json.loads(line)
            used |= {q["a"].split(":")[0], q["b"].split(":")[0], q["c"].split(":")[0]}
    stmts = []
    with gzip.open(ROOT / "data" / "raw" / "entities.jsonl.gz", "rt") as f:
        for line in f:
            e = json.loads(line)
            if e["id"] not in used:
                continue
            for pid, sts in e["claims"].items():
                if pid == "P31":
                    continue
                for s in sts:
                    if s["mainsnak"].get("snaktype") == "value" and s.get("id"):
                        stmts.append((e["id"], pid, s))
    # Oversample the cases that matter: BCE dates and Julian day-precision dates.
    def weight(t):
        v = t[2]["mainsnak"]["datavalue"]["value"]
        return 5 if v["time"].startswith("-") or v["calendarmodel"] == JULIAN_MODEL else 1
    pool = [t for t in stmts for _ in range(weight(t))]
    sample = list({t[2]["id"]: t for t in rnd.sample(pool, min(n * 2, len(pool)))}.values())[:n]

    results = Counter()
    problems = []
    for i in range(0, len(sample), 100):
        chunk = sample[i:i + 100]
        ids = " ".join("wds:" + t[2]["id"].replace("$", "-") for t in chunk)
        rows = sparql("SELECT ?st ?t ?prec WHERE { VALUES ?st { %s } ?st ?psv ?v . "
                      "?v wikibase:timeValue ?t ; wikibase:timePrecision ?prec . "
                      "FILTER(STRSTARTS(STR(?psv), 'http://www.wikidata.org/prop/statement/value/')) }" % ids)
        got = {r["st"]["value"].rsplit("/", 1)[1]: r["t"]["value"] for r in rows}
        for qid, pid, s in chunk:
            v = s["mainsnak"]["datavalue"]["value"]
            sid = s["id"].replace("$", "-")
            if sid not in got:
                results["statement no longer on Wikidata (edited since snapshot)"] += 1
                continue
            w = got[sid]
            neg = w.startswith("-")
            wy, wm, wd = w.lstrip("-+").split("T")[0].rsplit("-", 2)
            wy = -int(wy) if neg else int(wy)
            y, m, d, p, jul, _, _ = parse(v)
            kind = ("BCE " if y <= 0 else "CE ") + ("Julian " if jul else "Gregorian ") + \
                   {11: "day", 10: "month", 9: "year"}.get(p, "coarser")
            if p == 11:
                mine = to_fixed(y, m, d, jul)
                theirs = fixed_gregorian(wy, int(wm), int(wd))
                ok = mine == theirs
            elif p in (9, 10):
                ok = y == wy
            else:
                results[f"skipped ({kind})"] += 1
                continue
            results[f"{'agree' if ok else 'DISAGREE'}: {kind}"] += 1
            if not ok:
                problems.append(f"{qid} {pid} {v['time']} (prec {p}) -> checker {y}-{m}-{d}, WDQS {w}")

    out = ROOT / "reports" / "crosscheck_wdqs.md"
    out.parent.mkdir(exist_ok=True)
    lines = ["# Cross-check against the Wikidata Query Service", "",
             f"{len(sample)} statements sampled from items used in the bank (BCE and Julian oversampled).", "",
             "| Case | Statements |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in sorted(results.items())]
    lines += ["", f"Disagreements: {len(problems)}"] + [f"- {p}" for p in problems[:200]]
    out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:40]))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(int(sys.argv[1]) if len(sys.argv) > 1 else 600))
