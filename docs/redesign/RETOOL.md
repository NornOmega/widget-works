# Retool as districts: the maths

Step 2 of the redesign (see `PILLAR.md`). Tools: `tools/sim/runmodel.py` (a run as maths), `tools/sim/districts.py` (the plan), `tools/sim/retool.py` (what simulated players did), and the **Districts** sheet in the economy spreadsheet (`econ.py`).

## What was wrong (from the raw samples)

Patents came from lifetime widgets: `patents = (lifetime / 10^8)^0.2`, each +10% to everything. Every run raised lifetime, lifetime bought patents, and patents shortened the next run. The simulated average player:

- retooled 54 times by day 8;
- had runs of 1–5 minutes from day 4;
- reached patent counts in the tens of thousands.

No goal said when a run was finished.

## The model

A run is the real price list played by a bot. It:

- buys whatever pays back fastest (machines, their ×2 upgrades and stamp upgrades);
- stamps 1.5 times a second;
- stops buying when saving up for the goal is quicker.

Every rate in a run is multiplied by the same M (patents, faction, stickers…) and costs are not. So a run with multiplier M is exactly the M = 1 run played M times faster:

- run length = T1(goal) / M;
- output at time t = M × R1(t × M).

One curve gives every district. The game's own multiplier at the start of run 1 (roles, boosters, rewards) was first fitted to the old build's runs as K = 2.8. On the districts build the simulated average player made the first landmark (6.3 M) in 9 minutes, not 25, and the second (47 M) in 10, not 45: orders, crates and quests pay lump sums that grow with output, which the bare run leaves out. Refitted on those two runs: **K = 8** (7.8 from run 1, 8.4 from run 2).

## The finding

How steep the multiplier step per district can be:

| Step per district | Catch-up to the previous run's best, districts 3–8 |
|---|---|
| ×100 | 0% (the new run passes the old one at once) |
| ×10 | 0–4% |
| ×3 | 15–20% |
| **×2** | 28–36% |
| **×1.5** | **42–54%** |

The old lifetime formula behaved like a ×10 or larger step. That's why a retool felt like skipping ahead. **×1.5 per district** puts catch-up in the middle of the 30–60% target and keeps the guaranteed first "grand reopening" exactly as it was (5 patents, ×1.5).

## The rules now in the game

- **A run's goal is its district's landmark.** The Clock Tower, the Lamplighters' Hall, the Market Hall, the Lighthouse, the Still House, the Exchange Dome, the Town Hall, the Omniforge. Building it is the retool. It can't happen sooner.
- **Landmark costs** come from the session model below: 15 M, 2.4 B, 10 B, 65 B, 1.5 T, 8.7 T, 2.4 Qa, 42 Qa. After the eighth, each ring of the Omniforge costs ×7 more.
- **Patents step the total to ×1.5 per district** (`10 × (1.5^d − 1)` in all). Earning more this run before building adds up to 20% more: a reason to stay longer, with a cap.
- **Districts open the later systems**, one way to play at a time:

| District | Opens |
|---|---|
| Lane | rarities, research, the prize wheel |
| Market | the rival league, dares, stickers |
| Docks | trade |
| Back Room | Zing |
| Exchange | rivals fight back, takeovers |

- **Old saves** start in the district their patents already pay for (capped at the Omniforge), and keep every patent. Nothing is taken away.

## Sessions and away pay: what really sets the pace

The first two simulator checks missed badly. With the 25–120 minute plan (first with K = 2.8, then refitted to K = 8), the average player built the first landmark **at the start of session 2**, both times, whatever it cost within reason. The reason is in the simulator's own numbers:

- the average player plays three sessions a day of 8–12 minutes, 4–7 hours apart;
- each absence pays **0.45× steady output per hour away** (median of 13 measured gaps; range 0.16–1.0), up to 8 hours;
- so one absence pays **10–16 times** what a whole session of active play makes.

Away pay, not active minutes, sets how fast districts go. A plan in minutes of active play can't be met by any cost: run 1 can't fill a 25-minute first session that is only 9 minutes long.

**The session model** (`tools/sim/sessions.py`) plays the run curve on the exact session plan `days.js` uses: active play moves the run along at K × 1.5^d, an absence adds Ka × 1.5^d × output × hours, and the landmark is built once the run reaches it. K = 6 and Ka = 0.5 reproduce both simulator runs to within one session (first cut: landmarks at sessions 2, 3, 4 in the model against 2, 3, 5 simulated; second cut: session 2 in both). Four events can't pin both numbers exactly, which is why Ka is taken from the direct measurement above.

**Costs** (`tools/sim/fit_lmb.py`) are solved one at a time so the average player builds each landmark at a target session:

| Landmark | Target session (avg, 3 a day) | Day | Cost |
|---|---|---|---|
| Clock Tower | 2: the first return | 1 | 15 M |
| Lamplighters' Hall | 5 | 2 | 2.4 B |
| Market Hall | 8 | 3 | 10 B |
| Lighthouse | 11 | 4 | 65 B |
| Still House | 15 | 5 | 1.5 T |
| Exchange Dome | 19 | 7 | 8.7 T |
| Town Hall | 29 | 10 | 2.4 Qa |
| Omniforge | 43 | 15 | 42 Qa |

The model then gives fast 6, average 6 and lazy 4 landmarks in week 1, and 8, 7 and 6 by day 14.

**What changed in the targets.** "First run in the first session" became **"first landmark on the first return"**: the first absence turns into the reason to come back, and nothing is lost while away. "District 7 of 8 by day 14" became **district 8 by day 14** for the average player: six landmarks in week 1 (the week-1 target) and a district-7 wall of over a week can't both hold, and the wall is worse.

## Targets and how they're checked

| | Target | Check |
|---|---|---|
| First landmark | on the first return (session 2) | simulator, `retool.py` |
| Later landmarks | every 3–4 sessions in week 1, then slower | simulator |
| Catch-up | 30–60% of the run | model; simulator |
| Retools in week 1 | fast about 8, average about 6, lazy about 3 | simulator |
| By day 14 | the average player in district 8 | simulator |
| Model vs simulator | each landmark within one session of the model | the Districts sheet marks any landmark further off in orange |

The third simulator check (an average player for 7 days on these costs) is running; its landmarks go in the Districts sheet against the session model.
