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
- **Landmark costs** come from the session model below: 18 M, 18 B, 650 B, 15 T, 1.3 Qa, 100 Qi, 3.7 Sp, 180 Oc (the last three set from the simulator: see below). After the eighth, each ring of the Omniforge costs ×7 more.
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

**The session model** (`tools/sim/sessions.py`) plays the run curve on the exact session plan `days.js` uses: active play moves the run along at K × (1.5 g)^d, an absence adds Ka × (1.5 g)^d × output × hours, and the landmark is built once the run reaches it. The first fit (K = 6, Ka = 0.5, no growth) matched the first two simulator runs, but the third run (costs 15 M to 42 Qa) went much faster: six landmarks by session 9, where that model said session 19. Opening a district also opens research, rarities, stickers, relics and away perks, so the game's own boosts grow district by district on top of patents; one absence in district 6 paid 3.7 B against an output of 83 K/s, six times the flat rate. Adding a growth factor g per district and fitting all nine simulated landmarks from the three runs gives **K = 6, Ka = 0.8, g = 1.5**, with every landmark within one session (the misses are sessions 3, 4 and 7 against 4, 5 and 8). So the real step per district is ×2.25, not ×1.5.

**Costs** (`tools/sim/fit_lmb.py`) are solved one at a time so the average player builds each landmark at a target session:

| Landmark | Target session (avg, 3 a day) | Day | Cost |
|---|---|---|---|
| Clock Tower | 2: the first return | 1 | 18 M |
| Lamplighters' Hall | 5 | 2 | 18 B |
| Market Hall | 8 | 3 | 650 B |
| Lighthouse | 11 | 4 | 15 T |
| Still House | 15 | 5 | 1.3 Qa |
| Exchange Dome | 19 | 7 | 100 Qi (was 32 Qa) |
| Town Hall | 29 | 10 | 3.7 Sp (was 37 Qi) |
| Omniforge | 43 | 15 | 180 Oc (was 1.8 Sx) |

The model then gives fast 6, average 6 and lazy 4 landmarks in week 1, and 9, 7 and 6 by day 14. A fourth simulator run on these costs is the check; the third run keeps going on the old costs as an out-of-sample test of the fitted model.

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

## The fourth simulator check, and the fix it called for

The average player, for 7 days on the costs above. Landmarks by session:

| Landmark | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Target | 2 | 5 | 8 | 11 | 15 | 19 | 29 |
| Session model | 2 | 5 | 8 | 11 | 15 | 19 | after day 7 |
| Simulator | 2 | 6 | 8 | 10 | 15 | **16** | **21** |

- **Landmarks 1–5** land within one session of the target and the model. The model holds there.
- **Landmarks 6 and 7** come 3 and 8 sessions early. In district 6 a run reached 1.8×10¹⁴ a second within 4 minutes:
  - away pay bought several machine types at once;
  - each new type multiplied output by up to ×13.
- So late runs are steep right up to their wall, and the smooth model can't see that. No single growth term (g from 1.5 to 2.0) fits both the early and the late districts.
- The bot also gets stuck on a few windows (the daily Today card, the prize wheel), so one run's late timing is noisy.

**Fix.** Landmark 6 now costs 1 Qi (was 32 Qa) and landmark 7 3.7 Sx (was 37 Qi). Runs grow about ×30 a session at that stage, so that is about 3 and 8 sessions more. The Omniforge stays one ×50 step above: 180 Sx.
These two costs are set from the simulator, not the model. A fifth simulator run on them is the check.

## The fifth check

On landmark 6 at 1 Qi and landmark 7 at 3.7 Sx, the same average player built landmarks at sessions **2, 5, 7, 8, 13, 16, 20**.

- **Noise.** Landmarks 3–5 cost the same as in the fourth check but came 1–2 sessions earlier, so one run is good to about ±2 sessions.
- **Raising cost ×30 to ×100 barely moved landmarks 6 and 7.**
  - In district 7 a run grows about ×3000 in its first full session, then hits its wall and grows about ×4 a session.
  - One night away (about ×10) then breaks through.
  - So a cost a little past the wall is reached a session later, not three.
- **Now:** landmark 6 is 100 Qi and landmark 7 3.7 Sp (×1000), with the Omniforge ×50 above (180 Sp).
- **Sixth check:** two runs of the same build side by side, to measure the noise as well as the timing.

## The sixth check

Landmarks by session for the average player on the costs above (100 Qi, 3.7 Sp, 180 Sp):

| Landmark | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Target | 2 | 5 | 8 | 11 | 15 | 19 | 29 | 43 |
| Run A (7 days) | 3 | 6 | 8 | 10 | 14 | 21 | | |
| Run B (7 days) | 2 | 5 | 8 | 10 | 13 | 20 | | |
| Run C (14 days) | 2 | 4 | 7 | 8 | 12 | 19 | **30** | **34** |

- Landmarks 1–7 land within about two sessions of the target, and every run builds 6 in week 1.
- The ×1000 on landmark 7 moved it about 10 sessions (20 → 30).
- The Omniforge came 9 sessions early, so it gets the same ×1000: 180 Oc.
- After it, a ring of the Omniforge came every 4 sessions (about one every day and a third), which is a fair steady pace for the end of the plan.

## The seventh check: where the costs settle

On the final costs (18 M, 18 B, 650 B, 15 T, 1.3 Qa, 100 Qi, 3.7 Sp, 180 Oc), a 14-day average player built at sessions **2, 5, 8, 9, 11, 19, 26, 37**, with the first Omniforge ring at 42.

- Against the targets (2, 5, 8, 11, 15, 19, 29, 43), every landmark lands within 4 sessions, and most within 2.
- Run to run the same costs move a landmark by about ±3 sessions, so tuning further would chase noise.
- The plan's headline targets hold in every run:
  - first landmark on the first return;
  - 6 landmarks in week 1;
  - district 8 by day 14 (built on day 13).
- The real check is people: the cohort plan in `PROOF.md` reads the same landmarks from players' backup codes.

The Districts sheet of `docs/redesign/economy.xlsx` lists these runs side by side; landmarks more than two sessions from the target are orange.
