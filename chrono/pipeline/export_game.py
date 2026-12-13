"""Export the checked bank as the game's deck: game/data/deck.json.gz.

Only what a player sees or the server needs. Events are listed once and questions refer to
them by index. Run after check_bank: the deck is exactly the checked bank, nothing added.
"""
import gzip
import json
import random
import sys
from datetime import date
from pathlib import Path

from pipeline.topics import topic_of

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "game" / "data" / "deck.json.gz"
TIERS = ["classic", "buff"]

# The Daily Challenge, the same for everyone, set in advance so the server and the offline page
# agree. Five questions a day from Daily #2 on, climbing from very easy to insane by the bank's
# own rating (the last one from the Buff tier); Daily #1 had three (easy, medium, hard) and is kept
# as it was. No card comes back within 90 days, and the questions of a day share no card.
# The game's roundsOn() in server/deck-core.js must agree with FIVE_FROM.
DAILY_START = "2026-12-09"   # Daily Challenge #1
DAILY_DAYS = 730
FIVE_FROM_DAY = 1            # 2026-12-10, Daily #2
DAILY_BANDS_3 = [(0, 0.08, 0.30), (0, 0.42, 0.62), (0, 0.75, 0.93)]
DAILY_BANDS_5 = [(0, 0.02, 0.18), (0, 0.25, 0.45), (0, 0.50, 0.70), (0, 0.78, 0.95), (1, 0.60, 0.92)]
DAILY_GAP_DAYS = 90
DAILY_SEED = 20261210


# Days already published stay exactly as they were when the bank is rebuilt: people have played
# them, and the server's results for a day refer to its questions by round. Every day up to
# LOCK_AHEAD days after the build date is copied from the previous deck.
LOCK_AHEAD = 2


def locked_days(cards: list, questions: list) -> list:
    """The previous deck's days up to the lock date, re-expressed in this deck's indexes. A
    question the new bank no longer has is carried over as it was (with its cards)."""
    if not OUT.exists():
        return []
    old = json.load(gzip.open(OUT, "rt", encoding="utf-8"))
    plan = old.get("daily") or {}
    if plan.get("start") != DAILY_START:
        return []
    upto = (date.today() - date.fromisoformat(DAILY_START)).days + LOCK_AHEAD
    card_at = {c["source"]: i for i, c in enumerate(cards)}
    q_at = {}
    for i, q in enumerate(questions):
        q_at.setdefault((cards[q[0]]["source"], cards[q[1]]["source"], cards[q[2]]["source"]), i)

    def card(i_old: int) -> int:
        c = old["cards"][i_old]
        if c["source"] not in card_at:
            card_at[c["source"]] = len(cards)
            cards.append(c)
        return card_at[c["source"]]

    days = []
    for ids in plan["days"][:upto + 1]:
        day = []
        for i_old in ids:
            q = old["questions"][i_old]
            key = tuple(old["cards"][q[k]]["source"] for k in range(3))
            if key not in q_at:
                row = q[:]
                row[0], row[1], row[2] = card(q[0]), card(q[1]), card(q[2])
                q_at[key] = len(questions)
                questions.append(row)
            day.append(q_at[key])
        days.append(day)
    return days


def daily_schedule(questions: list, cards: list, fixed: list | None = None) -> list:
    rnd = random.Random(DAILY_SEED)
    by_tier = [sorted((i for i, q in enumerate(questions) if q[4] == t), key=lambda i: questions[i][5]) for t in range(len(TIERS))]
    cut = lambda bands: [by_tier[t][int(lo * len(by_tier[t])):int(hi * len(by_tier[t]))] for t, lo, hi in bands]
    bands_3, bands_5 = cut(DAILY_BANDS_3), cut(DAILY_BANDS_5)
    last_seen: dict[int, int] = {}
    days = list(fixed or [])
    for day, ids in enumerate(days):
        for i in ids:
            for c in questions[i][:3]:
                last_seen[c] = day
    for day in range(len(days), DAILY_DAYS):
        bands = bands_5 if day >= FIVE_FROM_DAY else bands_3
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
                if cat in cats and attempt < 1500:  # different kinds of anchor
                    continue
                if k < len(bands) // 2 and q[8]:  # no trick question in the opening rounds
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
                    "topic": topic_of(ev),
                    "wiki": ev["enwiki"],
                    "source": ev["source"],
                })
    questions = [[index[q["a"]], index[q["b"]], index[q["c"]], q["answer"], TIERS.index(q["tier"]),
                  q["prior_rating"], q["gap_b_years"], q["gap_c_years"], int(q["surprise"])] for q in bank]
    fixed = locked_days(cards, questions)
    print(f"daily: {len(fixed)} published days kept as they were", file=sys.stderr)
    deck = {
        "version": 1,
        "built": date.today().isoformat(),
        "fields": ["a", "b", "c", "answer", "tier", "rating", "gap_b_years", "gap_c_years", "surprise"],
        "tiers": TIERS,
        "cards": cards,
        "questions": questions,
        "daily": {"start": DAILY_START, "days": daily_schedule(questions, cards, fixed)},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8") as f:
        json.dump(deck, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(cards)} cards, {len(questions)} questions -> {OUT.relative_to(ROOT)} "
          f"({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
