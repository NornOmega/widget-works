# Widget Works: machine art guide

The prototype is machine #1, the Hand Crank (`sigCrankBack` / `sigCrankFront` in `www/index.html`).
Every other machine follows the same rules before it ships.

## What a machine is made of

| Layer | Who decides it | Notes |
|---|---|---|
| Body outline | Faction | `bodyP`: tank, blob, gem, dome, house and so on. Never changes per machine. |
| Material and pattern | Faction | `matFill` and `deco`: wood grain, leaf, ice, candy stripe, neon grid. |
| Signature part | Machine | One big part that shows what the machine does and changes the outline. |
| Face | Shared | `face()`. Mood shows the work cycle. |
| Rarity | Shared | A coloured rim, a crown and sparkles. Never a colour change of the body. |

## Rules

1. **One signature part per machine, big enough to change the outline.** The Hand Crank has a wheel at 0.8× body height, a hopper wider than the body and an output chute. A part smaller than a quarter of the body is detail, not a signature.
2. **Input and output are visible.** Something goes in at the top and comes out at the side, so the factory reads as a chain of work.
3. **Ink outline.** 3px `#24160c` round the body, signature parts and moving pieces, like a sticker. Inner detail lines are 2px.
4. **Value separation from the wall.** There is a rim light along the top of the body (white at 25% fading to nothing by 18% of the height) and a core shadow along the bottom (black at 22%). The outline does the rest.
5. **Motion follows the work cycle.** Use `m.ph` (0 to 1) for the build-up and `m.slam` for the stamp. The signature part moves; the body squashes. Nothing jitters at rest.
6. **Evolution lives on the signature part.** Stage 1 gets a faction-accent hub, stage 2 an accent rim, stage 3 a doubled part (a second handle). No extra stuck-on mechanisms.
7. **No clutter on the signature side.** Accessories (`acc`, `accFront`) and the old stage mechanisms stay off a v2 machine. The finished widget comes out where the machine says it does.
8. **Faction colours only.** Signature parts use `mix(c,'k',.5)` and `mix(c,'w',.55)` from the machine's own colour, plus the faction accent `KA`. Shared warm accents are wood `#c0763a`, steel `#c9cfd9` and gold `#ffc83d`.

## Checks before a machine ships

- **Thumbnail test:** at 40px tall you can say what it does.
- **Neighbour test:** its outline is different from the machines either side of it.
- **Faction test:** it reads in at least six factions with very different materials (brass, grove, frost, candy, neon, tide).
