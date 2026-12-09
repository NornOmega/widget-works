"""Write the editorial review queue: every Classic and Buff card, most-read first.

A person reads each card and marks it. Cards marked `remove` go into
data/editorial/blocklist.tsv on the next build; nothing else needs to be touched.
Output: reports/review_queue.tsv (opens in any spreadsheet).
"""
from __future__ import annotations

import csv
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    events = [json.loads(line) for line in gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8")]
    rows = [e for e in events if e["tier"] in ("classic", "buff") and not e["needs_review"]]
    rows.sort(key=lambda e: (e["tier"] != "classic", -e["familiarity"]))
    out = ROOT / "reports" / "review_queue.tsv"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["decision (keep/remove/reword)", "note", "tier", "card", "shown as", "readers/day",
                    "kind", "wikidata"])
        for e in rows:
            w.writerow(["", "", e["tier"], f"{e['kicker']} {e['name']}".strip(), e["date_label"],
                        e["readers_per_day"], e["domain"], e["source"]])
    print(f"{len(rows)} cards in {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
