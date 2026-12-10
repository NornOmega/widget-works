"""Export the checked bank as the game's deck: game/data/deck.json.gz.

Only what a player sees or the server needs. Events are listed once and questions refer to
them by index. Run after check_bank: the deck is exactly the checked bank, nothing added.
"""
import gzip
import json
import random
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "game" / "data" / "deck.json.gz"
TIERS = ["classic", "buff"]

# The Daily Challenge: three Classic questions a day, the same for everyone, set in advance so
# the server and the offline page agree. Easy, medium, hard by the bank's own rating; no card
# comes back within 90 days, and the three questions of a day share no card.
DAILY_START = "2026-12-09"   # Daily Challenge #1
DAILY_DAYS = 730
DAILY_BANDS = [(0.08, 0.30), (0.42, 0.62), (0.75, 0.93)]
DAILY_GAP_DAYS = 90
DAILY_SEED = 20261210


def daily_schedule(questions: list, cards: list) -> list:
    rnd = random.Random(DAILY_SEED)
    classic = sorted((i for i, q in enumerate(questions) if q[4] == 0), key=lambda i: questions[i][5])
    bands = [classic[int(lo * len(classic)):int(hi * len(classic))] for lo, hi in DAILY_BANDS]
    last_seen: dict[int, int] = {}
    days = []
    for day in range(DAILY_DAYS):
        today, cats = [], set()
        for k, band in enumerate(bands):
            for attempt in range(4000):
                i = band[rnd.randrange(len(band))]
                q = questions[i]
                trio = q[:3]
                gap = DAILY_GAP_DAYS if attempt < 3000 else 30
                if any(day - last_seen.get(c, -10**6) < gap for c in trio):
                    continue
                if any(c in t for t in (questions[j][:3] for j in today) for c in trio):
                    continue
                cat = cards[q[0]]["category"]
                if cat in cats and attempt < 1500:  # three different kinds of anchor
                    continue
                if k == 0 and q[8]:  # no trick question to open the day
                    continue
                break
            else:
                raise SystemExit(f"daily schedule: no question for day {day + 1} round {k + 1}")
            today.append(i)
            cats.add(cards[q[0]]["category"])
            for c in trio:
                last_seen[c] = day
        days.append(today)
    return days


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
        "daily": {"start": DAILY_START, "days": daily_schedule(questions, cards)},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8") as f:
        json.dump(deck, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(cards)} cards, {len(questions)} questions -> {OUT.relative_to(ROOT)} "
          f"({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
