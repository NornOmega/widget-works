# Machine animation: storyboards

Every machine runs the same work cycle, `m.ph` from 0 to 1. Its speed comes from the machine's output rate.

| Beat | Cycle | What happens |
|---|---|---|
| Rest | not owned, or between cycles | Breathing, blinking, one small idle detail. Nothing jitters. |
| Wind-up (anticipation) | 0 – 0.55 | The signature part pulls back or loads, easing in. The body leans away. |
| Strike | 0.55 – 0.70 | Fast. The signature part moves through its arc. |
| Hit | 0.70 (`m.slam` = 1) | Contact. The body squashes, a widget comes out, plus a spark or puff. |
| Follow-through | 0.70 – 1 | The part overshoots and settles on a spring. Loose bits keep moving a moment longer. |
| Idle detail | always | One secondary motion that belongs to the machine: a gauge needle, a light chase, a jiggling blank. |

The rules from `docs/ART.md` still apply:

- one signature part that changes the outline
- input visible at the top, output at the side
- ink outline
- faction material on the body
- evolution shown on the signature part

## Budget

Frame time stays under 16.7 ms (60 fps) at p95. The test is a phone with the CPU slowed 4×, every machine owned and animating, in both the factory view and the full-screen show view. The game must not have to lower its own quality to get there (`tools/sim/perf.js`). Signature parts use flat fills and a few paths: no per-frame gradients and no shadows. Effects reuse the shared particle system.

With reduced motion on, machines hold a still pose with the signature part at rest. Effects are already off in that mode.

## The first five machines

### 1. Hand Crank: "a lever, a mould, a lot of patience"
- **Signature:** a big spoked wheel with a wooden handle, a hopper of blanks, and an output chute.
- **Wind-up:** the handle cranks slowly around the top. A blank sinks into the hopper.
- **Strike:** the last quarter turn whips round, with a motion streak.
- **Hit:** the chute flap kicks open and a widget flies out, spinning. Dust puffs.
- **Follow-through:** the wheel rocks back and forth on a spring. The handle wobbles.
- **Idle detail:** blanks in the hopper jiggle. The flap creaks.
- **Evolution:** accent hub, then accent rim, then a second handle.

### 2. Stamp Press: "thunk, widget, thunk, widget"
- **Signature:** a tall frame over the body with a heavy ram, a screw, and a pressure gauge. It is the tallest outline in tier 1.
- **Wind-up:** the ram climbs as the screw turns, and the gauge needle climbs into the red.
- **Strike:** the ram drops hard.
- **Hit:** a THUNK star, the body squashes, and a flat coin widget slides out. A steam jet comes from the top pipe.
- **Follow-through:** the ram bounces once and settles. The needle falls back with a wobble.
- **Idle detail:** the needle trembles. A wisp of steam.
- **Evolution:** an accent ram face, accent frame bolts, then twin rams.

### 3. Conveyor Line: "feeds parts straight to the press"
- **Signature:** a belt wider than the body on turning rollers, with parcels riding it, and a scanner lamp.
- **Wind-up:** the belt speeds up and parcels move along. The lamp sweeps.
- **Strike:** the front parcel reaches the end.
- **Hit:** the parcel tips off the end into the output and a new one drops on at the start. The lamp flashes green.
- **Follow-through:** the belt slows, and parcels settle with a small bounce.
- **Idle detail:** the rollers tick round. The lamp glows softly.
- **Evolution:** accent parcels, accent roller caps, then a second belt tier.

### 4. Robo Arm: "never blinks, never stops"
- **Signature:** a two-joint arm on a turret above the body, with a claw. It gives a diagonal outline.
- **Wind-up:** the arm swings back to the hopper, the claw opens, then the claw closes on a blank.
- **Strike:** the arm swings forward fast in a big arc.
- **Hit:** the claw opens over the chute and the widget drops. A small spark at the claw.
- **Follow-through:** the arm overshoots, springs back, and the claw clacks twice.
- **Idle detail:** the camera lens on the arm head scans left and right.
- **Evolution:** an accent claw, an accent joint ring, then a second finger set.

### 5. Assembly Bay: "a whole crew of arms in sync"
- **Signature:** a gantry frame with three small arms over a turntable. It gives a wide, square outline.
- **Wind-up:** the turntable turns and the three arms lower one after another.
- **Strike:** all three meet.
- **Hit:** three sparks at once, and the finished widget rises from the turntable.
- **Follow-through:** the arms lift away one after another (left, middle, right). The widget drops into the output.
- **Idle detail:** status lights chase along the gantry.
- **Evolution:** accent arm tips, an accent gantry, then a fourth arm.

## Review

Each machine gets a contact sheet: 8 frames across one cycle in 6 factions, plus the 40px thumbnails. These are made with `tools/sim/sheet.js` and kept in `docs/sim/` (`machines_1-5.jpg` for the first five).
