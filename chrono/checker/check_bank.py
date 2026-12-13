"""Independent checker for the question bank.

Re-derives every event's day interval straight from the raw Wikidata JSON
(data/raw/entities.jsonl.gz), following docs/POLICY.md, and re-proves every answer.
It deliberately shares no code with pipeline/: dates are counted as rata die
(Reingold & Dershowitz, "Calendrical Calculations", fixed-date functions) instead of
Julian Day Numbers, and the policy is re-implemented from the document.

Exit status 1 if anything disagrees. Writes reports/check_report.md.
"""
from __future__ import annotations

import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JULIAN_MODEL = "http://www.wikidata.org/entity/Q1985786"
YEAR_DAYS = 365.2425
NOW = 2026
HEDGE_ITEMS = {"Q5727902", "Q18122778", "Q56644435", "Q30230067", "Q18912752"}
# docs/FAMILIARITY.md, re-stated here rather than imported.
BAR = {"Birth of": 6.0, "Death of": 3.0, "Founding of": 3.0, "Dissolution of": 3.0, "Discovery of": 2.0,
       "Creation of": 1.5, "Publication of": 1.5, "Release of": 1.5, "Premiere of": 1.5}
PLACE_BAR = {"Founding of": 10.0, "Dissolution of": 10.0}
TIER_FLOOR = {"classic": 1500, "buff": 800}
# A predicate is a short past-tense verb phrase ("was built", "died", "first appeared").
PREDICATE = re.compile(r"(was|were) [a-z]+( [a-z]+)?|[a-z]+ed( [a-z]+)*|died|began|sank|came to an end|broke up|"
                       r"opened|formed|first appeared|(was|were) first (held|shown|synthesized|released|published)")
# editorial: no card shows these (Mandate and Roman Palestine are shown as Israel, the West Bank as Judea and Samaria)
# ("Palestinian" may attribute a terror attack: the Munich massacre)
NOT_SHOWN = ("palestin", "palaestin", "west bank")
ATTRIBUTION = re.compile(r"\bpalestinian\b(?=.*\b(?:terror\w*|attack|massacre|hijack\w*|bombing|gunmen|militants?)\b)")
EXCLUDED_TOPIC = ("gaza", "hind rajab")  # editorial: no card may mention it, in title, label or description
MONTHS = {m: i + 1 for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July",
                                           "August", "September", "October", "November", "December"])}


# ------------------------------------------------------------------ rata die calendars

def gregorian_leap(y: int) -> bool:
    return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)


def fixed_gregorian(y: int, m: int, d: int) -> int:
    """R&D fixed-from-gregorian, astronomical year y. Day 1 = 1 Jan 1 CE (Gregorian)."""
    corr = 0 if m <= 2 else (-1 if gregorian_leap(y) else -2)
    return 365 * (y - 1) + (y - 1) // 4 - (y - 1) // 100 + (y - 1) // 400 + (367 * m - 362) // 12 + corr + d


def fixed_julian(y: int, m: int, d: int) -> int:
    """Julian calendar, astronomical year y (leap when y % 4 == 0). 1 Jan 1 CE Julian = fixed -1."""
    corr = 0 if m <= 2 else (-1 if y % 4 == 0 else -2)
    return -2 + 365 * (y - 1) + (y - 1) // 4 + (367 * m - 362) // 12 + corr + d


def to_fixed(y: int, m: int, d: int, julian: bool) -> int:
    return fixed_julian(y, m, d) if julian else fixed_gregorian(y, m, d)


def yd(years: float) -> int:
    return int(round(years * YEAR_DAYS))


# ------------------------------------------------------------------ policy, from POLICY.md

def parse(v: dict) -> tuple[int, int, int, int, bool, int, int]:
    s = v["time"]
    neg = s.startswith("-")
    date = s[1:].split("T")[0]
    parts = date.split("-")
    y, m, d = int(parts[-3]), int(parts[-2]), int(parts[-1])
    prec = min(v["precision"], 11)
    if prec == 11 and m == 1 and d == 1:
        prec = 9  # POLICY.md section 2: 1 January at day precision means the year
    if neg:
        y = -y
    if y < 0:
        y += 1                       # historical -> astronomical
    elif y == 0 and prec >= 9:
        raise ValueError("year 0 in historical numbering")
    return y, m, d, prec, v["calendarmodel"] == JULIAN_MODEL, v.get("before", 0), v.get("after", 0)


def value_interval(v: dict) -> tuple[int, int]:
    y, m, d, p, jul, before, after = parse(v)
    if p == 11:
        lo = to_fixed(y, m, d, jul); hi = lo + 1
    elif p == 10:
        lo = to_fixed(y, m, 1, jul)
        hi = to_fixed(y + (m == 12), 1 if m == 12 else m + 1, 1, jul)
    elif p == 9:
        lo, hi = to_fixed(y, 1, 1, jul), to_fixed(y + 1, 1, 1, jul)
    else:
        unit_years = 10 ** (9 - p)
        lo, hi = fixed_gregorian(y - unit_years, 1, 1), fixed_gregorian(y + unit_years, 1, 1)
        return lo - before * yd(unit_years), hi + after * yd(unit_years)
    unit = hi - lo
    return lo - before * unit, hi + after * unit


def statement_interval(st: dict) -> tuple[int, int] | None:
    snak = st["mainsnak"]
    if st.get("rank") == "deprecated" or snak.get("snaktype") != "value":
        return None
    v = snak["datavalue"]["value"]
    try:
        lo, hi = value_interval(v)
    except ValueError:
        return None  # year 0 at year precision or finer is not a real date
    q = st.get("qualifiers", {})
    for e in q.get("P1319", [])[:1]:
        if e.get("snaktype") == "value":
            lo = min(lo, value_interval(e["datavalue"]["value"])[0])
    for e in q.get("P1326", [])[:1]:
        if e.get("snaktype") == "value":
            hi = max(hi, value_interval(e["datavalue"]["value"])[1])
    hedged = any(e.get("snaktype") == "value" and e["datavalue"]["value"]["id"] in HEDGE_ITEMS
                 for e in q.get("P1480", []))
    year = parse(v)[0]
    age = max(NOW - year, 0)
    pad = max(1.0, 0.02 * age) if hedged else 0.0
    if year < -999:
        pad = max(pad, 0.01 * age)
    return lo - yd(pad), hi + yd(pad)


FIRST_ONLY = {"P577", "P1191", "P619", "P1619"}  # POLICY.md 4: first release only


def event_interval(entity: dict, props: list[str]) -> tuple[int, int]:
    ivs = []
    for p in props:
        mine = [iv for iv in (statement_interval(st) for st in entity["claims"].get(p, [])) if iv]
        if p in FIRST_ONLY and mine:
            first = min(iv[0] for iv in mine)
            mine = [iv for iv in mine if iv[0] <= first + 366]
        ivs += mine
    if not ivs:
        raise ValueError("no usable statements")
    return min(i[0] for i in ivs), max(i[1] for i in ivs)


def distance_range(x, y):
    a0, a1, b0, b1 = x[0], x[1] - 1, y[0], y[1] - 1
    if a1 < b0:
        least = b0 - a1
    elif b1 < a0:
        least = a0 - b1
    else:
        least = 0
    return least, max(b1 - a0, a1 - b0, a0 - b1, b0 - a1)


def prove(a, b, c) -> str | None:
    mid = lambda iv: (iv[0] + iv[1] - 1) / 2
    margin = max(366, int(0.01 * max(abs(mid(a) - mid(b)), abs(mid(a) - mid(c)))))
    ab, ac = distance_range(a, b), distance_range(a, c)
    if ab[1] + margin < ac[0]:
        return "B"
    if ac[1] + margin < ab[0]:
        return "C"
    return None


def label_year_range(label: str) -> tuple[int, int] | None:
    """The day range a displayed date claims, for consistency with the interval."""
    if "years ago" in label:
        return None
    s = label.replace("c. ", "").replace(",", "").replace(" (O.S.)", "")
    if "–" in s:
        s = s.split("–")[0]
    bce = s.endswith(" BCE")
    s = s.replace(" BCE", "")
    tokens = s.split()
    year = int(tokens[-1])
    astro = 1 - year if bce else year
    return fixed_gregorian(astro - 1, 1, 1), fixed_gregorian(astro + 2, 1, 1)  # +/- a year: calendar edges


# ------------------------------------------------------------------ run

def main() -> int:
    raw = {}
    with gzip.open(ROOT / "data" / "raw" / "entities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            e = json.loads(line)
            raw[e["id"]] = e
    events = {}
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            events[ev["id"]] = ev
    bank = []
    with gzip.open(ROOT / "data" / "bank.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            bank.append(json.loads(line))

    pv_path = ROOT / "data" / "raw" / "pageviews.json"
    readers = json.loads(pv_path.read_text()) if pv_path.exists() else {}
    problems: list[str] = []
    stats = Counter()
    rederived: dict[str, tuple[int, int]] = {}
    offset = None  # pipeline JDN minus checker rata die: must be one constant for all events

    used = {x for q in bank for x in (q["a"], q["b"], q["c"])}
    for eid in sorted(used):
        ev = events[eid]
        ent = raw[ev["qid"]]
        props = ev["props"]
        if "P580" in props and "P582" in props:
            s = event_interval(ent, ["P580"]); e = event_interval(ent, ["P582"])
            if e[1] - s[0] > 366:
                problems.append(f"{eid}: start/end merged but {e[1] - s[0]} days apart")
        iv = event_interval(ent, props)
        if ev["kicker"] == "Construction of":  # POLICY.md section 4: start-or-completion allowance
            iv = (iv[0] - yd(15), iv[1] + yd(15))
        rederived[eid] = iv
        delta = (ev["lo"] - iv[0], ev["hi"] - iv[1])
        if delta[0] != delta[1]:
            problems.append(f"{eid}: interval length differs: pipeline {ev['hi'] - ev['lo']} days, checker {iv[1] - iv[0]}")
        if offset is None:
            offset = delta[0]
        elif delta[0] != offset:
            problems.append(f"{eid}: interval start differs from pipeline by {delta[0] - offset} days")
        age = max(NOW - (iv[0] + iv[1]) / 2 / YEAR_DAYS, 1)
        width = (iv[1] - iv[0]) / YEAR_DAYS
        if width > max(10, 0.06 * age) + 0.01:
            problems.append(f"{eid}: interval {width:.1f} years wider than policy allows")
        if iv[0] > fixed_gregorian(NOW, 1, 1):
            problems.append(f"{eid}: in the future")
        lab = label_year_range(ev["date_label"])
        if lab and (lab[1] <= iv[0] or lab[0] >= iv[1]):
            problems.append(f"{eid}: displayed date '{ev['date_label']}' lies outside its interval")
        # What players see must not give the date away (POLICY.md: display text).
        mid = (iv[0] + iv[1]) / 2 / YEAR_DAYS
        shown = " | ".join(x for x in (ev.get("title"), ev.get("tag"), ev.get("subtitle")) if x)
        if not ev.get("title") or not ev.get("subject"):
            problems.append(f"{eid}: no display title")
        # Every card reads as "<subject> <predicate>": an empty predicate only for a named event.
        pred = ev.get("predicate")
        if pred is None or (pred == "" and ev["prop"] != "P585") or (pred and not PREDICATE.fullmatch(pred)):
            problems.append(f"{eid}: no plain sentence for '{ev.get('subject')}' ({ev['prop']}: {pred!r})")
        for text, window in ((ev.get("title") or "", 10), (ev.get("subject") or "", 10), (ev.get("tag") or "", 60), (ev.get("subtitle") or "", 60)):
            for tok in re.findall(r"\d+", text):
                if 3 <= len(tok) <= 4 and abs(int(tok) - mid) <= window:
                    problems.append(f"{eid}: displayed text '{shown}' contains {tok}, near its own date")
        if re.search(r"\b(BC|BCE|AD)\b|\b(?i:century|millennium|years ago)\b", shown):
            problems.append(f"{eid}: displayed text '{shown}' names an era")
        stats["events checked"] += 1

    for q in bank:
        a, b, c = rederived[q["a"]], rederived[q["b"]], rederived[q["c"]]
        people = 0
        for k in "abc":
            ev = events[q[k]]
            people += ev["prop"] in ("P569", "P570")
            ent = raw[ev["qid"]]
            text = " ".join(x for x in (ent.get("enwiki"), ent.get("label"), ent.get("description"),
                                        ev["name"]) if x).lower()
            shown = " ".join(str(ev.get(f) or "") for f in ("title", "subject", "tag", "subtitle", "predicate")).lower()
            if any(w in ATTRIBUTION.sub("", shown) for w in NOT_SHOWN):
                problems.append(f"{q['qid']}: card shows a word the game leaves out ({ev['name']}: {shown[:80]})")
            if any(w in text for w in EXCLUDED_TOPIC):
                problems.append(f"{q['qid']}: card mentions an excluded topic ({ev['name']})")
            if q.get("tier") not in TIER_FLOOR:
                problems.append(f"{q['qid']}: tier {q.get('tier')!r} is not a game tier")
            if ev["prop"] == "P569" and (rederived[q[k]][0] + rederived[q[k]][1]) / 2 >= fixed_gregorian(1900, 1, 1):
                problems.append(f"{q['qid']}: birth after 1900 ({ev['name']})")
            title = raw[ev["qid"]].get("enwiki") or ""
            mult = PLACE_BAR[ev["kicker"]] if (ev["domain"] in ("polity", "settlement") and ev["kicker"] in PLACE_BAR) \
                else BAR.get(ev["kicker"], 1.0)
            fam = readers.get(title, 0) / mult
            if "tier" in q and fam < TIER_FLOOR.get(q["tier"], 0):
                problems.append(f"{q['qid']}: {ev['kicker']} {title} has {fam:.0f} adjusted readers/day, "
                                f"below the {q['tier']} floor")
        if people > 1:
            problems.append(f"{q['qid']}: {people} person cards (limit 1)")
        if len({events[q[k]]["qid"] for k in "abc"}) < 3:
            problems.append(f"{q['qid']}: repeats a Wikidata item")
        shown = [(events[q[k]].get("subject") or events[q[k]].get("title") or events[q[k]]["name"]).casefold() for k in "abc"]
        if len(set(shown)) < 3:
            problems.append(f"{q['qid']}: two cards show the same name ({shown})")
        verdict = prove(a, b, c)
        if verdict is None:
            problems.append(f"{q['qid']}: answer not provable under date uncertainty")
        elif verdict != q["answer"]:
            problems.append(f"{q['qid']}: answer key says {q['answer']}, checker proves {verdict}")
        stats["questions checked"] += 1

    ok = not problems
    report = ROOT / "reports" / "check_report.md"
    report.parent.mkdir(exist_ok=True)
    lines = ["# Independent check of the question bank", "",
             f"Result: **{'PASS' if ok else 'FAIL'}**", "",
             f"* Questions checked: {stats['questions checked']:,}",
             f"* Events re-derived from raw Wikidata JSON: {stats['events checked']:,}",
             f"* Calendar offset between implementations (JDN - rata die): {offset} days "
             f"(expected 1721425, one constant for every event)",
             f"* Questions by tier: {dict(Counter(q.get('tier') for q in bank))}",
             f"* Problems: {len(problems)}", ""]
    lines += [f"- {p}" for p in problems[:500]]
    report.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:9]))
    if offset is not None and offset != 1721425:
        print("calendar offset is not the JDN/rata die constant", file=sys.stderr)
        ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
