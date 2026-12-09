# Familiarity policy

A question is only fun if players recognise all three cards and have *some* sense of when
each happened. This policy decides which events are familiar enough. Like POLICY.md, it is
implemented twice: in `pipeline/build_events.py`, and again in `checker/check_bank.py`,
which fails the build if any card is below its question's tier.

## Signal

**English Wikipedia readers per day**: the median day of a month, from Wikimedia's public
pageview dump (all access types, human traffic only). The median ignores one-off spikes such
as a death in the news or an anniversary.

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
| Creation, Publication, Release, Premiere, Opening of … | 1.5× |
| Events themselves, Start/End of, Construction, Launch, Invention | 1× |

These multipliers are a starting judgement. The playtest will measure each card type's
recognition rate and replace them.

## Era balance

Famous old events are rarer than famous modern ones, but questions that span eras are the
heart of the game. The generator gives anchors before 1500 three times the attempts and
reuse allowance, and 1500–1900 one and a half times.

## Tiers

After the bar, a card's familiarity is `readers per day ÷ multiplier`.

| Tier | Floor (adjusted readers/day) | Meant for |
|---|---|---|
| Classic | 1,500 | everyone at a party; the default deck |
| Buff | 600 | people who like history |
| Scholar | 250 | opt-in hard mode |

A question's tier is the tier of its *least* familiar card. Classic questions are built only
from Classic cards.

## People

* At most **one** person card (a birth or a death) per question.
* **No celebrity birthdays:** a birth is a card only for people born before 1900 (Mozart,
  Napoleon, Einstein). Deaths of famous people remain, since many are historical events
  (Marilyn Monroe, Mao Zedong), subject to the 3× bar.
* Partners and anchors are people 12% of the time; the rest are events, works, buildings,
  inventions and states.

Calibration (November 2025 readers/day, plain events): just above the Classic floor sit the
Great Fire of London, the October Revolution and the French invasion of Russia; just below,
the Battle of Shiloh and the Irish Civil War.

## Content

This is a party game. Massacres, shootings, terrorist attacks, genocides, persecutions,
murders, assassinations, hijackings, air disasters and similar events after 1975 are
excluded, by class and by title; so are wars and conflicts begun after 2001, which are
ongoing or contested. Individual items can be removed with a reason in
`data/editorial/blocklist.tsv`. Earlier atrocities that are
core history (the Holocaust, the Nanjing Massacre) remain; whether to keep them in the default
deck is a product decision.
