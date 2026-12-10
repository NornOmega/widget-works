# Nigh: design notes

## The direction: two moments, almost touching

Nigh is built to be opened every day, so the Daily Challenge is the centre of the home screen and
everything else comes second. The look has one idea, taken from the game itself: moments on a line.
The mark is two dots nearly touching on a line (the moment in question in signal orange, the nearer
one beside it), and the reveal is the same picture at full size: the three moments drop onto the
line, then the two gaps are measured out from the orange one.

What was cut on purpose: decoration that belongs to no idea (double rules, roman numerals, rubber
stamps, small-caps labels), explanations the screen does not need, and a score breakdown after each
answer. If a line of text does not help someone play the next round, it is gone.

## Colour (`public/styles.css`, `:root`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f2efe8` bone | `#121110` | The page |
| `--card` | `#ffffff` | `#1c1a17` | Choices, lists, panels |
| `--ink` | `#16140f` | `#f4f1ea` | Text, the Daily panel, the primary button |
| `--muted` | `#6b675e` (5.0:1) | `#9c968a` | Secondary text |
| `--signal` | `#ff5b1f` | `#ff6a2e` | The moment in question, the Play button, the brand |
| `--signal-ink` | `#c2410c` (5.2:1) | `#ff8a57` | Signal as small text |
| `--good` | `#12805a` (4.9:1) | `#3fc48c` | Right answers and the nearer gap |

Wrong answers are not red: they are plain ink, so missing one in front of friends is not a
punishment. Text on the orange button is ink, not white, for contrast.

## Type

One family, Bricolage Grotesque (self-hosted, OFL), used two ways:

- **Words** at normal width. Event names are bold for the subject and regular for what happened
  ("**Harvard University** was founded"), so the eye lands on the thing to recognise.
- **Figures** (years, scores, the countdown, the wordmark) heavy and condensed, so a year reads at a
  glance from across a table.

## Time to read

A question has three events and two short descriptions, so the clocks are set for reading as well
as thinking: 25 seconds for the Daily, 25 for Normal and Hard party games, 20 for Insane, and
30 to 16 seconds at the start of a solo run depending on its level (it shortens as the run goes on).
Speed still earns points, so quick players are rewarded without slower readers being rushed out.

## Motion

Each screen builds in reading order and then stays still. Text only fades and rises a few pixels;
only dots and numbers spring.

- **Question**: the moment in question appears first, its orange dot pops in, then the two choices
  arrive one after the other.
- **Reveal**: the verdict lands ("Right" with points counting up, or "Not quite" with a small
  shake), the three dots drop onto the line, the right gap draws itself out in green, then the other,
  then the details and standings slide in.
- **Home**: the panels rise in order; today's three result squares pop in one by one.
- Everything turns off with the system's reduced-motion setting.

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

- **Home**: the wordmark and one line ("Which happened nearer in time?"), then the Daily on a dark
  panel: today's three squares, your streak, and one orange Play button. When it is done, the same
  panel shows your score, a Share button and the countdown to the next one. Party and Endless sit
  below on plain cards.
- **Final standings**: a podium (the winner's step in orange), a one-line headline ("Ada takes the
  game."), a strip of statistics and a round-by-round review.
- **Daily done**: the three squares large, how everyone else did, your streak, and Share.
- **App icon and link preview**: the two dots on a line. The icon still reads at 16 pixels.

## Content changes made alongside the redesign

- **Air disasters**: Wikipedia has thousands of crash articles, and most are known only to enthusiasts. Air disasters now appear only if they are on a short editor's list (`data/editorial/aviation.tsv`), such as the Hindenburg, Tenerife, the Miracle on the Hudson and MH370. Each comes with a hand-written line of context, for example "Plane carrying a Uruguayan rugby team that crashed high in the Andes; 16 survived 72 days in the snow". The other 123 were dropped. A few wording fixes came along with this (for example, "SS Edmund Fitzgerald sank" instead of "…ended").
- **Player names**: names are checked, on both the phone and the server, against a list of slurs and hateful terms (`server/names.js`). The check catches the usual disguises (leetspeak, look-alike letters, spaces and dots) without blocking real names and places such as Scunthorpe, Niger or Nazish.
