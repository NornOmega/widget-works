# Widget Works: pull

What brings a player back, measured. The rule above all others: **being away never costs anything.** Every hook below either pays more for coming back or simply waits.

## The loop map

Three loops, each feeding the next. A player should feel all three by the end of their first day.

| Loop | Length | You do | You get | It feeds |
|---|---|---|---|---|
| **Stamp** | seconds | tap the Stamp, buy a machine, deliver an order | widgets, a new machine on the floor, a sound | the shop: the next machine is always close |
| **Session** | 8–12 min | finish a mission set, beat a rival's dare, read a chapter, set research | a chapter letter, a relic, a rarity roll, a win streak | the district: each session moves the landmark bar |
| **District** | 1–4 days | build the landmark, retool to the next district | patents (×1.5 for good), a new road, a new chapter, new machines | the stamp loop again, faster, in a new place |

**Away** sits between sessions. Machines keep stamping (about half of steady output, up to 8 hours). The Welcome back window counts it up and lists what is waiting.

## The first-time funnel

Each step has a target in minutes of play, read from the event log by `tools/sim/funnel.py`. The share is what we want to see in a real cohort. If fewer reach a step, the step before it is where to look.

| Step | Target time | Target share |
|---|---|---|
| first stamp | 0.2 min | 98% |
| first machine bought | 1 min | 95% |
| faction chosen | 3 min | 85% |
| first order delivered | 5 min | 75% |
| chapter 1 finished | 8 min | 70% |
| second machine type | 6 min | 70% |
| came back (session 2) | next day at the latest | 45% |
| first landmark built | first return | 40% |
| chapter 3 finished | day 2 | 30% |
| second landmark | day 2–3 | 25% |

Return targets for the cohort: **day 2 ≥ 35%, day 7 ≥ 15%** (players whose log reaches that day).

## Appointment hooks

Each one gives a reason to come back. None punishes absence.

| Hook | When | What waits | If you don't come |
|---|---|---|---|
| Away pay | any gap | up to 8 h of output, counted up in Welcome back; a spin can double it | the pay stops growing at 8 h; nothing is lost |
| Landmark | when its cost is reached, often during a gap | "Landmark ready" in Welcome back | it waits, built or not |
| Research | 10 min to hours | "Research finished" | it waits |
| Daily gift | once per calendar day | a 7-step gift track | the track **counts gifts claimed, not days in a row**; a missed day just means the next gift comes later |
| Free spins | earned in play | "N free spins waiting" | they keep |
| Rival dares | after a breather in play | a dare card | a dare that runs out while you're away is called off and **your win streak is kept** |
| Story | each chapter | the next letter, on your next session | it waits |

Things we cut or will not add: login streaks that reset, energy that caps play, crops that wither, rivals who steal while you're gone, timers that expire unseen.

## Windows

Windows the game opens by itself (letters, relics, notes) wait for a **40-second breather** after any window closes. Banners never cover a window, and toasts queue one at a time.

Simulated first session, before and after: **20 windows → 16**, and the first four minutes went from 17 back to back to a steady spread from 0.7 to 6.5 minutes.
Since then, Curios always arrive as a note at the top, and Heirlooms do until chapter 3; only rarer relics open the full reveal. Journal reopens and chapter letters are the windows left to thin.

## The event log

The save carries a per-second event log, so a backup code (Settings → Backup) is enough to see what a player did. Nothing leaves the device unless the player sends their code.

- Entry: `<seconds since the factory was born, base 36><code><detail>`.
- Codes:
  - `S` session start (detail: seconds away) and `E` session end;
  - `T` stamps in that second;
  - `B` machine bought (`index x count`);
  - `R` landmark built (district);
  - `C` chapter finished;
  - `U` feature unlocked;
  - `F` faction chosen;
  - `O` order delivered;
  - `W` window opened and `V` tab viewed.
- Size: the first 1,500 entries are kept for good (the first-time funnel); after that the latest 4,500 roll. It stays through retools.
- Reading it: run `python3 tools/sim/funnel.py codes.txt`, with one code per line. It prints the funnel, day-2 and day-7 return, session lengths, and the most opened windows and tabs.
