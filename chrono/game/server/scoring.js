// Points for one answer. The server is the only place this runs.
//
// A correct answer is worth 500, plus up to 500 for speed (linear over the answer window,
// in steps of 10), plus 50 per answer of a running streak beyond the first (at most 250).
// Wrong or missing answers score nothing and break the streak. The last round of a party
// game counts double.

export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;
export const STREAK_STEP = 50;
export const STREAK_CAP = 5;

export function score({ correct, ms, limitMs, streak, multiplier = 1 }) {
  if (!correct) return { points: 0, base: 0, speed: 0, streakBonus: 0 };
  const left = 1 - Math.min(Math.max(ms / limitMs, 0), 1);
  const speed = Math.round((SPEED_POINTS * left) / 10) * 10;
  const streakBonus = streak >= 2 ? Math.min(streak - 1, STREAK_CAP) * STREAK_STEP : 0;
  return {
    points: (BASE_POINTS + speed + streakBonus) * multiplier,
    base: BASE_POINTS * multiplier,
    speed: speed * multiplier,
    streakBonus: streakBonus * multiplier,
  };
}
