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
from .topics import topic_of

ROOT = Path(__file__).resolve().parent.parent
SEED = 20261209


TIER_ORDER = ["classic", "buff"]   # from build_events.TIERS
USES_PER_EVENT = {"classic": 150, "buff": 60}
ATTEMPTS_PER_ANCHOR = {"classic": 400, "buff": 120}
TARGET_RATIO = (0.55, 1.0)  # gap ratio window for "close" draws
CATEGORY_SHARE = {  # docs/FAMILIARITY.md, "Category balance"
    "world_events": 0.30, "screen": 0.15, "books_art": 0.12, "buildings": 0.12,
    "disasters": 0.10, "science": 0.08, "people": 0.08, "states_orgs": 0.05,
}
MAX_PEOPLE_PER_QUESTION = 1
# Themed pass: the game's topic modes play questions whose prompt and at least one answer share
# a topic (chrono/pipeline/topics.py). The mixed pass above makes those only by chance, so each
# topic's events also anchor questions drawn from their own topic. Per-tier attempts and use caps.
THEMED_ATTEMPTS = {"classic": 260, "buff": 140}
THEMED_USES = {"classic": 120, "buff": 60}
THEMED_SAME_BOTH = 0.6  # share of themed draws with both answers from the topic, not just one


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
    prior = 1000 + 500 * ratio ** 2 + (250 if surprise else 0) - 120 * math.log2(max(fam, 1) / 2000)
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
            if ev["needs_review"] or ev["tier"] is None:
                continue
            ev["iv"] = (ev["lo"], ev["hi"])
            ev["rank"] = TIER_ORDER.index(ev["tier"])
            ev["topic"] = topic_of(ev)
            events.append(ev)
    events.sort(key=lambda e: e["year"])
    seen: set = set()
    bank: list[dict] = []
    reasons: Counter = Counter()
    for t, tier in enumerate(TIER_ORDER):
        # Each tier draws only from events at least that familiar, so a Classic question
        # never contains a card from a lower tier.
        pool = [e for e in events if e["rank"] <= t]
        made = generate_tier(rnd, tier, pool, seen, reasons)
        themed = generate_themed(rnd, tier, pool, seen, reasons)
        print(f"{tier}: {len(pool)} events ({sum(e['person'] for e in pool)} people) -> {len(made)} mixed + "
              f"{len(themed)} themed questions", file=sys.stderr)
        print("  themed by topic:", Counter(q["theme"] for q in themed).most_common(), file=sys.stderr)
        bank += made + themed
    for i, q in enumerate(bank):
        q["qid"] = f"q{i:06d}"
    with gzip.open(ROOT / "data" / "bank.jsonl.gz", "wt", encoding="utf-8") as f:
        for q in bank:
            f.write(json.dumps(q) + "\n")
    print(f"{len(bank)} questions", file=sys.stderr)
    for r, n in reasons.most_common():
        print(f"  skipped {n:8d}  {r}", file=sys.stderr)
    print(f"  surprise: {sum(q['surprise'] for q in bank)}  close (ratio>0.8): "
          f"{sum(q['ratio'] > 0.8 for q in bank)}  with a person card: {sum(q['people'] > 0 for q in bank)}",
          file=sys.stderr)


def same_name(a, b, c) -> bool:
    """Two different things shown under one name (two Super Leagues) read as a contradiction."""
    names = [(e.get("subject") or e.get("title") or e["name"]).casefold() for e in (a, b, c)]
    return len(set(names)) < 3


def make_question(a, b, c, tier, seen, reasons) -> dict | None:
    """The checks every question passes, mixed or themed: three different items, at most one
    person, not seen before, provable under every reading of the dates, and not trivial."""
    if b is None or c is None:
        reasons["nothing near target"] += 1
        return None
    if len({a["qid"], b["qid"], c["qid"]}) < 3:
        reasons["repeated item"] += 1
        return None
    if same_name(a, b, c):
        reasons["two cards with the same name"] += 1
        return None
    if a["person"] + b["person"] + c["person"] > MAX_PEOPLE_PER_QUESTION:
        reasons["more than one person card"] += 1
        return None
    key = (a["id"], *sorted((b["id"], c["id"])))
    if key in seen:
        reasons["duplicate"] += 1
        return None
    seen.add(key)
    ans = decide(a["iv"], b["iv"], c["iv"])
    if ans is None:
        reasons["not provable under date uncertainty"] += 1
        return None
    f = features(a, b, c, ans)
    if f["ratio"] < 0.3 and not f["surprise"]:
        reasons["too easy (ratio < 0.3, unsurprising)"] += 1
        return None
    return {"a": a["id"], "b": b["id"], "c": c["id"], "answer": ans, "tier": tier,
            "people": a["person"] + b["person"] + c["person"], **f}


def era_weight(e: dict) -> float:
    # The game's best questions span eras (Cleopatra vs the pyramids vs the Moon), and
    # famous old events are rarer than modern ones; give them more room.
    return 3.0 if e["year"] < 1500 else 1.5 if e["year"] < 1900 else 1.0


def gaps(rnd, a: dict):
    """Two target years for the answers around anchor a: mostly one either side with similar
    gaps (straddle), otherwise both on one side."""
    age = years_ago(a)
    g1 = math.exp(rnd.uniform(math.log(1.5), math.log(max(3.0, age * 3))))
    if rnd.random() < 0.7:
        r = rnd.uniform(*TARGET_RATIO)
        g2 = g1 * r if rnd.random() < 0.5 else g1 / r
        return a["year"] - g1, a["year"] + g2
    r = rnd.uniform(0.35, 0.9)
    sign = rnd.choice((-1, 1))
    return a["year"] + sign * g1, a["year"] + sign * g1 * r


def generate_themed(rnd, tier, pool, seen, reasons) -> list[dict]:
    by_topic: dict[str, list[dict]] = defaultdict(list)
    for e in pool:
        if e["topic"]:
            by_topic[e["topic"]].append(e)
    years_any = [e["year"] for e in pool]
    uses: Counter = Counter()
    out = []

    def pick(evs, ys, target_year, k=10, slack=0.5):
        if not evs:
            return None
        i = bisect.bisect_left(ys, target_year)
        lo, hi = max(0, i - k // 2), min(len(evs), i + k // 2)
        if lo >= hi:
            return None
        cand = evs[rnd.randrange(lo, hi)]
        if abs(cand["year"] - target_year) > max(3.0, slack * abs(target_year - PRESENT_YEAR)):
            return None
        return cand

    for topic in sorted(by_topic):
        evs = by_topic[topic]  # sorted by year, as the pool is
        ys = [e["year"] for e in evs]
        for a in rnd.sample(evs, len(evs)):
            for _ in range(int(THEMED_ATTEMPTS[tier] * era_weight(a))):
                if uses[a["id"]] >= THEMED_USES[tier] * era_weight(a):
                    break
                t1, t2 = gaps(rnd, a)
                b = pick(evs, ys, t1)
                c = pick(evs, ys, t2) if rnd.random() < THEMED_SAME_BOTH else pick(pool, years_any, t2, k=8, slack=0.4)
                if rnd.random() < 0.5:
                    b, c = c, b
                if b is not None and c is not None and (uses[b["id"]] >= THEMED_USES[tier] * era_weight(b)
                                                        or uses[c["id"]] >= THEMED_USES[tier] * era_weight(c)):
                    reasons["event used enough"] += 1
                    continue
                q = make_question(a, b, c, tier, seen, reasons)
                if q:
                    q["theme"] = topic
                    out.append(q)
                    for e in (a, b, c):
                        uses[e["id"]] += 1
    return out


def generate_tier(rnd, tier, pool, seen, reasons) -> list[dict]:
    pools = {c: [e for e in pool if e["category"] == c] for c in CATEGORY_SHARE}
    pools["any"] = pool
    years = {k: [e["year"] for e in v] for k, v in pools.items()}
    cats, weights = list(CATEGORY_SHARE), list(CATEGORY_SHARE.values())

    def pick(name: str, target_year: float, k: int) -> dict | None:
        evs, ys = pools[name], years[name]
        if not evs:
            return None
        i = bisect.bisect_left(ys, target_year)
        lo, hi = max(0, i - k // 2), min(len(evs), i + k // 2)
        if lo >= hi:
            return None
        cand = evs[rnd.randrange(lo, hi)]
        if abs(cand["year"] - target_year) > max(3.0, 0.4 * abs(target_year - PRESENT_YEAR)):
            return None  # sparse: the nearest card is too far from the year wanted
        return cand

    def near(target_year: float, k: int = 8) -> dict | None:
        name = rnd.choices(cats, weights)[0]
        return pick(name, target_year, k) or pick("any", target_year, k)

    uses: Counter = Counter()
    out = []
    # Anchors in proportion to the category shares, too.
    anchors = []
    for c, share in CATEGORY_SHARE.items():
        evs = pools[c]
        if evs:
            n = max(1, int(share * len(pool)))
            anchors += [rnd.choice(evs) for _ in range(n)] if len(evs) < n else rnd.sample(evs, n)
    anchors = list({id(a): a for a in anchors}.values())
    rnd.shuffle(anchors)

    def era_weight(e: dict) -> float:
        # The game's best questions span eras (Cleopatra vs the pyramids vs the Moon), and
        # famous old events are rarer than modern ones; give them more room.
        return 3.0 if e["year"] < 1500 else 1.5 if e["year"] < 1900 else 1.0

    def cap(e: dict) -> int:
        return int(USES_PER_EVENT[tier] * era_weight(e))

    for a in anchors:
        age = years_ago(a)
        for _ in range(int(ATTEMPTS_PER_ANCHOR[tier] * era_weight(a))):
            if uses[a["id"]] >= cap(a):
                break
            g1 = math.exp(rnd.uniform(math.log(1.5), math.log(max(3.0, age * 3))))
            if rnd.random() < 0.7:  # straddle: one before, one after, gaps similar
                r = rnd.uniform(*TARGET_RATIO)
                g2 = g1 * r if rnd.random() < 0.5 else g1 / r
                b, c = near(a["year"] - g1), near(a["year"] + g2)
            else:                   # same side: both in one direction
                r = rnd.uniform(0.35, 0.9)
                sign = rnd.choice((-1, 1))
                b, c = near(a["year"] + sign * g1), near(a["year"] + sign * g1 * r)
            if b is None or c is None:
                reasons["nothing near target"] += 1
                continue
            if len({a["qid"], b["qid"], c["qid"]}) < 3:
                reasons["repeated item"] += 1
                continue
            if same_name(a, b, c):
                reasons["two cards with the same name"] += 1
                continue
            if a["person"] + b["person"] + c["person"] > MAX_PEOPLE_PER_QUESTION:
                reasons["more than one person card"] += 1
                continue
            if uses[b["id"]] >= cap(b) or uses[c["id"]] >= cap(c):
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
            out.append({"a": a["id"], "b": b["id"], "c": c["id"], "answer": ans, "tier": tier,
                        "people": a["person"] + b["person"] + c["person"], **f})
            for e in (a, b, c):
                uses[e["id"]] += 1
    return out


if __name__ == "__main__":
    main()
