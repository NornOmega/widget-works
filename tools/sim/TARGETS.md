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
