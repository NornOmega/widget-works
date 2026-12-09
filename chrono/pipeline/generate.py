"""Step 4: generate questions: "Was A closer in time to B or to C?"

Every candidate must pass chronology.decide(), which proves the answer under every
reading of all three dates plus a safety margin (POLICY.md section 5). Candidates are
drawn so that the bank is hard in two different ways, tagged separately:

* close: the two gaps are nearly equal (gap ratio near 1).
* surprise: a "compressed timeline" reading gets it wrong. People judge distances
  in the past roughly logarithmically: everything ancient feels close together. We
  model that intuition as comparing log(years ago), and tag a question as surprising
  when that model picks the wrong answer. Cleopatra is closer to the Moon landing
  than to the Great Pyramid; log-time says the pyramid.

Output: data/bank.jsonl.gz
"""
from __future__ import annotations

import bisect
import gzip
import json
import math
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

from .chronology import PRESENT_YEAR, decide

ROOT = Path(__file__).resolve().parent.parent
SEED = 20261209

MIN_FAMILIARITY = 40          # language editions; see README "familiarity"
MAX_USES_PER_EVENT = 40
ATTEMPTS_PER_ANCHOR = 60
TARGET_RATIO = (0.55, 1.0)
PEOPLE_SHARE = 0.5    # gap ratio window for "close" draws


def years_ago(ev: dict) -> float:
    return max(PRESENT_YEAR + 0.5 - ev["year"], 0.5)


def naive_log_choice(a: dict, b: dict, c: dict) -> str:
    la, lb, lc = (math.log(years_ago(x)) for x in (a, b, c))
    return "B" if abs(la - lb) < abs(la - lc) else "C"


def features(a: dict, b: dict, c: dict, answer: str) -> dict:
    gab = abs(a["year"] - b["year"])
    gac = abs(a["year"] - c["year"])
    ratio = min(gab, gac) / max(gab, gac) if max(gab, gac) > 0 else 1.0
    straddle = (b["year"] - a["year"]) * (c["year"] - a["year"]) < 0
    surprise = naive_log_choice(a, b, c) != answer
    fam = min(a["familiarity"], b["familiarity"], c["familiarity"])
    # Prior difficulty on an Elo-like scale, to be replaced by fitted item ratings once
    # play data exists (docs/DIFFICULTY.md). Closer ratios and counter-intuitive answers
    # are harder; obscure events are harder.
    prior = 1000 + 500 * ratio ** 2 + (250 if surprise else 0) - 120 * math.log2(max(fam, 1) / 100)
    return {
        "gap_b_years": round(gab, 1), "gap_c_years": round(gac, 1), "ratio": round(ratio, 3),
        "straddle": straddle, "surprise": surprise, "min_familiarity": fam,
        "scale": round(math.log10(max(gab, gac, 1)), 2), "prior_rating": round(prior),
    }


def main() -> None:
    rnd = random.Random(SEED)
    events = []
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            if ev["needs_review"] or ev["familiarity"] < MIN_FAMILIARITY:
                continue
            ev["iv"] = (ev["lo"], ev["hi"])
            events.append(ev)
    events.sort(key=lambda e: e["year"])
    # Births and deaths are most of the events; draw partners half the time from each
    # pool so battles, buildings, works and states get their share of the bank.
    pools = {
        "people": [e for e in events if e["prop"] in ("P569", "P570")],
        "other": [e for e in events if e["prop"] not in ("P569", "P570")],
    }
    pool_years = {k: [e["year"] for e in v] for k, v in pools.items()}
    print(f"{len(events)} eligible events ({len(pools['people'])} births/deaths, "
          f"{len(pools['other'])} other)", file=sys.stderr)

    def near(target_year: float, k: int = 12) -> dict | None:
        name = "people" if rnd.random() < PEOPLE_SHARE else "other"
        evs, years = pools[name], pool_years[name]
        i = bisect.bisect_left(years, target_year)
        lo, hi = max(0, i - k // 2), min(len(evs), i + k // 2)
        if lo >= hi:
            return None
        cand = evs[rnd.randrange(lo, hi)]
        # A neighbour that is far from the target (sparse eras) is not a useful draw.
        if abs(cand["year"] - target_year) > max(2.0, 0.25 * abs(target_year - 2026)):
            return None
        return cand

    uses: Counter = Counter()
    seen: set = set()
    bank = []
    reasons: Counter = Counter()
    order = list(range(len(events)))
    rnd.shuffle(order)
    for idx in order:
        a = events[idx]
        if a["prop"] in ("P569", "P570") and rnd.random() < 0.4:
            continue  # thin out people as anchors too
        if uses[a["id"]] >= MAX_USES_PER_EVENT:
            continue
        age = years_ago(a)
        for _ in range(ATTEMPTS_PER_ANCHOR):
            # Pick a gap on a log scale between a year and the anchor's whole age (x3),
            # so questions exist at every timescale, from decades to millennia.
            g1 = math.exp(rnd.uniform(math.log(1.5), math.log(max(3.0, age * 3))))
            mode = rnd.random()
            if mode < 0.7:  # straddle: one before, one after, gaps similar
                r = rnd.uniform(*TARGET_RATIO)
                g2 = g1 * r if rnd.random() < 0.5 else g1 / r
                b, c = near(a["year"] - g1), near(a["year"] + g2)
            else:           # same side: two events in the same direction, both distant
                r = rnd.uniform(0.35, 0.9)
                sign = rnd.choice((-1, 1))
                b, c = near(a["year"] + sign * g1), near(a["year"] + sign * g1 * r)
            if b is None or c is None:
                reasons["nothing near target"] += 1
                continue
            if len({a["qid"], b["qid"], c["qid"]}) < 3:
                reasons["repeated item"] += 1
                continue
            if uses[b["id"]] >= MAX_USES_PER_EVENT or uses[c["id"]] >= MAX_USES_PER_EVENT:
                reasons["event used enough"] += 1
                continue
            key = (a["id"], *sorted((b["id"], c["id"])))
            if key in seen:
                reasons["duplicate"] += 1
                continue
            seen.add(key)
            ans = decide(a["iv"], b["iv"], c["iv"])
            if ans is None:
                reasons["not provable under date uncertainty"] += 1
                continue
            f = features(a, b, c, ans)
            if f["ratio"] < 0.3 and not f["surprise"]:
                reasons["too easy (ratio < 0.3, unsurprising)"] += 1
                continue
            bank.append({"a": a["id"], "b": b["id"], "c": c["id"], "answer": ans, **f})
            for e in (a, b, c):
                uses[e["id"]] += 1
    for i, q in enumerate(bank):
        q["qid"] = f"q{i:06d}"
    with gzip.open(ROOT / "data" / "bank.jsonl.gz", "wt", encoding="utf-8") as f:
        for q in bank:
            f.write(json.dumps(q) + "\n")
    print(f"{len(bank)} questions", file=sys.stderr)
    for r, n in reasons.most_common():
        print(f"  skipped {n:8d}  {r}", file=sys.stderr)
    print(f"  surprise: {sum(q['surprise'] for q in bank)}  close (ratio>0.8): "
          f"{sum(q['ratio'] > 0.8 for q in bank)}  straddle: {sum(q['straddle'] for q in bank)}", file=sys.stderr)


if __name__ == "__main__":
    main()
