# Simulator and test results

Made with `tools/sim/sim.js` (30 simulated minutes per player type) and `tools/sim/analyze.py`. Targets are in `tools/sim/TARGETS.md`.

| Target | Before (average player) | Now: average | Now: fast | Now: lazy |
|---|---|---|---|---|
| T1 faction choice opens (≤ 3:00) | 5:28 ✗ | 1:40 ✓ | 1:33 ✓ | 1:49 ✓ |
| T2 longest stretch with nothing new, 0–10 min (≤ 90 s) | 174 s ✗ | 87 s ✓ | 108 s (info) | 119 s (info) |
| T3 longest stretch with nothing new, 10–30 min (≤ 180 s) | 455 s ✗ | 172 s ✓ | 157 s ✓ | 178 s ✓ |
| T4 share of widgets from missions, orders, ideas and crates (≤ 25%) | 9% ✓ | 6% ✓ | 2% ✓ | 1% ✓ |
| T5 Zing mentioned before it opens (0) | 1 ✗ | 0 ✓ | 0 ✓ | 0 ✓ |
| T6 stuck windows or script errors (0) | 0 ✓ | 0 ✓ | 0 ✓ | 0 ✓ |

T2 is checked only for the average player; for fast and lazy players it is shown for information.

**T7 retool recovery (at least 35% of the first run's time): pass.** After a retool with 37 patents, the fast player reaches 1% of their old output in 6:50 (about 20 minutes the first time) and 10% in 16:40. After 20 minutes they are at 38%.

**T8 contrast and text size: 0 failures in 40 factions.** The checker measures text as it renders. It compares a screenshot with one where the letters are hidden, so outlines, gradients and patterned backgrounds count. The first run found 370 failures; about 120 were real.

**Missions and journal:** every mission type can be reached, finished and claimed. Swap appears after 2 minutes. All 14 journal chapters open with no errors.

**Note:** the fast bot stamps 6 times a second for 30 minutes without stopping, and stamping is 93% of its income. More income buys past more ×2 machine milestones, which compounds. The average player gets about 35% of income from stamping.
