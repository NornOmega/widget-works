# Closer Call

A live party trivia game for phones. Each round names one famous moment and two others:
which happened **closer in time** to the first? Right answers score; fast right answers
score more.

*Working title: the name has not yet been checked for trademarks, app store listings or domains.*

## Play

```
npm install
npm start            # http://localhost:8080
```

* **Party:** one phone hosts and gets a four-letter room code; up to 16 people join from
  their own phones with the code or the host's link. Nothing needs to be on a TV.
* **Solo:** an endless run with three lives, at one of four levels (Easy, Normal, Hard,
  Expert), each with its own best score. Questions get harder and the clock shorter
  as the run goes on. It runs in the browser and is saved on the phone after every
  change, so a player can leave in the middle of a streak and carry on later ("Continue your
  run" on the home screen). The best score is kept on the phone too.

## How cards read

Every card is a plain sentence: a subject ("the Great Pyramid of Giza") and a verb phrase that
fits the thing ("was built"; a painting "was painted", a novel "was published", a band
"formed", a war "began"). The pipeline picks the verb from what Wikidata says the thing is
(`pipeline/wording.py`), and takes "the" and the casing from the first sentence of the English
Wikipedia article (`pipeline/fetch_leads.py`). A card with no honest sentence is dropped,
and the checker refuses any card without one. The prompt reads "Which happened closer in time
to when the Great Pyramid of Giza was built?"

## How a game runs

| | Party | Solo |
|---|---|---|
| Length | 5, 10 (default) or 15 rounds, about 3, 6 or 9 minutes | until three misses |
| Answer window | 20 s; the round ends early once everyone has answered | by level: Easy 25 s down to 18 s, Normal 20 to 12, Hard 16 to 10, Expert 14 to 8, shrinking every 5 rounds |
| After each round | 12 s: the answer, both dates, both gaps on a timeline, who picked what, standings | stays until the player taps Next round |
| Difficulty | planned when the game starts: each round is at least as hard as the one before, from the easiest tenth of the deck to the hardest; last round counts double | rises every round from the level's start. Easy: famous questions only, never past the middle. Normal: Buff questions mix in after round 20. Hard: starts at the middle, a quarter to 60% Buff. Expert: Buff only, from the hard half |
| End | podium, your stats, and every round again with dates, gaps and Wikipedia links (All / Missed) | score, best, and what you missed |

Ten rounds is the default because a round takes about 35 seconds, so a game fits in six
minutes and a group can play several in a row. **Points:** 500 for a right answer, plus up to 500 for speed (linear
over the window), plus 50 per streak step (at most 250). Wrong or no answer: 0.

## Design notes

* **The server owns time.** Every question has a start and a deadline in server time; phones
  draw their timer from them after estimating the clock offset (NTP-style, best of several
  round trips). An answer is timed when it reaches the server, less half the player's measured
  round trip, capped at 150 ms. Phones never report their own time.
* **No leaks.** While a round is open a phone receives the three cards without dates, gaps
  or the answer, and only whether others have answered, not what they chose.
* **No repeats.** A card is never shown twice in a room, across rematches, until the deck
  is exhausted. Picks also spread questions across categories.
* **Phones drop.** A phone that locks or loses signal keeps its seat and score and resumes
  on return (token in local storage). The game does not wait for it, and if it was the host,
  hosting passes to the next player.
* **Questions** come from `data/deck.json.gz`, exported from the checked bank by
  `chrono/pipeline/export_game.py`. Every answer there is proven from interval dates and
  re-proven by the independent checker; the game only chooses among them.

## Tests

```
npm test             # rooms, timing, scoring, deck, formatting (node:test, fake clock)
npm run e2e          # three phones play a game in Chromium, one reloads mid-round; then a solo run
```

## Deploying

It is one Node process with no database: rooms live in memory (a game lasts minutes).
GitHub Pages cannot host it because it needs WebSockets. Any host that runs a container or a
Node app works (Fly.io, Render, Railway, a small VM); use the `Dockerfile`. Put it behind
HTTPS, and the client connects over `wss:` automatically. `/healthz` reports rooms, players and
deck size.

Fonts: Inter and Source Serif 4, SIL Open Font License (`public/fonts/OFL.txt`).

## Offline solo page

`artifact/` builds a version of solo mode that runs entirely in the browser with no server.
It is the same client, room and solo code, with `artifact/net.js` (no server) in place of
`public/net.js`, and a
19,000-question deck sampled evenly across difficulty (`node artifact/build.mjs`). It is used
to share a playable demo as a single page.
