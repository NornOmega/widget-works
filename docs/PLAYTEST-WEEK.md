# Widget Works: a one-week playtest

The 15-minute playtest (`PLAYTEST.md`) shows whether a first session works. This one shows whether people **come back**, and whether the game still has something for them on day 7. The simulator plays 14 days on a schedule. Only real people show what schedule they actually keep.

## Who

3 to 5 people who play games on their phone at least now and then. Ideally a mix: one who plays idle games, one who doesn't. They can be the same people as the 15-minute test.

## What to tell them (once, on day 1)

> "Play this the way you'd play any phone game you'd just found: as much or as little as you like. You don't have to play every day. If you stop playing, that's useful too, just tell me when and why. Once a day, or whenever you remember, tap **Collection** at the bottom → **Retool & trophies** → scroll to **Backup** → **Copy backup code**, and send it to me."

Don't remind them to play. Reminders would make the "do they come back" answer meaningless.

The code holds their factory, plus a short log of when each session started and how long it lasted. It also holds any name they typed into the game (their factory or league name), but nothing about their phone or who they are. Tell them that.

## What they send

| When | What |
|---|---|
| Every day they play | The backup code (one message) |
| Any time | Anything that annoyed, confused or delighted them, in a sentence |
| Day 3 and day 7 | Answers to the questions below |

## Reading the codes

Put one line per tester in a text file, the tester's name, a space, then the code:

```
alex WW1.eyJjIjo…
sam WW1.eyJjIjo…
```

Then run:

```bash
python3 tools/sim/stats.py codes.txt docs/sim/days_fast.json docs/sim/days_avg.json docs/sim/days_lazy.json
```

For each tester it prints:

- sessions a day, minutes a session, hours between sessions, days with play, day by day
- level, machine types, retools, chapter, faction and factions open, the Zing choice
- research, links, trade routes, missions and orders, daily gifts, wheel spins
- where the simulated fast, average and lazy players were after the same number of days

## What to look for

| Question | Where to look | Healthy | Worry |
|---|---|---|---|
| Do they come back? | days with play | 5 or more of 7 | gone by day 3 |
| Is the session length natural? | minutes a session | 5–15 | under 3 (nothing to do) or over 30 every time (can't stop) |
| Is the simulator's schedule right? | sessions a day, hours between | close to one of the three players | far off: retune `days.js` to match them |
| Do they retool? | retools | at least 1 by day 2 | 0 by day 4: the retool isn't understood |
| Are they still finding new things? | chapter, machine types, factions open | still rising on day 7 | flat from day 4 |
| Is anything ignored? | research, links, routes, Zing | each used at least once | a 0 means that feature is invisible or not worth it |
| Did a missed day hurt? | days with play, their notes | no complaint | "I missed a day and lost…" anything |

## Questions on day 3 and day 7

Ask these in a message and keep their exact words:

1. "When did you last open it, and why then?"
2. "What were you hoping to do or get the last time you opened it?"
3. "Was there a time you opened it and found nothing worth doing?"
4. "Is there anything you're waiting for in the game right now?"
5. "Has it ever felt like a chore? When?"
6. (day 7) "Will you keep playing? Why or why not?"

## It passes when

- at least 3 of 5 play on 5 or more of the 7 days
- nobody describes a session with nothing worth doing more than once
- nobody reports losing anything by being away
- each tester's numbers sit within the range of the simulated players for the same day. If they don't, the simulator is wrong, and its schedule gets fixed before the next round of tuning.
