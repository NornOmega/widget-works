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
- **Landmark costs** come from the model for run lengths of 25, 45, 60, 75, 90, 100, 110 and 120 minutes of active play: 55 M, 1.2 B, 17 B, 300 B, 3.9 T, 27 T, 160 T, 960 T (with K = 8; the first cut, 6.3 M to 22 T, used K = 2.8 and ran about 3× too fast). After the eighth, each ring of the Omniforge costs ×7 more.
- **Patents step the total to ×1.5 per district** (`10 × (1.5^d − 1)` in all). Earning more this run before building adds up to 20% more: a reason to stay longer, with a cap.
- **Districts open the later systems**, one way to play at a time:

| District | Opens |
|---|---|
| Lane | rarities, research, the prize wheel, Stamp Rush |
| Market | the rival league, dares, stickers |
| Docks | trade |
| Back Room | Zing |
| Exchange | rivals fight back, takeovers |

- **Old saves** start in the district their patents already pay for (capped at the Omniforge), and keep every patent. Nothing is taken away.

## Targets and how they're checked

| | Target | Check |
|---|---|---|
| First run | 20–30 min, in the first session | simulator, `retool.py` |
| Later runs | at least 30 min of active play; 45–120 min from district 3 | simulator |
| Catch-up | 30–60% of the run | model; simulator |
| Retools in week 1 | fast about 8, average about 6, lazy about 3 | simulator |
| By day 14 | the average player in district 7 of 8 | simulator |
| Model vs simulator | run lengths within 15% | the Districts sheet marks any run more than 15% off in orange |

The first simulator check (an average player for 7 days on the districts build) is running. Its numbers go in the Districts sheet. Landmark costs will be adjusted once if they miss, then re-checked.
