# Widget Works: target times

Written before tuning. `analyze.py` checks every simulated run against these.
Play time counts from the first screen, with the intro skipped.

| # | Target | Players | Limit |
|---|--------|---------|-------|
| T1 | The faction choice opens | average, lazy | by 3:00 |
| T2 | Longest stretch with nothing new (no unlock, new machine type, chapter or faction) in the first 10 minutes | average | 90 s |
| T3 | The same, minutes 10 to 30 | average | 180 s |
| T4 | Share of widgets that came from missions, orders, ideas and crate cash, first 30 minutes | all | 25% at most |
| T5 | The word "Zing" on screen before the player has chosen to fire up the still | all | never |
| T6 | A window the player can't get out of, or a script error | all | never |
| T7 | After the first retool, time to get back to the pre-retool production rate | average | at least 35% of the time the first run took |
| T9 | Zing opens | average, lazy | by 10:00 |
| T10 | Every core mechanic is open (all but Rivals fight back and Takeovers, which come with retools) | average, lazy | by 20:00 |
| T11 | Two unlocks never closer than this, measured on the game's own clock | all | 90 s |
| T12 | Each mechanic that needs the player to act is used within 60 s of opening, and used again later | average | all of them |

T8 (contrast and text size) is checked by `contrast.js`: body text at least 4.5:1 and 11px, labels at least 3:1 and 10px.

T13 (frame budget) is checked by `perf.js`: a phone with the CPU slowed 4×, every machine owned. p95 frame time stays at or under 16.7 ms, and the game doesn't have to lower its own quality to get there.

Small things that open together with a bigger one count as one unlock: daily gifts and bright ideas open with Rewards, rival challenges with the League, and the Collection with Rarities. For T12, "used" is read from the save (an order taken, a spin, a research project started). For the league, rarities and stickers, it means the first time they deliver something, because they need no action. The bot follows "Show me" and the game's "!" marks the way a curious new player would, so T12 shows that each mechanic *can* be found and used. Whether people *want* to use it is for the playtest (`docs/PLAYTEST.md`).

## Two weeks of real-life play

Written before any tuning for long-term play. `days.js` plays 14 days of sessions and `days.py` checks them.

| Player | Sessions a day | Minutes each | Hours between | Days skipped |
|---|---|---|---|---|
| fast | 4 | 12–15 | 3–5 | none |
| average | 3 | 8–12 | 4–7 | none |
| lazy | 2 | 5–8 | 8–10 | day 5 and day 10 |

The night between days is longer than the gaps (about 12 to 16 hours).

A **gain** means steady output up at least 5% since the last gain: a purchase, an upgrade, or research landing. Temporary boosts (Fever, ads, crates) don't count. A **new thing** is an unlock, a chapter, a faction, finished research, or a machine type never owned before (buying one back after a retool doesn't count).

T18 first said 5 machine types. Since the first five now survive a retool, that became trivially true, so it was raised to 10 before the after-runs were judged.

| # | Target | Players | Limit |
|---|--------|---------|-------|
| T14 | Coming back after 4 hours or more, the player makes a gain or gets a new machine within 30 s | all | every return |
| T15 | Longest wait for a gain inside a session, counting from the start and up to the end | average, lazy | at most half the session, in every session |
| T16 | At least one decision (a choice window, research, a link, a trade route, a Zing dose, a faction) and one new thing (an unlock, a new machine, a chapter, a faction) | average | every session to day 7 |
| T17 | The last 2 minutes of a session hold a high: a level, a claimed mission or order, a gain, or something new | average | at least 80% of sessions |
| T18 | The first retool happens on day 1, and after it, getting back to 10 machine types takes less than half the time it took the first time | average | day 1 |
| T19 | Something new still appears on day 14. The content runway (days until the last chapter, faction and machine at this pace) is reported | average | day 14 |
| T20 | No streak, decay or loss for being away: across every gap, nothing goes down (widgets, machines, patents, the daily-gift count), and missed days cost nothing | all | never |
