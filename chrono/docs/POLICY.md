# Question-bank policy

This is the contract every question in the bank satisfies. Two separate programs implement it:
`pipeline/` builds the bank and `checker/` re-derives every answer from the raw Wikidata JSON
using a different calendar algorithm and shares no code with the pipeline. The build fails if
the two disagree.

## 1. Source of truth

* **Topics** come from Wikipedia's [Vital Articles](https://en.wikipedia.org/wiki/Wikipedia:Vital_articles)
  levels 4 and 5, about 60,000 topics that Wikipedia editors maintain as the most important.
  Nothing outside these lists can appear in a question.
* **Dates** come from the raw Wikidata JSON (`wbgetentities`), stored trimmed but unmodified in
  `data/raw/entities.jsonl.gz`. Each value keeps its precision, calendar model, rank and the
  qualifiers *earliest date* (P1319), *latest date* (P1326) and *sourcing circumstances* (P1480).
* **Familiarity** is English Wikipedia pageviews over the last 60 days.

We never read dates from the SPARQL endpoint for building. Its RDF output uses astronomical year
numbering and converts Julian dates to Gregorian, so mixing the two formats causes off-by-one
year errors on every BCE date. The SPARQL output is used only as an independent cross-check (§6).

## 2. From a Wikidata value to a day interval

All arithmetic is done on whole days (Julian Day Numbers or equivalent ordinals) in half-open
intervals `[lo, hi)`.

| Precision | Meaning | Interval |
|---|---|---|
| 11 | day | that day |
| 10 | month | that calendar month |
| 9 | year | that calendar year |
| 8 | decade | value ± 10 years |
| 7 | century | value ± 100 years |
| 6 … 0 | millennium … billion years | value ± one unit |

* Years in the JSON are historical (there is no year 0; `-0030` is 30 BCE). Convert with
  `astronomical = year + 1` for negative years. A value of year 0 at year precision or finer
  is invalid (it could mean 1 BCE or 1 CE) and is ignored.
* Day and month values are interpreted in the value's own calendar model (Julian `Q1985786`
  or Gregorian `Q1985727`). Unknown models are treated as Gregorian.
* A day-precision value on **1 January** is treated as year precision. On Wikidata it is far
  more often a year entered with the wrong precision than a real New Year's Day event, and
  the wider reading is always safe.
* `before`/`after` widen the interval by that many units of the precision.
* *Earliest date* and *latest date* qualifiers widen the interval to include their own intervals.

Displayed day and month dates stay in their source calendar, as historians write them;
Julian dates after 1582 are marked *(O.S.)*.

## 3. Hedges and deep time

* If P1480 is *circa*, *presumably*, *probably*, *possibly* or *disputed*, pad both sides by
  `max(1 year, 2% of the age)`, where age = 2026 − year.
* Any value older than 1000 BCE is padded by at least 1% of its age, hedged or not, because
  absolute chronologies that old differ between scholarly schools.
* One year = 365.2425 days (rounded to whole days) for all padding.

## 4. Events

* An event is one property of one item: *Death of* Cleopatra, *Construction of* the Great
  Pyramid. The wording comes from the property and the item's class; wording marked for review
  does not go live until a person approves it.
* The event's interval is the hull of all its **non-deprecated** statements. Conflicting
  sources widen the interval; they are never resolved by picking one.
* If an item's start (P580) and end (P582) are less than 366 days apart, they and any point in
  time (P585) form one event. If they are further apart, start and end become two events and
  the point in time is dropped.
* Publication, release, premiere, launch and opening dates mean the **first** one: only
  statements starting within a year of the earliest count. Re-releases and each country's
  premiere are ignored.
* *Construction of* events (inception of a structure) are widened by 15 years on each side,
  because Wikidata's inception for a building is sometimes the start of construction and
  sometimes its completion or opening.
* Overview articles ("History of…", "Timeline of…", "List of…") are not events.
* An event is rejected if its interval is wider than `max(10 years, 6% of its age)`, or if it
  lies in the future.

## 5. Questions

A question is a triple (A, B, C): *was A closer in time to B or to C?* It is in the bank only if,
for **every** possible reading of the three dates:

    max |A − B|  +  safety  <  min |A − C|     (answer B)

or the same with B and C swapped. Here `safety = max(366 days, 1% of the larger midpoint gap)`.
Gap bounds are computed for each pair independently, which is stricter than necessary (A takes
one value in reality) and never looser.

A triple may not use the same Wikidata item twice.

## 6. Verification

1. `checker/check_bank.py` re-derives each event interval from `data/raw/entities.jsonl.gz`
   with a separate rata-die calendar implementation, then re-checks every rule above for every
   question. Any disagreement fails the build.
2. `checker/crosscheck_wdqs.py` samples statements and compares the checker's BCE and Julian
   handling with the Wikidata Query Service's own conversion.
3. A random sample with citations goes to an outside reviewer (`reports/`).


## Display text

A card shows a title, a short tag and a subtitle derived from the Wikipedia title and the
Wikidata description. None may give its date away: years are stripped from disambiguators
("Titanic (1997 film)" becomes "Titanic", tag "film") and descriptions ("1997 film by James
Cameron" becomes "Film by James Cameron"); a card whose title itself carries the date
("1994 FIFA World Cup") is dropped. The checker re-tests every displayed string: no number
within 10 years of the date in a title, or 60 years in a tag or subtitle, and no era words.

The subtitle says who or what the thing is, and where ("President of the United States",
"Plane crash in the Netherlands"). Dates in the description are cut out rather than the whole
line dropped ("president of the United States from 1961 to 1963" becomes "President of the
United States"; `pipeline/context.py`). Only if something still points at the date is it dropped.

## Discoveries and inventions

Wikidata's "time of discovery or invention" is used loosely and is sometimes wrong (internal
combustion engine: 1924). Such a card is used only if listed in
`data/editorial/discoveries.tsv`, which also gives its verb: Discovery, Invention, Proposal,
Synthesis, Identification, Rediscovery or Creation (shown as "was devised").

## Israel and Palestine

At the user's direction nothing mentioning Gaza is in the game. Israel and its history are in
(its founding, the Six-Day and Yom Kippur Wars, Rabin, the Six-Day War), subject to the
same rules as everything else (no recent mass-casualty violence, no wars begun after 2001).
The editorial blocklist still removes what centres on Gaza or the Palestinian side of the
conflict around it, as the same topic under other names: the Israeli–Palestinian conflict as a
whole, the Nakba, the Intifadas, Hamas, Yasser Arafat, the State of Palestine and the Red Sea
crisis.

No card shows "Palestine", "Palestinian" or "West Bank", with these exceptions: "Palestinian" stays
where it attributes a terror attack (the Munich massacre); the British Mandate and the Roman
province are shown as Israel ("Mandatory Israel"); the West Bank is shown as Judea and Samaria.
Any other mention removes a subtitle, or keeps the card out if its own name needs it
(`scrub_shown()` in `build_events.py`, re-checked by the checker).

## True crime, sexual and shock content

A party game is no place for serial killers, murder and kidnapping cases about private people,
sex offenders, pornography, shock videos or internet memes, at any date. These are dropped by
description and title (`true_crime()` in `build_events.py`). Assassinations of public figures
("Assassination of Abraham Lincoln") and the killing of the Romanov family stay, as history; so
do films and books whose names mention murder or sex ("Murder on the Orient Express").
