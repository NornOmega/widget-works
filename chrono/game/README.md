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
* **Solo:** an endless run with three lives. Questions get harder and the clock shorter
  as the run goes on; the best score is kept on the phone.

## How a game runs

| | Party | Solo |
|---|---|---|
| Length | 5, 10 (default) or 15 rounds, about 3, 5 or 8 minutes | until three misses |
| Answer window | 20 s; the round ends early once everyone has answered | 20 s, shrinking 2 s every 5 rounds to 12 s |
| After each round | 8.5 s: the answer, both dates, both gaps on a timeline, who picked what, standings | 7 s, or tap Next |
| Difficulty | rises from easy to hard across the game; last round counts double | rises every round; Buff questions mix in after round 20 |
| End | podium, your stats, and every round again with dates, gaps and Wikipedia links (All / Missed) | score, best, and what you missed |

Ten rounds is the default because a round takes about half a minute, so a game fits in five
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
It is the same client and room code, with `artifact/net.js` in place of `public/net.js`, and a
19,000-question deck sampled evenly across difficulty (`node artifact/build.mjs`). It is used
to share a playable demo as a single page.
