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

## Current build (9 December 2026)

| | |
|---|---|
| Vital Articles topics mapped to Wikidata | 49,753 (6 titles unmapped) |
| Topics with any date | 24,621 |
| Dated events built | 33,541 (1,707 rejected as too vague or conflicting) |
| Events eligible for questions (≥ 40 language editions, wording approved) | 20,215 |
| **Questions in the bank** | **201,594** |
| Counter-intuitive / close (ratio > 0.8) / straddling | 30,402 / 46,040 / 125,266 |
| Independent checker | **PASS**, 0 problems |
| Cross-check vs Wikidata Query Service (775 statements, BCE and Julian oversampled) | 0 disagreements |
| Tests (property-based calendar tests, cross-implementation, checker mutation tests) | 21 passing |

Questions by era of the anchor event: 1900 onward 51%, 1500–1900 34%, 500–1500 10%,
before 500 CE 5%. Births and deaths fill 62% of event slots.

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

## Known gaps (next steps)

* **Familiarity uses sitelink count** (how many language editions of Wikipedia cover a topic),
  not English pageviews. The pageviews API rate-limits this environment to a few requests a
  minute. Fix: an authenticated Wikimedia API token, or the monthly pageview dump. Sitelinks
  overrate topics with bot-created articles (astronomy: "Discovery of Messier 7").
* **Statements are not yet required to carry a reference.** Recent deaths are where Wikidata
  vandalism tends to land (the sample includes a death dated December 2025 that needs checking).
  Next: keep Wikidata references when fetching, require one (not just "imported from
  Wikipedia") for anything from the last 5 years.
* **Era balance.** Half the bank is 20th–21st century and 5% is before 500 CE. The generator
  should be weighted toward the ancient and medieval questions that make the game distinctive.
* **Polity wording.** "Founding of California" means statehood (1850). US states and similar
  need their own kicker ("Statehood of").
* **Wording is templated** ("Construction of", "Founding of"). Ambiguous combinations are
  flagged `needs_review` and kept out of the bank until someone approves them.
* **No editorial review queue UI yet**, and no outside historian has audited the sample yet.
* **Difficulty is a prior**, not measured. The playtest plan and rating model come next.
