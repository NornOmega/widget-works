# Chrono: question bank for a multiplayer "which is closer in time?" game

Working folder name only. The product name is chosen later, with trademark, app store and
domain checks.

Each round asks: **was A closer in time to B or to C?** For example, *was the death of
Cleopatra closer to the construction of the Great Pyramid or to the Apollo 11 landing?*
The game is only as good as its questions, so this stage builds the bank and the proof that
every answer is right. No UI yet.

## How the bank is built

```
Vital Articles (Wikipedia, ~50k topics)        human-curated familiarity floor
  └─ fetch_seeds      raw wikitext → titles → Wikidata items (SPARQL)
      └─ fetch_entities   raw Wikidata JSON per dated item (ranks, qualifiers, hedges)
          └─ build_events     one event per datable moment, conservative day interval
              └─ generate         (A, B, C) triples, kept only if provable
                  └─ checker          independent re-derivation; build fails on any disagreement
```

Run it all with `./run_pipeline.sh`. Network responses are cached in `.cache/`, so reruns
cost nothing. The rules every question meets are in [docs/POLICY.md](docs/POLICY.md).

## Why a question can be trusted

1. **Exact definitions.** "Cleopatra" is not a date. *Death of Cleopatra* is (12 August
   30 BCE, Julian).
2. **Uncertainty is modelled, not ignored.** Each date becomes the widest interval it could
   mean: its stated precision, Wikidata's earliest/latest qualifiers, every non-deprecated
   conflicting source, *circa*-style hedges, and a floor for deep antiquity where scholarly
   chronologies disagree.
3. **Answers are proved, not estimated.** A question is kept only if A is closer to the right
   answer under *every* reading of all three dates, plus a safety margin.
4. **Two implementations.** `checker/` re-derives everything from the raw JSON with a different
   calendar algorithm (rata die rather than Julian Day Numbers) and no shared code. Property
   tests show the two agree on every date from 200,000 BCE to 200,000 CE in both calendars.
5. **A third party's arithmetic.** `checker/crosscheck_wdqs.py` compares our BCE and Julian
   handling with the Wikidata Query Service's own conversion of the same statements.
6. **Human review.** `reports/samples.md` is a stratified random sample, with citations, for an
   outside reviewer.

## Current build (13 December 2026)

| | |
|---|---|
| Topics: Vital Articles (49,753) + famous events pulled by class from Wikidata (50,713): films, books, albums, songs, bands, games, paintings, buildings, stadiums, museums, World Heritage sites, sports teams, leagues and tournaments, disasters, wars, treaties, parties, laws, discoveries, launches, rockets, phones, cars | 67,217 with a date |
| Dated events built (each worded as a plain sentence) | 62,799 |
| Classic / Buff cards (see [docs/FAMILIARITY.md](docs/FAMILIARITY.md)) | 1,318 / 2,466 (readers over two months; see [FAMILIARITY.md](docs/FAMILIARITY.md)) |
| **Questions**: Classic / Buff | **89,227** / 105,753 (mixed, plus themed questions for every topic) |
| Independent checker (dates, answers, familiarity tiers, person limit, excluded topics, no date giveaways in card text) | **PASS**, 0 problems |
| Cross-check vs Wikidata Query Service | 0 disagreements |
| Tests (calendar properties, two implementations, checker mutation tests) | 26 passing |
| Canary events that must survive / must be excluded | 29 / 13, checked every build |
| Cards mentioning Gaza | 0 (excluded at build, re-checked by the checker, canary) |

Classic card slots by category: world events 31%, films and TV 18%, books, music and art 16%,
people 13%, states and organisations 7%, buildings 5%, science and inventions 5%, disasters 4%.
Classic questions by era of the anchor event: 1900 onward 63%, 1500–1900 23%, before 1500 14%.
40% contain a person card (at most one, and no births after 1900).

The game itself is in [`game/`](game/README.md): live party rooms and an endless solo mode,
playing from `game/data/deck.json.gz` (`python3 -m pipeline.export_game`).

## Two kinds of hard

* **Close calls:** the two gaps are nearly equal (gap ratio near 1).
* **Counter-intuitive:** people compress the distant past, so everything ancient feels close
  together. We model that intuition as comparing log(years ago) and tag questions where it
  picks the wrong answer. Cleopatra is the classic case.

Every question carries both tags plus a prior difficulty rating. Once real play data exists,
that prior is replaced by fitted item ratings.

## Files

| Path | What |
|---|---|
| `data/raw/seeds.jsonl.gz` | Vital Articles topics mapped to Wikidata |
| `data/raw/entities.jsonl.gz` | raw Wikidata JSON (date properties only), the source of truth |
| `data/events.jsonl.gz` | dated events with intervals, wording and citations |
| `data/events_rejected.jsonl.gz` | every event excluded, with the reason |
| `data/bank.jsonl.gz` | the questions |
| `reports/check_report.md` | independent checker result |
| `reports/crosscheck_wdqs.md` | comparison with Wikimedia's date conversion |
| `reports/samples.md` | sample for human review |

## Familiarity

Every card must be something an English-speaking player has heard of: English Wikipedia
readers per day (median day of November 2025, from Wikimedia's public pageview dump), with a
higher bar for cards where knowing the thing is not knowing *when*: births, deaths, the
founding of countries. Classic questions use only Classic cards. Recent atrocities, recent
wars and contested statehood are excluded. All of it is in [docs/FAMILIARITY.md](docs/FAMILIARITY.md).

## Known gaps (next steps)

* **Editorial pass on the Classic deck.** `reports/review_queue.tsv` lists every Classic and Buff
  card, most-read first, with a column for keep/remove/reword. Automatic filters still let
  through some non-events and awkward wording ("Start of Basketball", "Publication of MacOS",
  "End of Fall of the Western Roman Empire"). About 900 Classic cards is a few hours of reading.
* **Statements are not yet required to carry a reference.** Next: keep Wikidata references
  when fetching, and require one for anything from the last five years.
* **Familiarity multipliers are judgement.** The playtest measures each card type's
  recognition rate and replaces them.
* **One month of readership.** Add a second month to smooth seasonality (Christmas, anniversaries).
* **Polity wording.** "Founding of" a US state means statehood; it needs its own wording.
