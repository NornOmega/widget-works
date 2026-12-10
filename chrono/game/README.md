# Closer Call

A trivia game for phones, in three modes: a **Daily Challenge**, **party** games with friends,
and an **Endless** solo run. Each round names one famous moment and two others:
which happened **closer in time** to the first? Right answers score; fast right answers
score more.

*Working title: the name has not yet been checked for trademarks, app store listings or domains.*

## Play

```
npm install
npm start            # http://localhost:8080
```

* **Daily Challenge:** three questions a day, the same for everyone, easy, then medium,
  then hard, with 15 seconds each and one go. After each answer you see what share of today's
  players got it right; at the end, how many players scored 0, 1, 2 or 3, how much of the
  field you beat, a streak, and a result to paste in a group chat ("Closer Call #12 🟩🟩🟥").
  The clock is the server's, so the answer can't be looked up.
* **Party:** at Normal, Hard or Insane. One phone hosts and gets a four-letter room code; up to 16 people join from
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

| | Daily | Party | Solo |
|---|---|---|---|
| Length | 3 questions, under a minute | 5, 10 (default) or 15 rounds, about 3, 6 or 9 minutes | until three misses |
| Answer window | 15 s, timed by the server from when the question is fetched; leaving does not stop it | 20 s (Insane 15 s); the round ends early once everyone has answered | by level: Easy 25 s down to 18 s, Normal 20 to 12, Hard 16 to 10, Expert 14 to 8, shrinking every 5 rounds |
| After each round | the answer, the timeline, and what % of today's players got it right; until you tap Next | up to 10 s: your result, "3 of 5 got it right", the timeline, who picked what, and the standings with each player's points this round and places moved. Ends early when everyone taps Ready | stays until the player taps Next round |
| Difficulty | fixed bands of the famous deck: about the 8th–30th, 42nd–62nd and 75th–93rd percentile; no trick question first; no card back within 90 days | planned at the start, each round at least as hard as the last. Normal: the easiest 5% to 60%, famous questions only. Hard: 35% to 95%, Buff questions mixing in. Insane: 45% to the hardest, Buff only, 15 s. Last round counts double | rises every round from the level's start. Easy: famous questions only, never past the middle. Normal: Buff questions mix in after round 20. Hard: starts at the middle, a quarter to 60% Buff. Expert: Buff only, from the hard half |
| End | score, spread of today's scores, % right per question, streaks, share, the three again | podium, your stats, and every round again with dates, gaps and Wikipedia links (All / Missed) | score, best, and what you missed |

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
* **Daily Challenge.** `export_game.py` writes the schedule (two years from 10 Dec 2026) into the
  deck. The server (`server/daily.js`) hands out one question at a time to an anonymous token
  on the phone, starts its clock then, takes one answer per question (1.5 s grace for the
  network) and appends every start and answer to `data/daily/<date>.jsonl`, so stats survive a
  restart. A date within a day of UTC is accepted, so every time zone plays its own today.
  API: `GET /api/daily`, `POST /api/daily/question`, `POST /api/daily/answer`,
  `GET /api/daily/stats` (only after finishing). Set `DAILY_DIR` to keep the logs elsewhere.
* **Questions** come from `data/deck.json.gz`, exported from the checked bank by
  `chrono/pipeline/export_game.py`. Every answer there is proven from interval dates and
  re-proven by the independent checker; the game only chooses among them.

## Tests

```
npm test             # rooms, timing, scoring, deck, formatting (node:test, fake clock)
npm run e2e          # three phones play a game in Chromium, one reloads mid-round; a solo run; two players do the Daily
```

## Deploying

It is one Node process with no database: rooms live in memory (a game lasts minutes), and
Daily Challenge answers and usage counts go to append-only files in `data/daily/` and
`data/metrics/` (put both on a persistent volume). Step-by-step Fly.io instructions are in
[DEPLOY.md](DEPLOY.md).
GitHub Pages cannot host it because it needs WebSockets. Any host that runs a container or a
Node app works (Fly.io, Render, Railway, a small VM); use the `Dockerfile`. Put it behind
HTTPS, and the client connects over `wss:` automatically. `/healthz` reports rooms, players and
deck size.

**Usage counts** are kept on the game's own server, with no cookies, third parties or player
identifiers (`server/metrics.js`). A phone only says "opened today, N days after my first visit",
plus a few events (Daily started and finished, result shared, solo run, party game). Set
`STATS_KEY` to see them at `/stats?key=…`, with the questions players reported.

Fonts: Libre Caslon Display, Libre Caslon Text and Archivo, self-hosted under the SIL Open Font License (`public/fonts/OFL.txt`). The visual design is explained in [DESIGN.md](DESIGN.md).

## Offline solo page

`artifact/` builds a version with the Daily Challenge and Endless that runs entirely in the browser with no server.
It is the same client, room and solo code, with `artifact/net.js` (no server) in place of
`public/net.js`, and a
20,000-question deck sampled evenly across difficulty plus 400 days of Daily Challenges from the
build date (`node artifact/build.mjs`). There, the Daily keeps time on the phone, and the
"how everyone did" numbers come from the page's shared database (`plays/<player>`), when it has one.
