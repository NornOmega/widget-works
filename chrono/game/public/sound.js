// Sounds, synthesised in the browser: no files to load, nothing to license.
//
// Every note is a soft bell (a few sine partials with a quick attack and a long, gentle decay)
// on a C-major pentatonic scale, so any two notes sound consonant together. Right answers
// chime, a little higher for each answer in a streak; a win or a new best gets a short
// rising arpeggio that settles on a chord. Wrong answers make no sound: nothing scolds.
// Sound can be turned off on the home screen; the choice is kept on the phone.

const KEY = "cc.sound";
// C5 D5 E5 G5 A5 C6 D6 E6 G6 A6 C7
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

let ctx = null;
let master = null;

function stored() {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
let enabled = stored();

export function soundOn() {
  return enabled;
}

export function setSound(on) {
  enabled = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* not kept */ }
  if (on) {
    unlock();
    bell(SCALE[2], 0, 0.5);
  }
}

/** Browsers let a page make sound only after a tap: set up on the first one. */
function unlock() {
  if (!ctx) {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.32;
    // A gentle low-pass keeps the upper partials from sounding harsh on phone speakers.
    const soften = ctx.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = 5200;
    master.connect(soften).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}
if (typeof document !== "undefined") {
  const first = () => unlock();
  document.addEventListener("pointerdown", first, { once: true, capture: true });
  document.addEventListener("keydown", first, { once: true, capture: true });
}

/** One bell note: freq in Hz, start in seconds from now, loudness 0..1, decay in seconds. */
function bell(freq, start = 0, loud = 0.6, decay = 1.1) {
  if (!enabled || !ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + start + 0.01;
  // A struck bar: the fundamental, a softer octave and a faint twelfth.
  for (const [ratio, amp, len] of [[1, 1, 1], [2, 0.32, 0.55], [3, 0.09, 0.3]]) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq * ratio;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(loud * amp, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay * len);
    osc.connect(env).connect(master);
    osc.start(t);
    osc.stop(t + decay * len + 0.05);
  }
}

/** A light tap when an answer is locked in. */
export function tap() {
  bell(SCALE[7], 0, 0.12, 0.18);
}

/** A right answer: two rising notes, starting higher the longer the streak. */
export function correct(streak = 1) {
  const k = Math.min(Math.max(streak, 1) - 1, 5);
  bell(SCALE[k], 0, 0.55);
  bell(SCALE[k + 2], 0.09, 0.6, 1.4);
}

/** A finish worth a little ceremony: podium places, or all three right in the Daily. */
export function cheer() {
  [0, 2, 3, 5].forEach((d, i) => bell(SCALE[d], i * 0.085, 0.5, 0.9));
  [5, 7].forEach((d) => bell(SCALE[d], 0.36, 0.38, 1.8));
}

/** First place, or a new personal best: a longer climb that lands on a full chord. */
export function triumph() {
  [0, 2, 3, 5, 7].forEach((d, i) => bell(SCALE[d], i * 0.08, 0.5, 0.9));
  [3, 5, 7, 8].forEach((d) => bell(SCALE[d], 0.44, 0.34, 2.2));
  bell(SCALE[10], 0.62, 0.16, 1.6);
}
