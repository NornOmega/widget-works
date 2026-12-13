# Familiarity policy

A question is only fun if players recognise all three cards and have *some* sense of when
each happened. This policy decides which events are familiar enough. Like POLICY.md, it is
implemented twice: in `pipeline/build_events.py`, and again in `checker/check_bank.py`,
which fails the build if any card is below its question's tier.

## Signal

**English Wikipedia readers per day**: the median day of a month, from Wikimedia's public
pageview dump (all access types, human traffic only). The median ignores one-off spikes such
as a death in the news or an anniversary.

Two months a year apart (November 2025 and November 2026), combined by their **geometric
mean**, after scaling the later month up by Wikipedia's overall fall in readers (about a fifth).
One month alone let that month's new films pass as household names: a film people read about
only while it is new loses most of its score, while lasting fame keeps its level. (The lower of
the two months was tried too: it also pushed steady names such as NATO's founding below a floor.)

Three corrections on top:

* **Recent releases** (a release, premiere, publication, launch, opening or founding in the last
  five years) need up to 4× the readers: people look up what they just streamed. Only the hits
  stay Classic (Oppenheimer, Wicked, the Eras Tour).
* **South Asian films, TV and anything described as Indian, Pakistani or Bangladeshi** need
  2.5× the readers, unless on the core Vital Articles lists (levels 1–4). English Wikipedia's
  large Indian readership made My Name Is Khan and Indian political parties look famous.
  The films come from Wikidata's country of origin (`pipeline/fetch_regional.py`).
* **No airports.** When an airport opened is not something players can know.

Rejected signals:

* *Number of language editions* (sitelinks), used in the first build. It measures whether a
  topic matters somewhere, not whether English-speaking players know it, and bot-created
  articles inflate it (star clusters, minor planets). It produced Mikhail Tal, the Aceh
  Sultanate and Jugurtha.
* *Being on Wikipedia's Vital Articles list.* The list is about importance, not
  recognition, and is mostly biographies.

## Knowing the thing is not knowing when

Readers measure whether people know the *thing*. A card also needs them to have a rough
sense of *when*. Most people know Brad Pitt but not his birth year, and know Karachi but not
when it was founded. So some kinds of card must clear a higher bar:

| Card | Readership needed, relative to a plain event |
|---|---|
| Birth of … | 6× |
| Death of … | 3× |
| Founding of …, Dissolution of … a country, state or city | 10× |
| Founding of …, Dissolution of … an organisation | 3× |
| Discovery of … | 2× |
| Creation, Publication, Release, Premiere of … | 1.5× |
| Events themselves, Start/End of, Construction, Opening, Launch, Invention | 1× |

These multipliers are a starting judgement. The playtest will measure each card type's
recognition rate and replace them.

## Category balance

Every card has a category, and the generator draws partners by category in fixed proportions
rather than in proportion to how many cards each category has (there are far more films than
famous bridges):

| Category | Share of draws |
|---|---|
| World events (battles, wars, revolutions, treaties…) | 30% |
| Films, TV, music, games | 15% |
| Books, art and other works | 12% |
| Buildings and landmarks | 12% |
| Disasters | 10% |
| Science, inventions, space | 8% |
| People (births before 1900, famous deaths) | 8% |
| States, cities, organisations | 5% |

When a category has nothing near the year wanted, the draw falls back to any category.

## Era balance

Famous old events are rarer than famous modern ones, but questions that span eras are the
heart of the game. The generator gives anchors before 1500 three times the attempts and
reuse allowance, and 1500–1900 one and a half times.

## Tiers

After the bar, a card's familiarity is `readers per day ÷ multiplier`.

| Tier | Floor (adjusted readers/day) | Meant for |
|---|---|---|
| Classic | 1,500 | everyone at a party; the default deck |
| Buff | 800 | Hard and Insane; deeper cuts a history or film buff knows |

Anything below the Buff floor is not in the game at all. The Buff floor was 600; between 600
and 800 sat too much that even buffs do not know (the Battle of Shanghai, the Finalissima, the
SEA Games). A title containing a slur is never a card, however well read. Single items are
excluded by hand in `data/editorial/blocklist.tsv`.

## Topics

Each card has a topic (`pipeline/topics.py`): Film & TV, Music, Books & art, War & conflict,
Politics & power, Science & tech, Places, Sports, or none. A question belongs to a topic when
**all three cards** are in it: the prompt and both answers. Beyond the mixed bank, `generate.py`
builds themed questions for every topic from that topic's cards alone.
No question shows two cards with the same name (two different "Super League"s).

A question's tier is the tier of its *least* familiar card. Classic questions are built only
from Classic cards.

## People

* At most **one** person card (a birth or a death) per question.
* **No celebrity birthdays:** a birth is a card only for people born before 1900 (Mozart,
  Napoleon, Einstein). Deaths of famous people remain, since many are historical events
  (Marilyn Monroe, Mao Zedong), subject to the 3× bar.
* People are 8% of draws (see category balance).

Calibration (November 2025 readers/day, plain events): just above the Classic floor sit the
Great Fire of London, the October Revolution and the French invasion of Russia; just below,
the Battle of Shiloh and the Irish Civil War.

## Content

This is a party game.

* **Nothing mentioning Gaza**, in a card's title, label or description. Enforced by the
  builder, by a canary check, and independently by the checker.
* **Deliberate violence after 1975** (massacres, shootings, terrorist attacks, genocides,
  persecutions, murders, assassinations, hijackings) is excluded, by class and by title.
* **Wars and conflicts begun after 2001**, which are ongoing or contested, are excluded.
* **Accidents and natural disasters** are famous history and stay (Titanic, Chernobyl,
  Challenger, the 2004 tsunami), except those from 2016 onward. Individual items can be removed with a reason in
`data/editorial/blocklist.tsv`. Earlier atrocities that are
core history (the Holocaust, the Nanjing Massacre) remain; whether to keep them in the default
deck is a product decision.
