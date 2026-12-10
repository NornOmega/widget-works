# Nigh: design notes

## The direction: an almanac

Nigh (an old word for "near") is a game about *when* things happened, so it borrows the look of the printed objects people have always used to keep track of time: almanacs, printed calendars, museum labels and the measuring rule. Every screen should feel like a page from a well-made reference book that happens to be playable. It should not feel like an app dashboard.

Three ideas carry the whole design:

1. **Paper and ink.** Warm rag-paper background, near-black ink text, hairline rules instead of boxes and cards.
2. **The red-letter day.** Old calendars printed feast days in red ink (rubrication), which is where "red-letter day" comes from. In every question the anchor event, the date you measure *from*, is set in rubric red. Red means "this is the reference point". It is used for little else, so it stays meaningful.
3. **The ruler.** Time is shown as distance on a rule with tick marks: the countdown, the reveal and the brand mark.

## Palette (`public/styles.css`, `:root`)

| Token | Light | Why |
|---|---|---|
| `--paper` | `#F2ECDF` | Rag paper. Warm, not white: easier on the eyes in a dark room at a party. |
| `--paper-hi` | `#FAF7F0` | A label card pinned to the page (inputs, the podium steps, dialogs). |
| `--ink` | `#1C1812` | Iron-gall ink. Brown-black, not pure black. |
| `--ink-2` / `--muted` | `#463D30` / `#6B6050` | Secondary text and captions. |
| `--rule` / `--rule-strong` | `#D3C6AD` / `#A3927A` | Hairlines; borders that must be seen. |
| `--rubric` | `#A8341C` | Rubrication red: the anchor event, the brand, the clock running out. |
| `--verdigris` | `#1F6A58` | Weathered copper green: correct answers. |

Wrong answers are **not** red. They stay in neutral ink with a cross. Red is already taken by the anchor, and a game night shouldn't flash alarm colours at people for guessing.

Dark mode is a "reading room": walnut-brown paper (`#17140F`) with cream ink. It follows the phone's setting.

**Contrast** (WCAG, measured against `--paper`):

| Token | Light | Dark |
|---|---|---|
| ink | 15.0 : 1 | 14.9 : 1 |
| ink-2 | 9.1 : 1 | 11.2 : 1 |
| muted | 5.2 : 1 | 6.6 : 1 |
| rubric | 5.6 : 1 | 6.0 : 1 |
| verdigris | 5.5 : 1 | 8.7 : 1 |
| text on ink buttons | 15.7 : 1 | 14.9 : 1 |
| text on rubric buttons | 5.9 : 1 | 6.0 : 1 |

Every text colour passes AA (4.5 : 1) in both themes. Correct and wrong are never shown by colour alone: they always carry a check or a cross, plus a word.

## Type

- **Libre Caslon Display** for the big moments: the wordmark, scores, the podium. Caslon is *the* typeface of 18th-century printing, including the first printed Declaration of Independence. It says "history" without being a costume.
- **Libre Caslon Text** for the event names and reading text. Same family, sturdier for small sizes, with a true italic used for asides ("Closer by about 10 years.").
- **Archivo** (variable width and weight) for labels, buttons, numbers in tables and the stamps. It is a grotesque with its roots in late-19th-century newspaper type, so it fits the period. Its wide setting, in tracked capitals, gives the small labels the feel of an almanac running head.

All three are self-hosted from `public/fonts` under the SIL Open Font License. No requests go to a font CDN.

The type scale (`--fs-xs` … `--fs-4xl`) is a modular scale. Event names are deliberately large (`--fs-xl`), because they are the content.

## Tokens

All colours, the type scale, spacing (`--s-1` … `--s-7`), the reading width (`--measure`), the minimum tap size (`--tap: 48px`), the corner radius, rule weights and motion timings live in one `:root` block at the top of `public/styles.css`. Components below that block use only tokens. To change the look, edit that one block.

## Layout

- Mobile first: a single column at most 540px wide, with generous side margins, like a book page.
- From 700px wide the column widens to 640px and the two answer options sit side by side.
- No grid of identical rounded cards. Sections are separated by hairline rules and small-caps running heads with Roman numerals (i · The Daily Challenge, ii With friends, iii Endless), like the sections of an almanac.
- Corners are almost square (3px): printed matter, not app tiles.
- Every button and option is at least 48px tall.
- Keyboard focus is a thick blue outline, a colour no button or text uses, so it is always visible.

## The core interaction

The game asks: *which of these two happened closer in time to the anchor?* There is no free year guess; that is how the game is scored, and it was not changed. The design therefore puts the *distances* on show.

- **The question.** The anchor sits at the top in rubric red with a red rule beside it. The two options are labelled A and B in the margin, like entries in an index. Picking one fills it with ink, like a box you've marked with a pen.
- **The timer is a ruler.** The countdown is a measuring rule with one tick per second. It is used up from the right and turns red in the last seconds. You read time passing as length shrinking.
- **The reveal is a measured drawing.** All three events are placed on a ruled timeline at their real dates: the anchor as a red diamond, the right answer as a green dot, the other as an open ring. Below the line, draughtsman's dimension lines (|←— 13 years —→|) draw out from the anchor to each answer. The shorter one is green. You *see* how close it was, and the gap between the two lines is the margin of the win. A line of italic says it in words ("Closer by about 10 years.").
- **The verdict is a rubber stamp.** "Correct +830", "Not this time" or "Out of time" lands once at a slight angle, like an archivist's stamp. It is the one piece of theatre per round.

## Motion

There are only a few animations, and each one marks a moment:

- the stamp landing on the verdict;
- the dimension lines drawing out from the anchor, then their labels fading in;
- the timer ruler running down.

There is no bouncing, no parallax and no hover zoom. With "reduce motion" switched on in the phone's settings, all of these become instant.

## Sound

The sounds (in `public/sound.js`) are synthesised in the browser, so there are no audio files to download. They are soft struck bells, all from one major pentatonic scale, so any two of them sound pleasant together and nothing clashes or buzzes.

| Moment | Sound |
|---|---|
| Locking in an answer | A quiet tap. |
| Right answer | Two rising notes. A longer streak starts them higher, so a run of right answers climbs. |
| 2nd or 3rd place in a party game | A short four-note phrase. |
| Winning a party game, a new personal best in Endless, or 3 out of 3 in the Daily | A fuller rising flourish that rings out. |

Wrong answers are silent, so nobody gets buzzed in front of their friends. The speaker button in the masthead turns sound off, and the choice is remembered. Audio only starts after the first tap, as browsers require.

## Other screens

- **Home**: an almanac masthead with the dateline, the ruler mark and the tagline. Below it, the three modes as numbered sections; the Daily Challenge sits in a double-ruled plate, like a feature box.
- **Lobby**: the room code is set as four letterpress tiles.
- **Final standings**: a podium of printed steps (the winner's in solid ink) and a one-line headline ("Ada takes the game."). Below it, a ledger strip of statistics and a round-by-round review.
- **Endless final**: the score set large in Caslon. A new best gets a red "New personal best" stamp.
- **Daily done**: three result squares that are easy to share, how everyone else did today as a simple bar chart, and a countdown to the next challenge.
- **Dialogs**: a paper sheet with a flat offset shadow, like a card laid on the page, not a glowing pop-up.
- **App icon**: the ruler with the red anchor diamond and the answer dot above it.

## Content changes made alongside the redesign

- **Air disasters**: Wikipedia has thousands of crash articles, and most are known only to enthusiasts. Air disasters now appear only if they are on a short editor's list (`data/editorial/aviation.tsv`), such as the Hindenburg, Tenerife, the Miracle on the Hudson and MH370. Each comes with a hand-written line of context, for example "Plane carrying a Uruguayan rugby team that crashed high in the Andes; 16 survived 72 days in the snow". The other 123 were dropped. A few wording fixes came along with this (for example, "SS Edmund Fitzgerald sank" instead of "…ended").
- **Player names**: names are checked, on both the phone and the server, against a list of slurs and hateful terms (`server/names.js`). The check catches the usual disguises (leetspeak, look-alike letters, spaces and dots) without blocking real names and places such as Scunthorpe, Niger or Nazish.
