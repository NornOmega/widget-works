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

T8 (contrast and text size) is checked by `contrast.js`: body text at least 4.5:1 and 11px, labels at least 3:1 and 10px.
