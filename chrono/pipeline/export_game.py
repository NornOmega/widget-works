"""Export the checked bank as the game's deck: game/data/deck.json.gz.

Only what a player sees or the server needs. Events are listed once and questions refer to
them by index. Run after check_bank: the deck is exactly the checked bank, nothing added.
"""
import gzip
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "game" / "data" / "deck.json.gz"
TIERS = ["classic", "buff"]


def main() -> None:
    events = {}
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            events[ev["id"]] = ev
    bank = [json.loads(l) for l in gzip.open(ROOT / "data" / "bank.jsonl.gz", "rt", encoding="utf-8")]

    index, cards = {}, []
    for q in bank:
        for k in "abc":
            eid = q[k]
            if eid not in index:
                ev = events[eid]
                index[eid] = len(cards)
                cards.append({
                    "the": bool(ev["the"]),
                    "subject": ev["subject"],
                    "predicate": ev["predicate"],
                    "tag": ev["tag"],
                    "subtitle": ev["subtitle"],
                    "date": ev["date_label"],
                    "year": ev["year"],
                    "category": ev["category"],
                    "wiki": ev["enwiki"],
                    "source": ev["source"],
                })
    questions = [[index[q["a"]], index[q["b"]], index[q["c"]], q["answer"], TIERS.index(q["tier"]),
                  q["prior_rating"], q["gap_b_years"], q["gap_c_years"], int(q["surprise"])] for q in bank]
    deck = {
        "version": 1,
        "built": date.today().isoformat(),
        "fields": ["a", "b", "c", "answer", "tier", "rating", "gap_b_years", "gap_c_years", "surprise"],
        "tiers": TIERS,
        "cards": cards,
        "questions": questions,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8") as f:
        json.dump(deck, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(cards)} cards, {len(questions)} questions -> {OUT.relative_to(ROOT)} "
          f"({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
