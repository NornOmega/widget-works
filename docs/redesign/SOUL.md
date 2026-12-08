# Widget Works: soul

The art bible made the game consistent. Consistent isn't the same as having character. This pass gives the game an authored identity and real game feel, starting from raw recordings rather than summaries.

## 1. Direction

**Whose world this is.** A small family widget works on a rainy night, kept going by a grandmother who believes in you, where every machine you build is a little character that joins the floor.

### Mood board (physical things, not other games)

Photos couldn't be fetched from here, so the board is written down. Each line is what we take from it.

| Reference | What we take |
|---|---|
| Brass odometers and mechanical counters | The coin counter is a row of rolling brass digits, not a number in a pill |
| Walnut workbenches, worn at the edges | Panels are wood and paper, with drawn ink outlines; no CSS gradients |
| Enamel shop signs | Flat, bold colour with a thick dark outline, and a single shine stroke |
| Tin wind-up toys | Machines are chunky, with faces; they bob and clunk |
| Old toy-factory photos at night | A dark warm room, lamp pools, lit windows, rain outside |
| Luggage tags and parcel paper | Goals and orders hang on paper tags, slightly rotated |
| Hand-lettered price cards | One card says what to build next, with a short line of voice |

Colours stay inside the art bible's 38: wall `#3a2418`, night `#0b1030`, window light `#ffd36a`, brass `#e3b45c`, paper `#fbf3df`, ink `#2a1608`, stamp red `#d0432a`.

### The target frame

![Key art](keyart.jpg)

Drawn as code (`tools/design/keyart.py`) so every shape can move into the game. What it changes from the current screen:
- The factory is the screen: about two-thirds of the height instead of 15%.
- The intro's night, rain and lamplight carry into play.
- Unbuilt machines sit under dust sheets with a tag, instead of "?" slots.
- The shop becomes one card: the next thing to build, its price and one line of character. Everything else goes in a drawer ("All machines").
- Mabel talks from the corner in her own handwriting-style type.
- Tapping Stamp makes the machines react ("THUNK!"); widgets ride the belt into a crate pile that grows.

### Shape language

| Who | Shapes | Why |
|---|---|---|
| Us (the player's Works, Mabel, Stamp) | Round, soft corners, chunky, warm | Friendly, safe, home |
| Machines | Boxy bodies with round eyes and a smile | Sturdy and loyal; a face makes each one a character |
| Rivals (Graves and co.) | Spiky, angular, tall and thin, cold colours | You read "opponent" before reading a word |

### Greyscale check

![Colour and greyscale](keyart_grey.jpg)

In grey, the frame still reads in three layers: dark wall and windows (value ~60), mid-tone machines (~105), and light controls (Stamp label, counter and card, ~230). The things you press are the brightest things on screen; the room is the darkest.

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

## 6. Game feel (first fix)

The Stamp now:
- answers on the frame your finger lands (pointerdown), not when you lift it;
- sends a small wave across the floor so every machine you own bobs, nearest first;
- no longer runs the whole interface refresh before it can paint. The frame loop does that within 60 ms instead.

| | Before | After |
|---|---|---|
| Stamp reacts | 94 ms | 57 ms (includes the capture's own delay) |
| Missed frames after a tap | 127–211 ms hitch | none (one 33 ms frame) |
| Factory reacts | never | wave, 20–200 ms |

![One tap after the fix](feel_tap_after.jpg)

With reduced motion, the tap still pays and counts, with no ring and no wave.

## 3. Tells removed so far

- **Combo counter:** gone. It was the loudest thing on screen. The heat multiplier already shows how hot your tapping is; "COMBO 25!" still pops as a reward.
- **Banner over the goal:** big announcements now sit on their own dark plate with a brass rim, so they can't lay text over other text.
- **Pip's waiting step:** a tutorial step that waits for you to save up folds down to a small chip after six seconds, showing progress (e.g. "The Stamp Press 10 / 33"), and sits over the news ticker instead of the factory. Tap it to open it again. From another tab, it brings you back to the factory.
