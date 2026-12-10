// Usage counts and question reports, kept on this server. No cookies, no third parties and no
// identifiers: a phone says "I opened the game today, N days after my first visit", and the
// server only counts. That is enough for the numbers that matter (daily players, how many
// come back after 1 and 7 days, how many share their Daily result, players per party game).
//
// Events are appended to <dir>/events-<UTC date>.jsonl and reports to <dir>/reports.jsonl,
// and read back on start-up, so the numbers survive a restart.

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// What a phone may report, and the value each event may carry.
const EVENTS = {
  visit: (v) => Number.isInteger(v) && v >= 0 && v <= 3650, // days since this phone's first visit
  daily_done: (v) => Number.isInteger(v) && v >= 0 && v <= 3, // questions right
  share: (v) => v === "daily" || v === "party" || v === "solo",
  solo_start: (v) => v === undefined || v === null,
  daily_start: (v) => v === undefined || v === null,
};
// Recorded by the server itself, never accepted from a phone.
const SERVER_EVENTS = new Set(["party_start"]);

export const REPORT_REASONS = {
  date: "Wrong date",
  wording: "Confusing wording",
  offensive: "Offensive or upsetting",
  other: "Something else",
};

export class MetricsError extends Error {}

export class Metrics {
  constructor({ dir, clock = { now: () => Date.now() } }) {
    this.dir = dir;
    this.clock = clock;
    this.days = new Map(); // date -> Map("event" | "event:value" -> count)
    this.reports = [];
    this.limits = new Map(); // ip -> { window, count }
    mkdirSync(dir, { recursive: true });
    for (const name of readdirSync(dir)) {
      const m = /^events-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name);
      if (!m) continue;
      for (const line of readFileSync(join(dir, name), "utf8").split("\n")) {
        if (!line) continue;
        try {
          const { e, v } = JSON.parse(line);
          this.#count(m[1], e, v);
        } catch {
          // a half-written last line after a crash: skip it
        }
      }
    }
    const reports = join(dir, "reports.jsonl");
    if (existsSync(reports)) {
      for (const line of readFileSync(reports, "utf8").split("\n")) {
        try {
          if (line) this.reports.push(JSON.parse(line));
        } catch {
          // skip a damaged line
        }
      }
    }
  }

  today() {
    return new Date(this.clock.now()).toISOString().slice(0, 10);
  }

  #count(date, e, v) {
    let day = this.days.get(date);
    if (!day) this.days.set(date, (day = new Map()));
    day.set(e, (day.get(e) ?? 0) + 1);
    if (v !== undefined && v !== null) day.set(`${e}:${v}`, (day.get(`${e}:${v}`) ?? 0) + 1);
  }

  #write(e, v) {
    const date = this.today();
    this.#count(date, e, v);
    appendFileSync(join(this.dir, `events-${date}.jsonl`), JSON.stringify(v === undefined ? { e } : { e, v }) + "\n");
  }

  /** At most `max` requests a minute from one address, so nobody can pad the numbers. */
  allow(ip, max = 30) {
    const window = Math.floor(this.clock.now() / 60_000);
    const seen = this.limits.get(ip);
    if (!seen || seen.window !== window) {
      if (this.limits.size > 50_000) this.limits.clear();
      this.limits.set(ip, { window, count: 1 });
      return true;
    }
    seen.count += 1;
    return seen.count <= max;
  }

  /** An event from a phone. Unknown events or values are refused. */
  event(e, v) {
    const ok = Object.hasOwn(EVENTS, e) && EVENTS[e](v);
    if (!ok) throw new MetricsError("Unknown event.");
    this.#write(e, v ?? undefined);
  }

  /** An event the server saw itself (a party game started with this many players). */
  serverEvent(e, v) {
    if (!SERVER_EVENTS.has(e)) throw new Error(`unknown server event ${e}`);
    this.#write(e, v);
  }

  /** A player flagged a question. */
  report(body) {
    const reason = String(body?.reason ?? "");
    if (!Object.hasOwn(REPORT_REASONS, reason)) throw new MetricsError("Pick a reason.");
    const mode = ["party", "solo", "daily"].includes(body?.mode) ? body.mode : "other";
    const text = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, n);
    const cards = Array.isArray(body?.cards) ? body.cards.slice(0, 3).map((c) => ({
      text: text(c?.text, 160), date: text(c?.date, 40), wiki: text(c?.wiki, 160),
    })) : [];
    if (cards.length !== 3 || cards.some((c) => !c.text)) throw new MetricsError("Bad report.");
    const entry = { at: new Date(this.clock.now()).toISOString(), mode, reason, cards, answer: text(body?.answer, 1) };
    this.reports.push(entry);
    if (this.reports.length > 5000) this.reports.shift();
    appendFileSync(join(this.dir, "reports.jsonl"), JSON.stringify(entry) + "\n");
    return entry;
  }

  /** The numbers for the last `n` days, newest first. */
  summary(n = 28) {
    const get = (date, key) => this.days.get(date)?.get(key) ?? 0;
    const shift = (date, k) => new Date(Date.parse(date) - k * 86_400_000).toISOString().slice(0, 10);
    const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
    const out = [];
    for (let i = 0; i < n; i++) {
      const date = shift(this.today(), i);
      const players = get(date, "visit");
      const fresh = get(date, "visit:0");
      const parties = get(date, "party_start");
      let partyPlayers = 0;
      for (const [k, c] of this.days.get(date) ?? []) {
        const m = /^party_start:(\d+)$/.exec(k);
        if (m) partyPlayers += Number(m[1]) * c;
      }
      const dailyDone = get(date, "daily_done");
      out.push({
        date,
        players,
        newPlayers: fresh,
        // Of the phones that first came yesterday (7 days ago), the share back today.
        day1: pct(get(date, "visit:1"), get(shift(date, 1), "visit:0")),
        day7: pct(get(date, "visit:7"), get(shift(date, 7), "visit:0")),
        dailyStarted: get(date, "daily_start"),
        dailyDone,
        dailyPerfect: get(date, "daily_done:3"),
        shares: get(date, "share"),
        shareRate: pct(get(date, "share:daily"), dailyDone),
        soloRuns: get(date, "solo_start"),
        partyGames: parties,
        playersPerParty: parties ? Math.round((10 * partyPlayers) / parties) / 10 : null,
      });
    }
    return out;
  }
}
