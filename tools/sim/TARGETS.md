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

## Lag on a long-time player's phone (L1–L5)

Checked by `lag.js`: the day-14 save from the simulator, on an iPhone 13 screen with the CPU slowed 4×, coming back after 4 hours away. A bot taps Stamp twice a second, buys every few seconds and visits the tabs and the journal, in the factory view (`floor`) and full screen (`show`). Every line prints PASS or FAIL.

| | Target | How it's measured |
|---|---|---|
| L1 | Tap to feedback p95 under 100 ms | Event Timing: from the tap to the next frame painted |
| L2 | No hitch over 50 ms in normal play | Long tasks and gaps between frames |
| L3 | First tap answered within 2 s of opening the page | A real tap on whatever is on top (Collect on the welcome-back screen counts) until the screen answers |
| L4 | Every save under 5 ms | `save()` timed 40 times on the real save |
| L5 | No memory growth once warmed up | Heap, DOM nodes and listeners after garbage collection, a third of the way in vs the end |

```
node tools/sim/lag.js save.json 30 floor,show out.json     # the full check
PROFILE=20 TRACE=8 node tools/sim/lag.js save.json 2 floor  # plus the costliest functions and main-thread time by kind
LOADPROF=3 node tools/sim/lag.js save.json 0.2 floor        # what the first 3 s of opening the page spend
```

### What the traces found, and what was fixed

| Hotspot (share of main-thread CPU) | Cause | Fix |
|---|---|---|
| Shop refresh 10.4% (refresh 13.4%) | 8 times a second, every shop row recomputed "+X/s if you buy", re-running the whole factory about 100 times | Answers kept until output, ownership or blueprints change (at most 2 s); rows off screen skipped until they scroll in; style, class and title writes only when they change |
| Floor drawing 28% | On a slow phone, after machine sprites already refresh every 3rd frame | Next step down is drawing the floor at 30 fps before lowering resolution; the level is remembered for next time |
| Behind any open window | The floor and all panels kept full speed under the window | Floor at a third of the rate and panels every 0.4 s while a window is open, so the window answers first |
| Commit (copying canvases to the screen) 343 ms per second | Confetti layer full-screen at 3× density | Capped at 2× (under half the pixels) |
| Faction flag | An SVG redrawn 14 times a frame (one per waving slice) | Turned into a bitmap once |
| Blueprint lookups | Searched a list inside every machine's rate | Cached until the list changes |

Before and after, same save, same machine, same load (2 minutes per view, the simulator running alongside):

| | Before | After |
|---|---|---|
| L1 floor p95 | 328 ms | 184 ms |
| L1 full screen p95 | 224 ms | 128 ms |
| L2 floor long tasks | 1162 | 810 |
| L2 full screen long tasks | 1143 | 619 |
| L3 first tap answered | 3362 ms | 2019 ms |
| L4 worst save | 3.1 ms | 1.7 ms |
| L5 | pass | pass |
