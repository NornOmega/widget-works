# Nigh: design brief

## The brief I wrote myself

> **Make Nigh feel like a board game someone made by hand, not an app a model generated.**
>
> The tell of generated design is that every choice is the safe average: off-white background,
> one accent colour, soft white cards with blurred shadows, pill buttons, a fashionable
> grotesk, everything in one centred column, motion that only fades. Refuse each of those.
>
> 1. **One concept, carried everywhere: a tabletop game.** Choices are thick tiles with a hard
>    black outline and a solid offset shadow, and pressing one pushes it down into its shadow.
>    Players are pawns. The timeline is the game's track, with pegs. The home screen is the box
>    lid. Nothing is a "card component".
> 2. **Colour with an opinion.** No bone-and-orange. A strong, saturated ground (cobalt) for the
>    box lid; a warm printed paper for playing on. Then flat inks with one meaning each, the same
>    everywhere an answer is shown (pegs, date chips, tapes, list rows, words): **gold is the
>    prompt, green the right answer, red the wrong answer.** Your own pick is an ink tag, never a
>    fourth colour. Nothing is coloured for decoration on an answer screen.
> 3. **Type with a voice.** A fat slab (Ultra) for the name, the years and the scores: it looks
>    like a game box, a scoreboard, a fairground ticket. A genuinely readable text face
>    (Atkinson Hyperlegible Next) for the events, because people read these against a clock.
> 4. **Texture.** A fine paper grain over every surface, so flat colour looks printed, not
>    rendered.
> 5. **Motion that is physical, not decorative.** Things are dealt, dropped, hopped and
>    stamped, with weight and a small overshoot, never a generic fade. Every motion explains
>    something: tiles are dealt to you, your pick is stamped down, pegs hop to where the events
>    sit on the track, the gap is measured out like a tape, the years roll like an odometer.
>    A right answer earns confetti cut from the game's own pieces; a wrong one, a wobble.
> 6. **Copy that sounds like a person.** Short, warm, a little dry. No explanations a player
>    can learn by playing.
>
> Test for every screen: could this screenshot belong to any other app? If yes, it is not done.

## How the brief became the design

### Colour (`public/styles.css`, `:root`)

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f4ead5` | The playing surface, with grain |
| `--ink` | `#1a1612` | Text, every outline, every shadow |
| `--cobalt` | `#2340d9` | The box lid: the home screen's Daily, the countdown |
| `--cream` | `#fff6e3` | Tiles, and text on cobalt |
| `--pin` | `#ff4f2b` | The moment in question, the Play button |
| `--go` | `#16a34a` | Right |
| Answer roles | gold `--role-prompt`, green `--role-right`, red `--role-wrong` | The prompt, the right answer and the wrong answer, on every answer screen |

Role inks fill shapes (pegs, row edges, chips with ink text), so text contrast never depends on
the colour. The answer list runs oldest first, and each row is labelled with its role in words.

### Type

- **Ultra** (OFL): wordmark, years, scores, big numbers.
- **Atkinson Hyperlegible Next** (OFL): everything people read. Bold for the subject of an event,
  regular for what happened.

### Shape

3px ink outlines, solid ink offset shadows, 14px corners. Pressed, a tile moves down into its
shadow, so it reads as pushed in. Players are pawns in their colour.

### Motion

| Moment | Motion |
|---|---|
| Question | The question drops in, then the two tiles are dealt from below with a small tilt that straightens |
| Pick | The tile is stamped down into its shadow; the other slides back and greys |
| Clock | Drains steadily; in the last five seconds it turns red and the number pulses each second |
| Reveal | The verdict stamps in; the track draws left to right; the pegs hop on one by one; the right gap extends like a tape; the years roll like an odometer; the rows, oldest first, take their role colours |
| Right | Confetti cut from the game's pieces, from the verdict |
| Wrong | The verdict wobbles |
| Points | Count up |
| Home | The two pins in the box lid drift toward each other and nearly touch, on a loop; today's squares pop in |
| Daily done | The squares flip over one by one, then confetti for 3 out of 3 |
| Podium | Steps rise, pawns drop onto them, confetti for the winner |

All motion is turned off with the system's reduced-motion setting.

### Time to read

25 seconds for the Daily and for Normal and Hard party games, 20 for Insane; solo runs start at
30/25/20/16 seconds by level and shorten as the run goes on. Speed still earns points.

## Sound

Synthesised in the browser (`public/sound.js`): soft struck bells from one major pentatonic
scale. Locking in: a tap. Right: two rising notes, higher on a streak. 2nd or 3rd: a short
phrase. Winning, a new best or 3 out of 3: a flourish. Wrong answers are silent.

## Content

- **Air disasters**: only those on a short editor's list (`data/editorial/aviation.tsv`), each with
  a hand-written line of context.
- **Player names**: checked on the phone and the server against a list of slurs and hateful terms
  (`server/names.js`), including the usual disguises, without blocking real names and places.
