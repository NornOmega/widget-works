# Widget Works: soul

The art bible made the game consistent. Consistent isn't the same as having character. This pass gives the game an authored identity and real game feel, starting from raw recordings rather than summaries.

## 2. Raw material (recorded before anything changed)

Tools, all in `tools/design/`:
- `record.js`: a newcomer bot plays the first minutes on a phone-sized screen, recorded as real-time video. It reads windows, presses "Got it", taps Stamp, and buys what it can afford.
- `feelcap.js`: every painted frame of one tap, one buy and one landmark, with timestamps.
- `audit.js`: counts what is on each screen from the live page.

### The first ten minutes (one frame every 20 s)

![First ten minutes](raw_first10.jpg)

1. **The factory is a strip.**
   - On the first screen, the place you're building takes about 15% of the height: one small machine and a row of "?" slots.
   - The other 85% is a goal card, a counter, a shop list and a tab bar.
   - You read the game instead of looking at it.
2. **The tour covers the factory.**
   - Pip's step 5 ("Save up for a Stamp Press") waits for an action, and sits over the counter and the factory the whole time.
   - In the recording that was nine minutes, after the bot wandered into the Collection tab, where the card gives no way back.
3. **The loudest thing on screen is a combo number.** "×59 combo" in large red outshouts the factory, the counter and the goal.
4. **The opening story is lovely and then gone.** The night train, the rain, the lit window: the intro has the strongest mood in the game, and none of it carries into play. Play is a lit, flat, brown dashboard; the intro is night, weather and lamplight.

### One tap, frame by frame (60 fps)

| Time after the tap | What changes |
|---|---|
| 0–77 ms | nothing |
| 94 ms | Stamp turns gold |
| 127–211 ms | no frame painted (a hitch) |
| 211 ms | "+26" appears |
| 260–480 ms | coins fly toward the counter |
| ~277 ms | the goal ticks 1/40 |
| ever | nothing in the factory reacts |

![One tap, frame by frame](raw_tap_frames.jpg)

Why: every tap runs the whole interface refresh (shop, upgrades, orders, trophies, lab, collection, links, trade) before the browser can paint.
A tap should answer on the next frame (under 17 ms), and the factory should move when you tap.

The landmark capture found a second problem: the "Grand reopening!" banner lays its text over the goal card's text, so both are unreadable.

### What each screen holds (iPhone 13, mid-game save)

| View | Words | Numbers | Things to press | Text styles | Drawn images | CSS gradients | Pills | Decorations |
|---|---|---|---|---|---|---|---|---|
| Main (Build) | 73 | 38 | 24 | 13 | 0 | 13 | 14 | 13 |
| Boost | 77 | 20 | 15 | 12 | 0 | 11 | 9 | 8 |
| Rivals | 69 | 12 | 14 | 12 | 0 | 11 | 12 | 9 |
| Collection | 69 | 16 | 14 | 12 | 0 | 11 | 10 | 9 |
| Districts | 46 | 14 | 14 | 12 | 0 | 11 | 10 | 8 |
| Machine card | 89 | 37 | 6 | 9 | 0 | 4 | 1 | 0 |
| Journal | 57 | 7 | 3 | 4 | 0 | 0 | 1 | 5 |

**No screen has a single drawn image.**
- Every surface is a CSS gradient, a ring or a pill.
- Every icon is a stroke icon drawn in code.
- The only drawn art is the machines on the canvas, and they're small.

### The genre side by side

Recording a well-loved idle game here was blocked: the network allows only a few hosts, and the game's site refused automated visits. So this comparison is a five-minute job on a phone, in `PROOF.md`: screen-record the first tap, first buy and first big milestone in 2–3 idle games you like, and in ours, then step through them frame by frame.
