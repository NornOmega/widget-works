# Cold-read checklist

Hand this to a writer who has never seen Widget Works. They read the story text cold, in reading order, from `STORY-BEFORE-AFTER.md` (the "After" column), without playing the game first. A cold read catches what the people who wrote it can no longer see.

Give them about 45 minutes. Ask them to mark every line they stumble on, with no fixing, then answer the questions below. Each answer should be a line or two, with the screen number from the before/after document.

## While reading

- [ ] Mark any sentence you had to read twice.
- [ ] Mark any word a ten-year-old wouldn't know (the game is for everyone).
- [ ] Mark any line that sounds like a rulebook rather than a person ("Orders +50%" in a button is fine; in a letter it isn't).
- [ ] Mark anywhere a character sounds like someone else. Cover the name: can you still tell who's talking?
  - Pip: short, breathless, "Boss!", biscuits.
  - Mabel: warm and dry, "my dear", a sting in the last line.
  - Odette: polite, a little flustered, tea, says the honest thing then apologises.
  - Graves: clipped and courteous, ledger words ("noted", "owed"), signs "S.G."
- [ ] Mark any joke that didn't land, and any that did.

## After reading

1. **Who wants what?** For Pip, Mabel, Odette and Graves: what does each one want? If you can't say, which letter should have told you?
2. **Why does Graves want the Works?** (He wants the building, not the widgets. Is that clear by his first letter? Is it a good enough reason?)
3. **Where did you want to stop reading?** Name the screen.
4. **Where did you want to read the next one straight away?** Name the screen. That's a hook that works.
5. **Do the twists play fair?** For each one (the shared past, the "M" payments, the Omniforge, the warm still, Mabel alive, Mabel switched it off): was it hinted at before it landed? Does it change how you read anything earlier?
6. **Do the choices feel like choices?** For each decision: did you want to pick more than one option? Is any option obviously "right"?
7. **Does Graves feel like he's reacting to you?** Read his notes after the letters. Would they still make sense if the player had done something else?
8. **Repeats.** Did any line, joke or idea come up twice?
9. **Tone.** Anywhere it gets too dark for "fun and whimsical", or too silly to care about?
10. **The ending.** Does it pay off the first letter?

## Rules to check against

- No screen over 77 words (20 seconds at 230 words a minute). `node tools/sim/story.js` counts every window as it's drawn.
- Every letter ends on a line that makes you want the next one, or the strip line ("Tomorrow's post: …") does.
- No letter asks the player to do something they already did, or something the game doesn't reward yet.
- Nothing bad ever happens to the player while they're away, in the story or out of it.

## What to send back

The marked-up text, the ten answers, and the three lines you'd rewrite first.
