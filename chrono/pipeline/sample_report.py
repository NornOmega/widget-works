"""Write reports/samples.md: a stratified random sample of questions for human review,
each with the margin, every date's conservative interval, and a citation per date."""
from __future__ import annotations

import gzip
import json
import math
import random
import sys
from pathlib import Path

from .chronology import astronomical_to_label, gap_bounds, jdn_to_year_float

ROOT = Path(__file__).resolve().parent.parent
LETTER = {"B": "b", "C": "c"}


def year_text(day: float) -> str:
    y = jdn_to_year_float(day)
    if 2026 - y > 20000:
        return f"{(2026 - y) / 1e6:,.2f} Mya" if 2026 - y > 1e6 else f"{2026 - y:,.0f} ya"
    return astronomical_to_label(math.floor(y))


def interval_text(ev: dict) -> str:
    a, b = year_text(ev["lo"]), year_text(ev["hi"] - 1)
    return a if a == b else f"{a} – {b}"


def card(ev: dict) -> str:
    return f"{ev['kicker']} {ev['name']}".strip()


def main(n: int = 30, seed: int = 11) -> None:
    events = {}
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            events[ev["id"]] = ev
    bank = [json.loads(line) for line in gzip.open(ROOT / "data" / "bank.jsonl.gz", "rt", encoding="utf-8")]
    rnd = random.Random(seed)
    classic = [q for q in bank if q["tier"] == "classic"]
    strata = {
        "Classic: counter-intuitive": [q for q in classic if q["surprise"]],
        "Classic: close call (gap ratio ≥ 0.8)": [q for q in classic if q["ratio"] >= 0.8 and not q["surprise"]],
        "Classic: mixed": [q for q in classic if q["ratio"] < 0.8 and not q["surprise"]],
        "Buff tier (for comparison)": [q for q in bank if q["tier"] == "buff"],
        "Scholar tier (for comparison)": [q for q in bank if q["tier"] == "scholar"],
    }
    quota = {"Classic: counter-intuitive": 8, "Classic: close call (gap ratio ≥ 0.8)": 8, "Classic: mixed": 8,
             "Buff tier (for comparison)": 4, "Scholar tier (for comparison)": 2}
    used_events: set = set()
    out = ["# Sample questions for review", "",
           f"{n} questions drawn at random from a bank of {len(bank):,} (seed {seed}): mostly the Classic tier "
           f"({len(classic):,} questions), plus a few from the harder tiers for comparison. "
           "No event appears twice in this sample.", "",
           "Each date range is the **conservative** interval the answer must hold across: stated precision, "
           "earliest/latest qualifiers, conflicting sources and hedges (POLICY.md). "
           "*Margin* is how much shorter the right answer's gap is than the wrong one's, "
           "under the least favourable reading of all three dates.", ""]
    k = 0
    for title, qs in strata.items():
        per = quota[title]
        out += [f"## {title}", ""]
        rnd.shuffle(qs)
        taken = 0
        for q in qs:
            ids = (q["a"], q["b"], q["c"])
            if used_events & set(ids):
                continue
            used_events |= set(ids)
            a, b, c = (events[i] for i in ids)
            k += 1
            taken += 1
            right, wrong = (b, c) if q["answer"] == "B" else (c, b)
            win_hi = gap_bounds((a["lo"], a["hi"]), (right["lo"], right["hi"]))[1]
            lose_lo = gap_bounds((a["lo"], a["hi"]), (wrong["lo"], wrong["hi"]))[0]
            margin = (lose_lo - win_hi) / 365.2425
            tags = [f"ratio {q['ratio']:.2f}"]
            if q["surprise"]:
                tags.append("counter-intuitive")
            tags.append("straddle" if q["straddle"] else "same side")
            tags.append(f"tier {q['tier']}")
            out += [
                f"### {k}. Was **{card(a)}** closer in time to **{card(b)}** or to **{card(c)}**?",
                "",
                f"**Answer: {card(right)}.** Gaps between midpoints: {q['gap_b_years']:,} years to "
                f"{card(b)}, {q['gap_c_years']:,} years to {card(c)}. Guaranteed margin: "
                f"**{margin:,.1f} years**. ({', '.join(tags)})",
                "",
                "| | Event | Shown as | Conservative interval | Readers/day | Source |",
                "|---|---|---|---|---|---|",
            ]
            for role, ev in (("A", a), ("B", b), ("C", c)):
                hedge = f" ({', '.join(ev['hedges'])})" if ev["hedges"] else ""
                conflict = " · sources conflict" if ev["conflicting"] else ""
                out.append(f"| {role} | {card(ev)} | {ev['date_label']}{hedge} | {interval_text(ev)}{conflict} | "
                           f"{ev['readers_per_day']:,} | [{ev['qid']}]({ev['source']}) |")
            out.append("")
            if taken == per:
                break
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "samples.md").write_text("\n".join(out) + "\n")
    print(f"wrote {k} samples", file=sys.stderr)


if __name__ == "__main__":
    main()
