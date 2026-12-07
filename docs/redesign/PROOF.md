# Widget Works: proof from outside

Our own play and simulations can't tell us the game is good. This kit gets that answer from strangers, and says up front which results would mean we were wrong.

The two builds compared everywhere below:
- **Old**: the last build before the redesign.
- **New**: the live build.

Both builds are served side by side for tests (see "Builds").

## 1. Think-aloud sessions (5–8 strangers)

**Who.** People who play phone games at least weekly but have never seen Widget Works. Don't use friends who know the project. Aim for a mix: 3 idle-game players, 3 casual players, 1–2 who rarely play.

**Setup.**
- Their own phone, the new build.
- Screen and voice recorded with consent.
- 25 minutes.
- One moderator, who never helps.

**Script.**
1. "Thanks for helping. We're testing the game, not you; nothing you do is wrong. Please say out loud what you're looking at, what you think it does and what you expect to happen. If you go quiet I'll just say *what are you thinking?*"
2. "Open this link and play however you like. I'll stop you after about 15 minutes."
3. While they play, say only "What are you thinking?" or "What did you expect that to do?" Never point or explain.
4. At 15 minutes ask:
   - "In one sentence, what is this game about?"
   - "What were you trying to do just now?"
   - "What would you do next if you kept playing?"
   - "Was anything confusing or annoying?"
   - "Would you open it again tomorrow? Why or why not?"
5. Ask for their backup code (Settings → Backup) and paste it into the sheet.

**Note each time a player:**
- stops for more than 5 seconds without knowing what to do;
- taps something that isn't a button;
- closes a window without reading it;
- says "oh!" or laughs;
- asks "what's this?"

**Pass:**
- at least 6 of 8 can say what the game is about;
- none are stuck for 30 seconds or more;
- the median player reaches "first order delivered" within 8 minutes (funnel.py on their codes).

## 2. One-week cohort

**Who.** 30+ new players from the community post (section 5), all on the new build.

**How.**
- On day 8, ask everyone for their backup code with one short message: "Paste your code here, it helps us fix the game."
- Run `python3 tools/sim/funnel.py codes.txt`.
- Codes only show players who reply, so also count replies against sign-ups and report both.

**Targets** (from PULL.md):
- day-2 return ≥ 35%;
- day-7 return ≥ 15%;
- the funnel shares in PULL.md.

**Also compare** with the simulator's average player:
- landmarks at sessions 2, 5, 8, 11, 15, 19, 29, 43;
- district 8 by day 14.

If real players build the first landmark later than their second session, district costs are too high for real people.

## 3. Player experience questionnaire (old vs new)

**Instrument.** PENS (Player Experience of Need Satisfaction). Its subscales are competence, autonomy, relatedness, presence and intuitive controls, each item rated 1–7.
- The official item wording belongs to Immersyve and must be licensed before use.
- If the licence isn't practical, use the **Player Experience Inventory (PXI)** instead: it is published openly, with the same 1–7 format, and covers mastery, autonomy, curiosity, immersion, meaning, ease of control, clarity of goals, challenge, feedback and audiovisual appeal.
- Don't invent items. Use one instrument's wording as published.

**How.**
- 20+ people per build, randomly assigned to old or new.
- Each plays 20 minutes, then answers.
- Compare subscale means with a two-sided Mann–Whitney test.

**Pass:**
- New ≥ old on every subscale.
- New clearly higher (p < .05) on competence/mastery, clarity of goals and audiovisual appeal: those are what the redesign set out to fix.

## 4. Blind 5-second test

**What.**
- Six phone screenshots: the new build, the old build, and four well-reviewed idle games, at the same size.
- Remove names and logos. Use store-page screenshots, linked as sources, not copied into the repo.

**How.**
- 30+ people each see one screenshot for 5 seconds, chosen at random.
- Then ask:
  1. "What kind of game is this?"
  2. "What would you tap first?"
  3. "How professional does it look, 1 to 7?"
  4. "Would you download it, 1 to 7?"

**Pass:**
- The new build scores within 0.5 of the genre median on "professional".
- It beats the old build on both scores.
- At least 70% answer question 1 with something like "factory / idle / tapping game".

## 5. Community post

Post in an idle-games forum or subreddit that allows feedback requests. Read its rules first, and post once.

> **Free idle game, no ads you're forced to watch, no purchases: looking for honest first impressions**
>
> I've been making Widget Works, a small idle game about running a toy-widget workshop, building a landmark in each district and taking on rival factories. It runs in the browser: https://nornomega.github.io/widget-works/
>
> Nothing bad happens while you're away, and there's nothing to buy. Ads are optional and only give bonuses.
>
> If you try it, I'd love to know: what confused you, when you got bored, and whether you'd come back tomorrow. After a week, pasting your backup code (Settings → Backup) helps a lot: it holds a log of what you did in the game, and no personal data.

## 6. What would mean we were wrong

Decide these before the results come in. If any comes true, the redesign failed at that point, and we go back to the matching step rather than patching around it.

| Result | Means | Go back to |
|---|---|---|
| Day-2 return < 25% or day-7 < 8% | the pull isn't there | step 3: loops and hooks |
| Median first landmark after session 4 | districts are too slow for real people | step 2: landmark costs |
| Median player at district 5+ by day 3 | still too fast | step 2 |
| 3+ of 8 think-aloud players can't say what the game is about | the pillar isn't coming across | step 1: pillar and cuts |
| New build ≤ old on PENS/PXI competence or clarity | the cuts and rebuild didn't help | steps 1 and 5 |
| "Professional" score more than 1 point below the genre median | the art pass isn't enough | step 5: art bible |
| Players close most windows within 2 s (W followed by the next event in under 2 s) | too many windows | step 3: breather and window budget |

## 7. Gates kept for every build

- **Regression tests**: `tools/sim/t*.js`.
- **Contrast**: `tools/sim/contrast.js`, 0 failures across 40 factions.
- **Lag**: `tools/sim/lag.js` on the day-14 save, within its frame budget.
- **Smoke**: `tools/sim/smoke.js`, with no console errors.

## Builds

**Old** is commit `7fc88da`, the last build before the redesign. **New** is whatever is live.

Don't serve the old build on the same site as the live game: both read the same save from the browser, so the old build would load and overwrite players' real saves.
- Host it at a separate address for the tests.
- Testers start fresh in a private window.
