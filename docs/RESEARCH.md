# Why players quit idle games, and what Widget Works does about it

## Where this comes from

The plan was to read a few hundred negative Steam reviews directly. This session's network blocks Steam, Reddit and Metacritic, and the environment change to allow them was refused. So the material is what a web search returns:

- quotes from Steam reviews and discussions, itch.io comments and app-store reviews
- one Reddit thread, read through a mirror
- a few design blogs, marked as such below

That gives about 60 player complaints across roughly 25 games. It is a sample, not a count. The ranking below is by how often a theme came up and how strongly players put it. To redo this properly, allow `store.steampowered.com` in the environment and run the review collection again.

Quotes are as they appeared in the search results.

## The top 10 complaints

| # | Complaint | What players said | Widget Works | Evidence | Done |
|---|---|---|---|---|---|
| 1 | **The early game drags** | "the early game is such a drag" (itch.io) · "early game is way too slow" (itch.io) · "the game wants you to check back every 30 minutes" (r/incremental_games) | Had it. Before: the faction choice came at 5:28, the longest empty stretch was 174 s in the first 10 minutes, and Zing came after a retool. | Simulator: faction choice at 0:57, nothing-new gaps ≤ 90 s, Zing at 8:18, every core mechanic by 18:26 | New unlock ladder (`tools/sim/TARGETS.md` T9–T11) |
| 2 | **Too many mechanics and menus at once** | "throwing way too many mechanics at the player before they can even wrap their head around … the UI" (Galaxy Idle Clicker) · "a bit overwhelming with all the menus right off the bat" (Idle Evolution) · "way too many menus clustered in too small a space" (Idlescape) | At risk, because faster unlocks make it worse. Also found: three story letters within 3 seconds when chapters were already complete. | Exactly one new mechanic every 90 s (T11). Each one used within 60 s of opening (T12). Chapter letters now at least 60 s apart. | Merged the small things into their parent (ideas into Rewards, challenges into the League, Collection into Rarities). "Show me" now lights up the button to press. |
| 3 | **Idling is punished in an idle game** | "why idling is punished in an idle game … locking offline production until way later" (Cookie Clicker discussion) · "progression is only good online" (Underworld Idle) | Doesn't have it. Away earnings work from the first minute: half speed for up to 8 hours, full speed for night-shift machines. Nothing bad happens while away. | Code: `awayCap`, the away earnings in `welcome()` | Nothing needed |
| 4 | **Clicking matters more than idling** | "incredibly clicker-focused, defeating the purpose of the idle part" (Idle Library) · "clicking is far stronger than passive income" | Partly. The average player gets about 35% of income from stamping. A player tapping 6 times a second for 30 minutes gets 93%. | Simulator earnings by source (`eb` in each run) | Left as is, reported. No human taps that fast for that long. |
| 5 | **No real decisions** | "a straight path of clicking the next upgrade with absolutely zero decision making" (r/incremental_games) · "I'd prefer a strategic choice or progression twist" (itch.io) | Doesn't have it. Within 20 minutes a player has chosen a faction, a Zing stance (fire up, brick up or sell) and bright-idea cards, plus story decisions with lasting effects. | Simulator windows log | Zing's choice now comes at 8 minutes, not after a retool |
| 6 | **Prestige feels like punishment, or shows nothing new** | "after first reset you've already seen everything in the game" (Idle Deepcore) · "a prestige system should make the next reset worthwhile" · "exclamation marks for everything every time I rebirth" (Idle Reincarnator) | Had a risk. Moving Zing, Links and Trade into the first run left the retool opening nothing new. | After a retool: back to 1% of the old output in 6:50 (about 20 min the first time). 1 attention mark right after a retool, not a screen of them. | Rivals fight back opens with the first retool and Takeovers with the second, so a retool still opens something |
| 7 | **The loop is "wait, press, repeat"** | "waiting for a number to rise and then pressing a button … lost interest after about three rows" (itch.io) · "it starts off enjoyable but quickly becomes a tedious grind" (Castle Clicker) | Mostly fine. | Longest wait with nothing new: 89 s (0–10 min), 176 s (10–30 min) | Next-unlock countdown (last update), story chapters spaced out |
| 8 | **Forced ads, pay-to-win, energy timers** | "having forced ads just feels greedy" (Idle Inventor) · "This is a pay to win game" (Idle Supermarket Tycoon) · "extremely greedy about energy" (Idle City Tycoon) | Doesn't have it. No purchases. Ads are optional and only play when the player asks for a reward. | Code: ads only behind an opt-in button | Nothing needed |
| 9 | **Walls: progress suddenly stops** | "why does progress suddenly slow after area 5" … "should gradually slow down" (Nomad Idle) · "long wait for a progression gate" (Realm Grinder) | Not seen in the first 30 minutes. | Income curves in `docs/sim/curves.png` rise smoothly for all three player types | Watch it in the playtest |
| 10 | **Text-heavy tutorials** | "flooding the screen with three consecutive pages of text tutorials" (design blog, not a review) · the tutorial's details were hard to reach (Idlescape) | Doesn't have it. Each unlock screen is 9–34 words, and extra steps can be skipped. | Word count of every unlock message | Cut the longest one to 29 words |

## Sources

Search results came from these pages:
- [r/incremental_games mirror: small reviews of Android incrementals](https://libredd.it/r/incremental_games/comments/j6rn0o/small_reviews_of_i_think_all_incremental_games/)
- [Realm Grinder negative reviews](https://steamcommunity.com/app/610080/negativereviews/?l=english&browsefilter=toprated) · [Idle Library](https://steamcommunity.com/app/4450610/reviews/?browsefilter=toprated) · [Gridle](https://steamcommunity.com/app/3439430/reviews/?browsefilter=toprated) · [Castle Clicker](https://steamcommunity.com/app/704040/reviews/?browsefilter=toprated) · [Gothic Clicker](https://steamcommunity.com/app/3055250/reviews/?browsefilter=toprated)
- [Galaxy Idle Clicker](https://steamcommunity.com/app/2962810/reviews/?browsefilter=toprated) · [Idle Evolution](https://steamcommunity.com/app/577730/positivereviews/?p=1&browsefilter=toprated) · [Idlescape](https://steamcommunity.com/app/2692420) · [Idle Civilization](https://steamcommunity.com/app/418910/reviews/?browsefilter=toprated)
- [Cookie Clicker discussion on idling](https://steamcommunity.com/app/1454400/discussions/0/3801649759600004600) · [Underworld Idle](https://steamcommunity.com/app/1540960/discussions/0/4588603157854859074) · [Nomad Idle](https://steamcommunity.com/app/3042190/discussions/0/601900862720228255/?ctp=2)
- [Idle Reincarnator](https://steamcommunity.com/app/3779340/reviews/?browsefilter=toprated) · [Idle Deepcore](https://steamcommunity.com/app/4527930/negativereviews/?browsefilter=toprated) · [Revolution Idle](https://steamcommunity.com/app/2763740)
- [Idle Inventor](https://apps.apple.com/app/idle-inventor-factory-tycoon/id1469081721) · [Idle Supermarket Tycoon](https://justuseapp.com/en/app/1442064951/idle-supermarket-tycoon-shop/reviews) · [Idle City Tycoon](https://play.google.com/store/apps/details?id=com.aemobile.games.tycoon.capitalist.idle)
- itch.io comments: [1](https://itch.io/post/2928150) · [2](https://itch.io/post/14629723) · [3](https://itch.io/post/8310332)
- Design blogs (not player reviews): [Common Mistakes in Casual Game Design](https://triclaw.com/blog-casual-mistakes) · [Why Players Quit Games](https://www.thegamebeyond.com/blog/2026/10/19)
