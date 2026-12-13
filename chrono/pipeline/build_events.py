"""Step 3: turn raw Wikidata statements into dated game events.

An event is one datable moment with one unambiguous definition: "Death of Cleopatra",
not "Cleopatra". Each carries a conservative day interval (POLICY.md), the statements
it came from, a familiarity score, and wording for the card and the reveal.

Output: data/events.jsonl.gz plus a rejection log so every exclusion is explainable.
"""
from __future__ import annotations

import gzip
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

from .chronology import (
    JULIAN, HEDGES, PRESENT_YEAR, DatedEvent, DateStatement, WikidataTime, astronomical_to_label,
    jdn, jdn_to_year_float, midpoint, years_to_days,
)
from .domains import domain_of, resolve
from .context import context_line, with_credits
from .wording import agree, fits, kind_of, predicate, subject

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]

# (property, domain) -> card kicker. Missing pairs are not turned into events.
# "?" suffix marks wording that a human must confirm before the event goes live.
KICKERS: dict[str, dict[str, str]] = {
    "P569": {"human": "Birth of"},
    "P570": {"human": "Death of"},
    "P585": {"occurrence": "", "spaceflight": "", "violence": "", "disaster": "", "other": "?"},
    # States and organisations use founding/dissolution only: their start/end statements
    # rarely describe one moment ("Start of Taiwan").
    "P580": {"occurrence": "Start of", "violence": "Start of", "disaster": "Start of", "organization": "Start of",
             "other": "Start of?"},
    "P582": {"occurrence": "End of", "violence": "End of", "disaster": "End of", "organization": "End of",
             "other": "End of?"},
    "P571": {"structure": "Construction of", "settlement": "Founding of", "polity": "Founding of",
             "organization": "Founding of", "work": "Creation of", "invention": "Invention of",
             "occurrence": "Start of", "software": "Release of", "other": "Origin of?"},
    "P576": {"structure": "Destruction of", "polity": "Dissolution of", "organization": "Dissolution of"},
    "P577": {"screen_or_record": "Release of", "software": "Release of", "work": "Publication of",
             "other": "Publication of?"},
    # Wikidata's "time of discovery or invention" is used on gadgets, drugs, software and
    # works alike; elements, compounds and astronomical objects are discovered, the rest invented.
    "P575": {"discovery": "Discovery of", "invention": "Invention of", "software": "Invention of",
             "work": "Invention of", "structure": "Invention of", "occurrence": "Invention of",
             "screen_or_record": "Invention of", "organization": "Invention of", "other": "Invention of"},
    "P1619": {"structure": "Opening of", "other": "Opening of?"},
    "P1191": {"work": "Premiere of", "other": "Premiere of?"},
    "P619": {d: "Launch of" for d in ("spaceflight", "work", "structure", "invention", "software",
                                      "occurrence", "organization", "other")},
}

CONSTRUCTION_ALLOWANCE_YEARS = 15  # inception of a structure may mean start or completion
NOT_AN_EVENT = re.compile(r"^(History|Timeline|List|Outline|Index) of ")
SHORT_EVENT_DAYS = 366

# Familiarity (docs/FAMILIARITY.md). Readership measures whether people know the *thing*;
# a card also needs them to have some sense of *when*. Knowing Brad Pitt is not knowing
# his birth year, and knowing Karachi is not knowing when it was founded. So each kind of
# card needs this many times the readership of a plain event to count as equally familiar.
FAMILIARITY_BAR = {
    "Birth of": 6.0, "Death of": 3.0,
    "Founding of": 3.0, "Dissolution of": 3.0,
    "Discovery of": 2.0, "Creation of": 1.5, "Publication of": 1.5, "Release of": 1.5,
    "Premiere of": 1.5,
}
# Everyone knows Myanmar; almost no one knows when it was "founded", and the word is
# ambiguous (independence? statehood?). States and places need far more readership.
PLACE_BAR = {"Founding of": 10.0, "Dissolution of": 10.0}
PLACE_DOMAINS = ("polity", "settlement")


def bar(kicker: str, domain: str) -> float:
    if domain in PLACE_DOMAINS and kicker in PLACE_BAR:
        return PLACE_BAR[kicker]
    return FAMILIARITY_BAR.get(kicker, 1.0)


# Recent releases are read far more than their lasting fame warrants (people look up a film they
# just streamed), so a work or product from the last few years needs more readers to count.
RELEASE_KICKERS = {"Release of", "Premiere of", "Publication of", "Launch of", "Creation of", "Opening of",
                   "Founding of"}
NOW_YEAR = 2026


def recency(kicker: str, year: float) -> float:
    if kicker not in RELEASE_KICKERS:
        return 1.0
    age = NOW_YEAR - year
    return 4.0 if age < 2 else 3.0 if age < 3 else 2.0 if age < 4 else 1.5 if age < 6 else 1.0


YEARISH = re.compile(r"\b(\d{3,4})s?\b")
ERA_WORDS = re.compile(r"\b(?:BCE?|AD|CE)\b|\b(?i:century|centuries|millenni\w*|decades?|era|years? ago)\b")


def _leaks(text: str, year: float, window: int = 60) -> bool:
    """Does the text give away when the event happened? A number near it, or an era word.

    Titles get a narrow window: "2001: A Space Odyssey" (1968) or "Blade Runner 2049" (2017)
    are famous names, not giveaways. Tags and subtitles get a wide one.
    """
    if ERA_WORDS.search(text):
        return True
    return any(abs(int(m) - year) <= window for m in YEARISH.findall(text))


def display(name: str, description: str | None, year: float, sentence: str | None = None) -> dict | None:
    """What the card shows a player: title, a short tag from the disambiguator, and a subtitle.

    Wikipedia titles disambiguate with years ("Titanic (1997 film)") and Wikidata descriptions
    often start with one ("1997 film by James Cameron"); either would give the answer away.
    Returns None when the title itself carries the date ("1994 FIFA World Cup").
    """
    title, tag = name, None
    m = re.fullmatch(r"(.+?) \(([^()]+)\)", name)
    if m:
        title, tag = m.group(1), m.group(2)
        tag = re.sub(r"^\d{3,4}s? ", "", tag)
        tag = re.sub(r"\b\d{3,4}s?\b", "", tag).strip(" ,–-") or None
        if tag and _leaks(tag, year):
            tag = None
    if _leaks(title, year, window=10):
        return None
    # Who or what it is, and where; dates cut out (pipeline/context.py).
    sub = context_line(description, lambda text: _leaks(text, year), sentence)
    return {"title": title, "tag": tag, "subtitle": sub}


def category(kicker: str, domain: str, prop: str) -> str:
    """What kind of card this is, for balancing the mix of questions."""
    if prop in ("P569", "P570"):
        return "people"
    if domain in ("structure",) or kicker in ("Construction of", "Opening of"):
        return "buildings"
    if domain == "disaster":
        return "disasters"
    if domain in ("screen_or_record", "software"):
        return "screen"
    if domain == "work":
        return "books_art"
    if domain in ("invention", "discovery", "spaceflight") or kicker in ("Invention of", "Discovery of", "Launch of", "Proposal of",
                                                                       "Synthesis of", "Identification of",
                                                                       "Rediscovery of"):
        return "science"
    if domain in ("polity", "settlement", "organization"):
        return "states_orgs"
    return "world_events"


TIERS = [("classic", 1500), ("buff", 800)]  # anything less familiar is not in the game
# English Wikipedia's large South Asian readership reads its films, TV and film stars far more than
# the game's players know them (My Name Is Khan, Jawan): they need this many times the readers.
REGIONAL_BAR = 2.5
# The same for anything described as South Asian (parties, companies, stars), unless it is on the
# core Vital Articles lists (levels 1-4: Gandhi, the Taj Mahal, the Salt March).
REGIONAL_TEXT = re.compile(r"\b(?:India|Indian|Pakistan|Pakistani|Bangladesh|Bangladeshi)\b")
# Editorial: no card shows "Palestine", "Palestinian" or "West Bank". Where it names the British
# Mandate or the Roman province it says Israel instead, and the West Bank is Judea and Samaria.
# "Palestinian" stays where it attributes a terror attack (the Munich massacre).
# Any other mention costs a subtitle its place (or is replaced by SUBTITLE_OVERRIDES); a card whose
# own name needs it is left out.
NAME_SWAPS = [
    (re.compile(r"\bMandatory Palestine\b"), "Mandatory Israel"),
    (re.compile(r"\b(British Mandate|Mandate) (for|of) Palestine\b"), r"\1 \2 Israel"),
    (re.compile(r"\bSyria Palaestina\b"), "Israel"),
    (re.compile(r"\b(Roman|Byzantine|British|Ottoman) Palestine\b"), r"\1 Israel"),
    (re.compile(r"\bPalestine (Mandate|under the Mandate)\b"), r"Israel \1"),
    (re.compile(r"\b(?:the )?West Bank\b"), "Judea and Samaria"),
]
NOT_SHOWN = re.compile(r"palestin|palaestin|west bank", re.I)
ATTRIBUTION = re.compile(r"\bPalestinian\b(?=.*\b(?:terror\w*|attack|massacre|hijack\w*|bombing|gunmen|militants?)\b)",
                         re.I)
SUBTITLE_OVERRIDES = {  # Wikipedia's own short description, made a sentence
    "Munich massacre": "Palestinian terror attack at the Summer Olympics in Munich, West Germany",
}


def shows_excluded(text: str) -> bool:
    return bool(NOT_SHOWN.search(ATTRIBUTION.sub("", text)))


def scrub_shown(ev: dict) -> bool:
    """Apply the wording rule to what a card shows. False if the card cannot be shown at all."""
    if ev["name"] in SUBTITLE_OVERRIDES:
        ev["subtitle"] = SUBTITLE_OVERRIDES[ev["name"]]
    for field in ("title", "subject", "tag", "subtitle", "predicate"):
        text = ev.get(field)
        if not isinstance(text, str):
            continue
        for pattern, repl in NAME_SWAPS:
            text = pattern.sub(repl, text)
        ev[field] = text
    if ev.get("subtitle") and shows_excluded(ev["subtitle"]):
        ev["subtitle"] = None
    if ev.get("tag") and shows_excluded(ev["tag"]):
        ev["tag"] = None
    return not any(shows_excluded(ev.get(f) or "") for f in ("title", "subject", "predicate"))


# Opening an airport is a date only a frequent flyer could guess, and an airport is known to its
# travellers, not to a party: none are cards.
AIRPORT = re.compile(r"\bairport\b", re.I)
# Slurs in a title keep a card out of a party game whatever its fame.
SLUR_TITLE = re.compile(r"\bnigg|\bfagg?ot|\bretard", re.I)
SENSITIVE_AFTER = 1975  # no recent mass-casualty violence in a party game
SENSITIVE_WORDS = re.compile(r"genocide|massacre|shooting|bombing|attack|persecution|terror|killing|"
                             r"ethnic cleansing|mass murder|hostage|hijack|murder|"
                             r"self-immolation|suicide|assassination|torture|prisoner abuse", re.I)
# Accidents and natural disasters are famous history (Titanic, Chernobyl, Challenger) and
# stay; only the last ten years are excluded as too raw for a party game.
RECENT_DISASTER_AFTER = 2016
DISASTER_WORDS = re.compile(r"Flight \d|crash|explosion|disaster|sinking|collapse|earthquake|"
                            r"tsunami|hurricane|wildfire|fire\b|flood", re.I)
# Editorial decision: nothing in the game mentions Gaza (card title, label or description).
EXCLUDED_TOPICS = re.compile(r"gaza|hind rajab", re.I)  # her killing in Gaza is the subject of a film
RECENT_CONFLICT_AFTER = 2001  # wars begun since then are ongoing or contested
# Not party-game material at any date: true crime about private people (serial killers, murder
# and kidnapping cases), sex offenders, pornography, shock videos, memes. Assassinations of public
# figures stay, and so do films and books whose names mention murder or sex.
TRUE_CRIME = re.compile(r"serial killer|spree killer|mass murderer|\bmurderer\b|sex offender|child molester|"
                        r"pedophil|paedophil|pornograph|adult film|scat|fetish|murder (?:victim|suspect|case)|"
                        r"kidnap(?:ping)? victim|homicides|series of (?:murders|kidnappings|killings)|"
                        r"shock (?:site|video)|internet meme|creepypasta|mass suicide|attempted murder|"
                        r"child murder|sex tape", re.I)
TRUE_CRIME_TITLE = re.compile(r"^(?:Murder|Murders|Killing|Kidnapping|Abduction|Disappearance) of\b|"
                              r"\b(?:murders|killings|kidnappings?|stabbing|abduction)$", re.I)
HISTORY_NOT_TRUE_CRIME = {"Murder of the Romanov family"}
WORK_DESC = re.compile(r"\b(?:film|novel|book|television|tv series|album|song|play|musical|video game|"
                       r"(?:book|film|novel|comic|anime|web|television|tv|drama|crime) series)\b", re.I)


def true_crime(name: str, description: str | None) -> bool:
    if name in HISTORY_NOT_TRUE_CRIME or WORK_DESC.search(description or ""):
        return False
    return bool(TRUE_CRIME.search(description or "") or TRUE_CRIME_TITLE.search(name))


CONFLICT_WORDS = re.compile(r"\bwar\b|invasion|conflict|insurgency|offensive|intifada|occupation", re.I)
BLOCKLIST = ROOT / "data" / "editorial" / "blocklist.tsv"
# P575 is used too loosely to word or trust automatically: only editor-listed items, with their verb.
DISCOVERIES = ROOT / "data" / "editorial" / "discoveries.tsv"


AVIATION = ROOT / "data" / "editorial" / "aviation.tsv"
# An air disaster: a numbered flight, an "air disaster", or a description that calls it a crash.
AVIATION_NAME = re.compile(r"\bFlight \d+\w*\b|\bair (?:disaster|crash)\b|\bairport disaster\b|\bplane crash\b", re.I)
AVIATION_DESC = re.compile(r"\b(?:aviation|air|aircraft|airliner|airship|plane|airplane)\s+(?:accident|crash|disaster|incident|bombing)"
                           r"|\bplane crash|\bairliner\b|\bshoot-?down\b|\bmid-air collision|\bhijacking", re.I)
AVIATION_DOMAINS = {"disaster", "occurrence", "violence"}


def same_subject(bold: str | None, title: str) -> bool:
    """Whether a Wikipedia lead is about the card's subject: "RMS Titanic" is about "Titanic";
    a lead that opens on "Super Luigi Bros." (a section of a page) is not about "Super Mario Bros."."""
    words = lambda text: re.findall(r"[a-z0-9]+", re.sub(r"\s*\([^()]*\)$", "", text or "").lower())
    a, b = set(words(bold)) - {"the"}, set(words(title)) - {"the"}
    return not a or a <= b or b <= a


def is_air_disaster(name: str, description: str | None, domain: str | None) -> bool:
    if domain not in AVIATION_DOMAINS:
        return False
    return bool(AVIATION_NAME.search(name) or AVIATION_DESC.search(description or ""))


def load_aviation() -> dict[str, dict]:
    """data/editorial/aviation.tsv: the air disasters most players know, and how to show them."""
    out = {}
    for line in AVIATION.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            title, shown_as, verb, context = line.split("\t")
            out[title] = {"shown_as": shown_as, "verb": verb, "context": context}
    return out


def load_discoveries() -> dict[str, str]:
    out = {}
    for line in DISCOVERIES.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            qid, wording = line.split("\t")[:2]
            out[qid] = wording
    return out
BIRTHS_BEFORE = 1900  # births are history only for historical figures; no celebrity birthdays  # readers/day after the bar  # start/end closer than this are one event, not two
MAX_WIDTH_FLOOR_YEARS = 10
MAX_WIDTH_FRACTION = 0.06


def parse_time(snak: dict) -> WikidataTime | None:
    if snak.get("snaktype") != "value" or snak.get("datatype") != "time":
        return None
    v = snak["datavalue"]["value"]
    if v.get("precision", 0) > 11:
        v = {**v, "precision": 11}
    # 1 January at day precision is usually a year entered with the wrong precision
    # (POLICY.md section 2). Treating it as the whole year only widens the interval.
    if v["precision"] == 11 and v["time"].endswith("-01-01T00:00:00Z"):
        v = {**v, "precision": 9}
    return WikidataTime(v["time"], v["precision"], v["calendarmodel"], v.get("before", 0), v.get("after", 0))


def parse_statements(stmts: list[dict]) -> list[DateStatement]:
    out = []
    for s in stmts:
        t = parse_time(s["mainsnak"])
        if t is None:
            continue
        try:
            t.astronomical_year()
        except ValueError:
            continue  # "year 0" at year precision does not exist: invalid value (POLICY.md section 2)
        q = s.get("qualifiers", {})
        earliest = next((parse_time(x) for x in q.get("P1319", []) if parse_time(x)), None)
        latest = next((parse_time(x) for x in q.get("P1326", []) if parse_time(x)), None)
        hedges = tuple(sorted({HEDGES[x["datavalue"]["value"]["id"]] for x in q.get("P1480", [])
                               if x.get("snaktype") == "value" and x["datavalue"]["value"]["id"] in HEDGES}))
        out.append(DateStatement(t, s.get("rank", "normal"), earliest, latest, hedges))
    return out


# A "Release of" card means the first release, not re-releases or each country's premiere.
FIRST_ONLY = {"P577", "P1191", "P619", "P1619"}


def first_only(sts: list[DateStatement]) -> list[DateStatement]:
    """Keep statements that start within a year of the earliest (POLICY.md section 4)."""
    use = [s for s in sts if s.rank != "deprecated"]
    if not use:
        return sts
    earliest = min(s.interval()[0] for s in use)
    return [s for s in use if s.interval()[0] <= earliest + 366]


def years_ago_label(years: float) -> str:
    if years >= 1e9:
        return f"{years / 1e9:.1f} billion years ago".replace(".0 ", " ")
    if years >= 1e6:
        return f"{years / 1e6:.0f} million years ago" if years >= 1e7 else f"{years / 1e6:.1f} million years ago"
    return f"{round(years, -3):,.0f} years ago"


def date_label(ev: DatedEvent, iv: tuple[int, int], merged: bool = False) -> str:
    """How the reveal screen states the date. Day/month dates stay in their source
    calendar (historians write 15 March 44 BCE, Julian), with 'c.' wherever the
    interval is wider than the stated value."""
    head = ev.headline()
    t = head.value
    mid_year = jdn_to_year_float(midpoint(iv))
    if PRESENT_YEAR - mid_year > 10000:
        return "c. " + years_ago_label(PRESENT_YEAR - mid_year)
    hist_y, m, d = t.parts()
    year_txt = astronomical_to_label(t.astronomical_year())
    if t.precision < 9:
        year_txt = astronomical_to_label(round(mid_year))
    width_years = (iv[1] - iv[0]) / 365.2425
    circa = t.precision < 9 or width_years > 2.5 or bool(ev.hedges())
    if circa:
        return "c. " + year_txt
    old_style = " (O.S.)" if t.calendar == JULIAN and t.astronomical_year() >= 1582 else ""
    if merged and iv[1] - iv[0] > 1:
        # A merged short event (start/end within a year): give the span, not one end.
        lo_y = jdn_to_year_float(iv[0]); hi_y = jdn_to_year_float(iv[1] - 1)
        if math.floor(lo_y) == math.floor(hi_y) and t.precision >= 10 and m:
            return f"{MONTHS[m - 1]} {year_txt}{old_style}" if hi_y - lo_y < 0.09 else year_txt
        return year_txt if math.floor(lo_y) == math.floor(hi_y) else \
            f"{astronomical_to_label(math.floor(lo_y))}–{astronomical_to_label(math.floor(hi_y))}"
    if t.precision >= 11 and m and d:
        return f"{d} {MONTHS[m - 1]} {year_txt}{old_style}"
    if t.precision == 10 and m:
        return f"{MONTHS[m - 1]} {year_txt}{old_style}"
    return year_txt


# Regression guard: filters must never drop these famous events, and must always drop these
# non-events. A build that breaks either list fails instead of quietly changing the game.
MUST_KEEP = [
    # world events
    "US Airways Flight 1549", "Malaysia Airlines Flight 370",
    "Battle of Hastings", "French Revolution", "Boston Tea Party", "Black Death", "Fall of the Berlin Wall",
    "Battle of Waterloo", "Gunpowder Plot", "Cuban Missile Crisis", "Apollo 11",
    "Assassination of Abraham Lincoln", "Assassination of Archduke Franz Ferdinand",
    # disasters
    "Chernobyl disaster", "Sinking of the Titanic", "Space Shuttle Challenger disaster", "Hindenburg disaster",
    "Great Fire of London",
    # buildings and landmarks
    "Eiffel Tower", "Empire State Building", "Statue of Liberty", "Sydney Opera House", "Golden Gate Bridge",
    # films, books, music, games, art
    "Titanic (1997 film)", "Star Wars (film)", "The Godfather", "Nineteen Eighty-Four",
    "Harry Potter and the Philosopher's Stone", "Pride and Prejudice", "The Great Gatsby",
    "Thriller (album)", "Super Mario Bros.", "Mona Lisa", "Murder on the Orient Express",
]
MUST_DROP = ["Heavy metal music", "Aztecs", "Pope", "American Airlines Flight 11", "Taiwan",
             "Murder of George Floyd", "Gaza war", "Dark web",
             "Abu Ghraib torture and prisoner abuse", "Unit 731",
             "Israeli–Palestinian conflict", "Hamas", "First Intifada", "1 Night in Paris", "The Voice of Hind Rajab", "Collapse of the World Trade Center",
             "Ted Bundy", "Jeffrey Dahmer", "Pornhub", "2 Girls 1 Cup", "Ariel Castro kidnappings",
             "Murder of Sylvia Likens", "Jimmy Savile", "Trollface",
             "Colgan Air Flight 3407", "Japan Air Lines Flight 351", "Turkish Airlines Flight 981"]
MUST_NOT_MATCH = EXCLUDED_TOPICS


def main() -> None:
    seeds = {}
    with gzip.open(RAW / "seeds.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            s = json.loads(line)
            seeds[s["qid"]] = s
    pv_path = RAW / "pageviews.json"
    pageviews: dict[str, int] = json.loads(pv_path.read_text()) if pv_path.exists() else {}
    entities = []
    with gzip.open(RAW / "entities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            entities.append(json.loads(line))

    classes = set()
    for e in entities:
        for s in e["claims"].get("P31", []):
            if s["mainsnak"].get("snaktype") == "value":
                classes.add(s["mainsnak"]["datavalue"]["value"]["id"])
    print(f"resolving {len(classes)} classes", file=sys.stderr)
    cache = resolve(classes)

    blocked = {}
    if BLOCKLIST.exists():
        for line in BLOCKLIST.read_text().splitlines():
            if line.strip() and not line.startswith("#"):
                qid, reason = line.split("\t", 1)
                blocked[qid] = reason
    discoveries = load_discoveries()
    aviation = load_aviation()
    leads_path = RAW / "leads.json"  # pipeline/fetch_leads.py: how Wikipedia names each subject
    leads = json.loads(leads_path.read_text()) if leads_path.exists() else {}
    credits_path = RAW / "credits.json"  # pipeline/fetch_credits.py
    credits = json.loads(credits_path.read_text()) if credits_path.exists() else {}
    events, rejects = [], Counter()
    reject_log = []
    now_jdn = jdn(PRESENT_YEAR, 1, 1)
    for e in entities:
        # The card uses the English Wikipedia title; the Wikidata label is only a fallback
        # (many famous items now carry only a language-neutral "mul" label).
        label = e.get("label") or e.get("enwiki")
        seed = seeds.get(e["id"], {})
        if not label or re.fullmatch(r"Q\d+", label):
            rejects["no English name"] += 1
            continue
        topic_text = " ".join(x for x in (e.get("enwiki"), label, e.get("description")) if x)
        if EXCLUDED_TOPICS.search(topic_text):
            rejects["excluded topic (Gaza)"] += 1
            continue
        if e["id"] in blocked:
            rejects[f"editorial blocklist"] += 1
            continue
        if NOT_AN_EVENT.match(e.get("enwiki") or label):
            rejects["overview article, not an event"] += 1
            continue
        p31 = [s["mainsnak"]["datavalue"]["value"]["id"] for s in e["claims"].get("P31", [])
               if s["mainsnak"].get("snaktype") == "value"]
        domain = domain_of(p31, cache)
        stmts = {p: parse_statements(v) for p, v in e["claims"].items() if p in KICKERS}
        stmts = {p: v for p, v in stmts.items() if any(s.rank != "deprecated" for s in v)}
        for p in FIRST_ONLY & set(stmts):
            stmts[p] = first_only(stmts[p])
        # An "opening" decades after construction is a reopening (Notre-Dame, 2024).
        if "P1619" in stmts and "P571" in stmts:
            if DatedEvent(stmts["P1619"]).interval()[0] > DatedEvent(stmts["P571"]).interval()[1] + years_to_days(20):
                stmts.pop("P1619")
        sources = {p: [p] for p in stmts}

        # Short events with start/end (a battle lasting three days) become one event.
        merged_point = None
        if "P580" in stmts and "P582" in stmts:
            s_iv = DatedEvent(stmts["P580"]).interval()
            e_iv = DatedEvent(stmts["P582"]).interval()
            if e_iv[1] - s_iv[0] <= SHORT_EVENT_DAYS:
                merged_point = stmts.get("P585", []) + stmts.pop("P580") + stmts.pop("P582")
                sources["P585"] = [p for p in ("P585", "P580", "P582") if p in sources]
                stmts.pop("P585", None)
            else:
                stmts.pop("P585", None)  # a long war has no single 'point in time'
        if merged_point:
            stmts["P585"] = merged_point

        for prop, sts in stmts.items():
            if f"{e['id']}:{prop}" in blocked:  # one date of an item, e.g. "Q39671:P576"
                rejects["editorial blocklist"] += 1
                continue
            kicker = KICKERS[prop].get(domain)
            if prop == "P575":
                kicker = discoveries.get(e["id"])
                if kicker is None:
                    rejects["discovery/invention date not on the editor's list"] += 1
                    continue
            if kicker is None:
                rejects[f"no wording for {prop}/{domain}"] += 1
                continue
            needs_review = kicker.endswith("?")
            kicker = kicker.rstrip("?")
            ev = DatedEvent(sts)
            iv = ev.interval()
            if kicker == "Construction of":
                allowance = years_to_days(CONSTRUCTION_ALLOWANCE_YEARS)
                iv = (iv[0] - allowance, iv[1] + allowance)
            mid_year = jdn_to_year_float(midpoint(iv))
            age = max(PRESENT_YEAR - mid_year, 1.0)
            width = (iv[1] - iv[0]) / 365.2425
            reason = None
            if iv[0] > now_jdn:
                reason = "in the future"
            elif true_crime(e.get("enwiki") or label, e.get("description")):
                reason = "true crime, sexual or shock content (content policy)"
            elif mid_year >= SENSITIVE_AFTER and (domain == "violence" or SENSITIVE_WORDS.search(e.get("enwiki") or label)):
                reason = f"mass-casualty violence after {SENSITIVE_AFTER} (content policy)"
            elif mid_year >= RECENT_DISASTER_AFTER and (domain == "disaster" or DISASTER_WORDS.search(e.get("enwiki") or label)):
                reason = f"disaster after {RECENT_DISASTER_AFTER} (content policy)"
            elif mid_year >= RECENT_CONFLICT_AFTER and CONFLICT_WORDS.search(e.get("enwiki") or label):
                reason = f"war or conflict begun after {RECENT_CONFLICT_AFTER} (content policy)"
            elif prop == "P569" and mid_year >= BIRTHS_BEFORE:
                reason = f"birth after {BIRTHS_BEFORE} (celebrity birthday, not history)"
            elif width > max(MAX_WIDTH_FLOOR_YEARS, MAX_WIDTH_FRACTION * age):
                reason = "interval too wide (vague or conflicting sources)"
            air = None
            if not reason and is_air_disaster(e.get("enwiki") or label, e.get("description"), domain):
                air = aviation.get(e.get("enwiki") or label)
                if air is None:
                    reason = "air disaster not on the editor's list (most are known only to enthusiasts)"
            lead = leads.get(e.get("enwiki") or "") or {}
            sentence = lead.get("sentence") if same_subject(lead.get("bold"), e.get("enwiki") or label) else None
            shown = display(e.get("enwiki") or label, e.get("description"), mid_year, sentence)
            if not reason and shown is None:
                reason = "title gives away the date"
            if not reason:
                kind = kind_of(e.get("description"), shown["tag"], domain, shown["title"])
                pred = predicate(prop, kicker, domain, kind)
                if pred is None:
                    reason = "no plain-English wording for this kind of thing"
                else:
                    the, name = subject(shown["title"], leads.get(e.get("enwiki") or ""), kind)
                    pred = agree(name, kind, pred)
                    if not fits(name, pred):
                        reason = "no plain-English wording for this kind of thing"
                    # Stars in billing order from the Wikipedia infobox; Wikidata's cast list otherwise.
                    wd = credits.get(e.get("enwiki") or "") or {}
                    who = {"cast": lead.get("starring") or wd.get("cast", []),
                           "developer": lead.get("developer") or wd.get("developer", [])}
                    shown["subtitle"] = with_credits(shown["subtitle"], kind, who, lambda text: _leaks(text, mid_year))
                    if air:  # the editor's wording: the name people know it by, and what happened
                        pred = air["verb"]
                        if air["shown_as"]:
                            the = air["shown_as"].startswith("the ")
                            name = air["shown_as"].removeprefix("the ")
                            shown["title"] = name
                        shown["subtitle"], shown["tag"] = air["context"], None
                    shown = {**shown, "the": the, "subject": name, "predicate": pred, "kind": kind}
            if reason:
                rejects[reason] += 1
                reject_log.append({"qid": e["id"], "prop": prop, "label": label, "reason": reason,
                                   "width_years": round(width, 1)})
                continue
            events.append({
                "id": f"{e['id']}:{prop}",
                "qid": e["id"],
                "prop": prop,
                "props": sources[prop],
                "kicker": kicker,
                "name": e.get("enwiki") or label,  # English title: familiar and disambiguated
                **shown,
                "description": e.get("description"),
                "domain": domain,
                "lo": iv[0], "hi": iv[1],
                "year": round(mid_year, 2),
                "width_years": round(width, 2),
                "date_label": date_label(ev, iv, merged=len(sources[prop]) > 1),
                "hedges": sorted(ev.hedges()),
                "conflicting": len({s.value.time for s in ev.usable()}) > 1,
                "needs_review": needs_review,
                "readers_per_day": pageviews.get(e.get("enwiki") or "", 0),
                "familiarity": round(pageviews.get(e.get("enwiki") or "", 0) / bar(kicker, domain)
                                     / recency(kicker, mid_year)),
                "tier": next((name for name, floor in TIERS
                              if pageviews.get(e.get("enwiki") or "", 0) / bar(kicker, domain)
                              / recency(kicker, mid_year) >= floor),
                             None),
                "person": prop in ("P569", "P570"),
                "category": category(kicker, domain, prop),
                "level": seed.get("level"),
                "lists": seed.get("lists", []),
                "enwiki": e.get("enwiki"),
                "sitelinks": e.get("sitelink_count", 0),
                "source": f"https://www.wikidata.org/wiki/{e['id']}#{prop}",
                "lastrevid": e.get("lastrevid"),
            })
    regional = set(json.loads((RAW / "regional.json").read_text())) if (RAW / "regional.json").exists() else set()
    for ev in events:
        if ev["qid"] in regional or (REGIONAL_TEXT.search(ev.get("description") or "")
                                     and (ev.get("level") is None or ev["level"] >= 5)):
            ev["familiarity"] = round(ev["familiarity"] / REGIONAL_BAR)
            ev["regional"] = True
        ev["tier"] = next((name for name, floor in TIERS if ev["familiarity"] >= floor), None)
        if AIRPORT.search(f"{ev['name']} {ev.get('description') or ''}"):
            ev["tier"] = None
        if SLUR_TITLE.search(ev.get("title") or ev["name"]):
            ev["tier"] = None
        if not scrub_shown(ev):
            ev["tier"] = None
    names = {ev["name"] for ev in events if not ev["needs_review"]}
    missing = [n for n in MUST_KEEP if n not in names]
    leaked = [n for n in MUST_DROP if n in names]
    leaked += sorted(n for n in names if MUST_NOT_MATCH.search(n))
    if missing or leaked:
        raise SystemExit(f"canary check failed: missing {missing}, should be gone {leaked}")
    events.sort(key=lambda ev: ev["lo"])
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "wt", encoding="utf-8") as f:
        for ev in events:
            f.write(json.dumps(ev, ensure_ascii=False) + "\n")
    with gzip.open(ROOT / "data" / "events_rejected.jsonl.gz", "wt", encoding="utf-8") as f:
        for r in reject_log:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{len(events)} events from {len(entities)} entities", file=sys.stderr)
    for r, n in rejects.most_common(25):
        print(f"  rejected {n:6d}  {r}", file=sys.stderr)
    print("  by kicker:", Counter(ev["kicker"] or "(event)" for ev in events).most_common(), file=sys.stderr)
    print("  by tier:", Counter(ev["tier"] for ev in events if not ev["needs_review"]).most_common(), file=sys.stderr)
    print("  classic by category:", Counter(ev["category"] for ev in events
                                            if ev["tier"] == "classic" and not ev["needs_review"]).most_common(), file=sys.stderr)
    print("  people by tier:", Counter(ev["tier"] for ev in events if ev["person"]).most_common(), file=sys.stderr)


if __name__ == "__main__":
    main()
