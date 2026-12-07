# Widget Works: art bible

One workshop, built from a small set of parts. Every screen uses only what is on this page.
`tools/design/tokens.py` snaps the stylesheet to these tokens and prints the counts below; run it after any style change.

## The look in one line

**A warm brass-and-walnut workshop around parchment pages.** Dark wood is the frame (top bar, factory, tab bar); parchment is where you read and decide (shop, panels, letters); brass and gold are what you can press or win. Colour beyond that means something: green is money gained, red is a warning or a badge, blue and violet are rarity.

## Palette (38 colours)

| Role | Colours |
|---|---|
| Wood frame, dark to light | `#1a0e05` `#2a170a` `#2b1a0e` `#2e1d10` `#3e2614` `#4a2610` `#4a2e18` `#6e4c2a` |
| Parchment and its text | page `#e6d4ac`, card `#f8eed6`, `#fbf3df` `#f6e6c4` `#f4ead4` `#f3e5c6` `#c9ad82`, muted ink `#7a5c3c` |
| Brass and gold (pressable, prizes) | `#ffcf1f` `#f2c14e` `#e3b45c` `#c58f00` `#b8801c` `#7a4f1c` |
| Copper (the main button) | `#a4552a` `#a82a12` |
| Alert and badges | `#d0432a` `#c0392b` |
| Gain (money, success), dark to bright | `#0c7a4c` `#1f9a5a` `#3ee08f` |
| Rarity and special | sky `#36c5f0`, deep blue `#2a5a7a`, blue `#4f67ea`, violet `#8b5cf6`, pink `#ff5fa2` |
| Night (story scenes) | `#2a2350`, and pale sky `#a8d0e6` for muted text on night |
| Pure | `#ffffff` `#000000` (shadows and scrims, always with alpha) |

Every colour is named on purpose; `tokens.py` keeps exactly these and snaps everything else to the nearest one. Text never loses contrast in the snap: dark text only moves darker, light text only lighter.

Any colour can carry its own transparency (`#0006`, `#ffffff22`); the hue still comes from this list.
**Factions** keep their own tint (`--tint`), mixed into the parchment and wood through `color-mix`, so 40 factions stay 40 looks on one palette.

## Type

Two families, nine sizes.

- **Alfa Slab One**: numbers you earn, titles, buttons that matter. Never for sentences.
- **Barlow**: everything you read. 400 for body, 700 for emphasis, nothing else.

| Size | Use |
|---|---|
| 34 | the widget count |
| 28 | window titles, banners on phones |
| 22 | section heroes, big numbers in cards |
| 18 | card titles, machine names in windows (16 in shop rows, where they share a line with the rarity tag) |
| 16 | body text in letters and windows |
| 14 | body text in panels; buttons |
| 13 | secondary lines under a title |
| 12 | labels, tabs, small print |
| 11 | badges and the tiniest tags only |

Numbers that change use tabular figures so they don't jitter.

## Space

A 4-pixel grid, with 2 and 6 allowed for hairlines and tight chips: **2 4 6 8 12 16 20 24 32 40 48**.
Cards pad 12–16; sections are 24 apart; a tap target is at least 40 tall (44 on the main buttons).

## Shape

| Radius | Use |
|---|---|
| 4 | tags, inputs, bars |
| 8 | small cards, chips with corners |
| 12 | cards and rows |
| 16 | panels and windows |
| pill (99px) | buttons, toggles, badges |
| circle (50%) | the Stamp button, avatars, dots |

## Depth

Three steps, and nothing floats without a reason.

1. **Flat**: rows inside a panel. A 1px line (`--line`), no shadow.
2. **Raised**: cards, chips and buttons a little off the page. `--sh1` on parchment (a warm brown shadow), `--sd1` over the wood and the factory (black).
3. **Lifted**: windows, the open dare card, toasts, menus. `--sh2` on parchment, `--sd2` over wood.

A shadow takes the colour of the ground it falls on, so each step has a warm and a dark version; that is the only reason there are four.
Rings (`inset 0 0 0 2px`), press edges and coloured glows are not depth: a ring marks what is selected, a glow marks a prize.

**Press** is its own recipe: a button sits on a darker copy of itself, `0 4px 0 <darker>`, and moves down 2px when pressed (`0 2px 0`). Brass buttons, the copper button and the Rewards button all press the same way.

## Motion

| Token | Time | Use |
|---|---|---|
| tap | .12s | press feedback, toggles |
| quick | .2s | hover, small state changes |
| move | .3s | panels, tabs, cards sliding |
| moment | .5s | windows opening, counters rolling |
| spring | `cubic-bezier(.3,1.5,.5,1)` | anything that pops (rewards, badges) |
| ease | `cubic-bezier(.2,.8,.2,1)` | everything else that moves |

Celebrations (banners 2.6s, confetti) and ambient loops (belts, lamps, smoke) keep their own timing. **Reduced motion** turns off every loop and pop and keeps fades.

## Icons

One set, drawn in the game (`IC()`): 24×24 grid, 2px round strokes, filled only when "on". Icons sit at 12, 18 or 24px and always next to a word on first use. No emoji in the interface.

## Components

![Component sheet](component_sheet.png)

Cut from the running game by `tools/design/sheet.js` (then `sheet.py` lays it out); rerun after any style change.


| Part | Recipe |
|---|---|
| Main button (`.b.fill`) | pill, Alfa Slab 14, press recipe; copper by default, and each faction gives it its own material (walnut for the Brassbound Guild) |
| Quiet button (`.b`) | parchment pill, 1.5px line, Barlow 700 14 |
| Brass button (shop Buy, tabs on) | brass gradient with wood grain, press recipe |
| Chip (`.chip`) | pill, 40 tall, icon + number |
| Badge (`em`) | red pill, 11 bold white, 2px ring of the background; only for "something new to see" |
| Card (`.lr`, `.nat`, `.fam`) | parchment, radius 12, raised |
| Window (`.mbox`) | parchment, radius 16, lifted, wood frame on story windows |
| Bar | 4–6 tall, radius 4, dark track, colour fill by meaning |
| Toast | wood, 13/14, top of the screen on phones, one at a time |
| Banner | Alfa Slab 28–56, gold on a sunburst, one at a time, never over a window |

## Counts: before and after this pass

From `tools/design/tokens.py www/index.html` (stylesheet only):

| | Before | After |
|---|---|---|
| Colours (with alpha variants) | 308 | 104 (38 hues) |
| Font sizes | 27 | 10 (9 steps + one hero) |
| Corner radii | 28 | 12 (6 tokens + 0 and a few shaped corners) |
| Spacing values (px) | 30 | 16 |
| Easing curves | 6 | 3 |
| Soft drop shadows | 37 | 5 (the four depth tokens and one gold glow) |
| All box-shadow values (rings and press edges included) | 159 | 151 |
| Font weights | 5 | 2 |

## Side by side with the genre

We don't copy other games' screenshots into the repo. For the comparison, open the store pages of well-reviewed idle games next to `tools/sim` phone screenshots of ours, at the same phone size:
- Egg, Inc.
- AdVenture Capitalist
- Idle Miner Tycoon
- Cookie Clicker (mobile)

The blind 5-second test in `PROOF.md` makes the same comparison with strangers.

What to check, screen by screen:

| Check | Them, typically | Us after this pass |
|---|---|---|
| Things you could press on the first screen | 5–8 | Stamp, goal, 4 tabs, rewards, settings: 8 |
| Text sizes on one screen | 3–4 | 4 (34 count, 16 names, 13–14 lines, 12 tabs) |
| Colours that mean something | money, alert, rarity | gain green, alert red, rarity blue/violet |
| Main action | one big button, always in the same place | Stamp, bottom left of the factory |
| Squint test: what stands out | the main number and the main button | the widget count, Stamp and the Buy column (see squint screenshots) |

The "them" column is a heuristic to check against the store pages, not a measurement.

## Squint test

![Squint test, before and after](squint_before_after.png)

The squint test shows each screen in greyscale and blurred, the way an eye sees it at a glance. "Before" is the build before the redesign; "after" is this pass.

- **Rivals**: much calmer. A wall of text became one race bar and one short list.
- **Top half** (count, factory, Stamp, goal): reads well in both, the main number and Stamp first.
- **Shop half**: still flat. Machine names, rates and the Buy column are all the same mid grey, so nothing leads the eye, and that's where the player decides.
  - Names are already dark ink at 16. At 18 they get cut off on a phone ("Hand Cr…"), so size isn't the fix.
  - Done in this pass: the rarity tag (★ Golden) moved off the name line to the end of the progress line, so the name stands alone and long names like "Conveyor Belt" fit. Only one thing per row is bright now: the Buy button when you can afford it.
