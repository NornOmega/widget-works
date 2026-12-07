# Widget Works: design pillar and cut list

Step 1 of the redesign. Nothing is built until this page is agreed.

## The pillar

**Fantasy.** You inherit a dead factory in a dark valley, and you bring the whole town back to life, one machine and one street at a time.

**Core loop, in one sentence.** Stamp and buy machines until the Works can build this district's landmark, then retool to rebuild the Works bigger and open the next district of town, which changes how you play.

**Every minute should give one of three feelings:**

1. **Momentum.** Something is always about to pop: the next machine, the next ×2, the next order. You can see it coming.
2. **A living place.** The factory and the town visibly change because of you. Every return shows something new on screen, not only bigger numbers.
3. **My Works.** It looks and runs the way I chose: my flag, my crew, my story choices.

Any feature that gives none of the three, or gives one already given elsewhere, is cut or merged.

## The evidence

**Retool pacing.** The simulated average player's first 52 retools, from the real game (`tools/sim/retool.py`):

| | Day 0–1 | Day 3 | Day 5–8 |
|---|---|---|---|
| Run length (time between retools) | 9–15 min | 4–9 min | **1–5 min** |
| Retools so far | 3 | 15 | **54 by day 8** |

From day 4 a retool is a button pressed every few minutes, not a new start. The lazy player is slower but has the same shape: 3 retools in 14 days, with the second run needing only 35% of its length to catch up. Why it runs away:

- Patents come from lifetime widgets (`(life/1e8)^0.2`, each worth +10% to everything).
- Most other multipliers (wonders, mastery, rarities kept, blueprints) carry across retools.
- Each run therefore earns more lifetime, which buys more patents, which shortens the next run.
- No goal decides when a run is "done". The retool button simply lights up whenever the multiplier reaches ×2.

**Clutter.** The day-14 save on a phone, main screen (`now_day14_phone.png`):

- 30 tappable things, 66 separate text blocks, 170 words.
- 27 text size and weight combinations, 36 colours, 9 corner radii, 29 different shadows.
- The factory, which is the fantasy, is fully covered by a rival's dare.
- Two goal bars compete (chapter and mission). An "Order missed" toast overlaps a shop row. The level bar is empty.

**Systems.** 35 separate systems, each with its own screen, counter, badge or popup. A new player meets 20 unlocks. A professional idle game of this size usually runs on 10–15.

## Every system: keep, merge or cut

| # | System | Today | Decision | Why |
|---|---|---|---|---|
| 1 | Stamp button, heat, crits, combo, frenzy | 5 counters on one button | **Keep, merge** into one heat meter (crits and combos feed it) | Momentum; 5 readouts for one tap is noise |
| 2 | Stamp Rush | Timed tapping minigame | **Merge** into Fever | Two timed tap-bursts do the same job |
| 3 | 50 machines, ×2 milestones, tiers | Core | **Keep** | The heart of momentum |
| 4 | Machine roles | Its own button and screen | **Keep**, shown on the machine; remove the button | Visible, no extra screen |
| 5 | Buy ×1/×10/Max, Auto-buy | | **Keep** | |
| 6 | Upgrade cards | | **Keep** | |
| 7 | Variety bonus | A label under the shop | **Cut** as a separate number (folded into milestones) | Invisible maths |
| 8 | Levels (XP bar) | Gates unlocks | **Cut**; unlocks move to districts and chapters | A second progress bar that means nothing; empty on screen |
| 9 | Missions (goal bar) | Above the shop | **Merge** with chapter goals into one goal strip | Two goal bars |
| 10 | Today quests, daily gifts, Bright ideas, prize wheel and spins | 4 places, 2 currencies of "free stuff" | **Merge** into one *Today* card: 3 goals and a daily gift; ideas and spins become its rewards | One place for "what's free today" |
| 11 | Orders | | **Keep** | Momentum, and an appointment |
| 12 | Trade (nations, markets) | Own tab | **Merge** into Orders (orders come from ships, Docks district) | Same verb as orders |
| 13 | Bonus crates on the belt | | **Keep** | Physical and alive |
| 14 | Fever | | **Keep** | |
| 15 | Overdrive (the one rewarded ad) | | **Keep** | Only ad, always optional |
| 16 | Machine moments | Tap a machine for a bonus | **Keep** | Makes the factory alive and touchable |
| 17 | Rarities and shards | Rarity rolls, a shard currency | **Keep** rarities; **merge** shards into Collection | |
| 18 | Sticker album, trophies, Collection tab | 3 collections | **Merge** into one Collection | One album |
| 19 | 40 factions, faction tree, mastery stars, ally bonus, switch fee | A tree of 40 | **Cut** to 8 factions, no tree; mastery becomes stars on your flag | 40 looks can't each be polished; the tree is a spreadsheet |
| 20 | Faction music | | **Keep** for the 8 | |
| 21 | Rival league, leaderboard, challenges, "rivals fight back", takeovers | 5 rival systems | **Merge** into one *Rivals*: Graves's companies on a ladder, opt-in dares, takeovers from the Rivals district | One rival story instead of five |
| 22 | Research | Its own tree | **Merge** into district plans (below) | Two permanent upgrade trees |
| 23 | Blueprints (cards dealt on retool) | | **Keep**, renamed *district plans*: the retool reward | |
| 24 | Wonders (endgame) | | **Merge**: each district ends with its landmark | The landmark is the run's goal |
| 25 | Links and families | Its own screen | **Cut** | Invisible maths on a separate screen |
| 26 | Zing, back room, the still | | **Keep**, opened by a district | Tied to the story's best choice |
| 27 | Story chapters, decisions, dispatches, Graves notes, journal | | **Keep** as the spine | Just rewritten; it paces the days |
| 28 | Town skyline | Inside the journal | **Keep**, moved onto the main screen above the factory | A living place, visible every session |
| 29 | Intro, Pip's tips | | **Keep**, redrawn to the art bible | |
| 30 | Music, sound, settings, help buttons | 4 round buttons in the top bar | **Merge** into one settings button | |
| 31 | Banners, toasts, popups | 3 channels that overlap | **Merge** into one queue that never covers the factory or the shop | The overlap in the screenshot |
| 32 | Retool and patents | A ×N button that lights up | **Redesign** as districts (below) | The pacing bug |
| 33 | Patents shop / "the road ahead" | | **Merge** into districts | |
| 34 | Pinned story cards on the floor | | **Keep** | Choices you can see |
| 35 | Global leaderboard (online) | | **Keep** inside Rivals | |

The result is 35 systems down to 14 a player can name: Stamp, Machines, Upgrades, Orders, Crates, Fever, Today, Collection, Rivals, Districts, the Back room, Story and town, Factions, Settings.

## Retool becomes districts (the plan for step 2)

Retooling stops being a ×2 button. Each run builds **one district of Hollowmere**, which matches the town on the skyline:

1. **A run's goal is its landmark.** The Works, the Lane, the Market, the Docks, the Back room, the Exchange, the Square, the Omniforge. You can retool once this district's landmark is built, not before, so a run can't be two minutes long.
2. **Every district opens a new way to play**, and its machines and floor look different:
   - **Market:** orders.
   - **Docks:** ships and trade orders.
   - **Back room:** Zing.
   - **Exchange:** rivals fight back and takeovers.
   - **Square:** the town's choices.
   - **Omniforge:** the endgame.

   The unlock ladder moves from levels onto districts.
3. **Patents come from this run, not from lifetime**, with a soft cap. A short run gives few patents, and the multiplier grows a step per district instead of running away.
4. **Targets for step 2** (to be fixed in the spreadsheet, then matched by the simulator within 15%):

| | Target |
|---|---|
| First run | 20–30 min, in the first session (the guaranteed grand reopening stays) |
| Later runs | never under 30 min of active play; 45–120 min from district 3 |
| Catch-up to the previous best | 30–60% of the previous run |
| Retools in week 1 | fast about 8, average about 6, lazy about 3 |
| By day 14 | the average player has reached district 7 of 8 |

Nothing is lost by retooling that a player could feel as a punishment, and nothing happens while away.

## Decisions (agreed)

- Pillar: agreed as written.
- Retool becomes districts: agreed.
- Cuts agreed: levels, Links, five rival systems into one, plus every merge in the table.
- **Factions stay at 40, with the tree, mastery and switch fee.** They are kept and polished under the art bible instead of cut. System count: 15 instead of 14.

## What I asked

1. Agree or change the pillar (fantasy, loop, three feelings).
2. Agree or change the cut list. The big calls are **40 factions down to 8**, **levels gone**, **Links gone**, and **five rival systems into one**.
3. Agree retool becoming districts with a landmark goal per run.

Existing saves keep their progress. Each player is placed in the district that matches their retools so far, and their faction maps to the nearest of the 8.
