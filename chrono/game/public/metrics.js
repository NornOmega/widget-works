// Anonymous usage counts for the game's own server (see server/metrics.js). Nothing here
// identifies a player: the phone keeps the day of its first visit to itself and only ever
// sends "opened today, N days after the first visit", plus a few plain events.

import { dayDiff, localDay } from "./deck-core.js";

let enabled = false;

const get = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // private mode: counts are best effort
  }
};

/** Turn counting on (not in the offline single-page build, which has no server). */
export function start(on) {
  enabled = on;
  if (!enabled) return;
  const today = localDay();
  if (get("cc.seenDay") === today) return;
  const first = get("cc.firstDay") ?? today;
  if (!get("cc.firstDay")) set("cc.firstDay", today);
  set("cc.seenDay", today);
  track("visit", Math.max(0, dayDiff(first, today)));
}

/** One event: visit, daily_start, daily_done (right 0-3), share (daily | party | solo), solo_start. */
export function track(e, v) {
  if (!enabled) return;
  const body = JSON.stringify(v === undefined ? { e } : { e, v });
  try {
    if (navigator.sendBeacon?.("/api/event", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // fall through to fetch
  }
  fetch("/api/event", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** A player's report about a question. Resolves true when the server took it. */
export async function report(payload) {
  try {
    const res = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    return res.ok;
  } catch {
    return false;
  }
}
