// One game room: who is in it, what phase it is in, and the clock.
//
// The server owns time. Each question has a start and a deadline in server time; phones
// draw their timer from those, and an answer is timed when it reaches the server (less a
// capped allowance for the player's measured network delay). Nothing a phone says about
// time is trusted.
//
// Phases
//   party: lobby -> countdown -> question -> reveal -> question ... -> final -> (lobby | countdown)
//   solo:  countdown -> question -> reveal -> ... until three misses -> final -> countdown

import { score } from "./scoring.js";
import { TOPICS } from "./deck-core.js";

const TOPIC_VALUES = new Set(TOPICS.map((t) => t.value));

const SCALE = Number(globalThis.process?.env?.TIMING_SCALE ?? 1) || 1;
const ms = (n) => Math.round(n * SCALE);

export const TIMING = {
  countdown: ms(3500),
  question: ms(25000), // party answer window
  allAnswered: ms(900), // beat between the last answer and the reveal
  reveal: ms(12000), // party: the answer, who got it, and the standings, on one screen
  allReady: ms(800), // party: once every phone has tapped Ready, move on after this beat
  // Solo has no reveal timer: the answer stays until the player taps Next, so a run can be
  // left there and picked up later.
  grace: 300, // late arrivals still count (network jitter), not scaled
  maxLatencyAllowance: 150,
};

export const LENGTHS = [5, 10, 15];
export const DEFAULT_LENGTH = 10;
export const MAX_PLAYERS = 16;
export const SOLO_LIVES = 3;
export const COLORS = 12;

/**
 * Solo levels. Each run starts somewhere and climbs; the clock shrinks every five rounds.
 *   start, step, cap   difficulty within a tier (0 easiest .. 1 hardest) for round n
 *   buff(n)            chance a round draws from the Buff (deeper-cut) questions
 *   clock              answer window: first round, shortest, ms lost every five rounds
 */
export const SOLO_LEVELS = {
  easy: { start: 0.02, step: 0.015, cap: 0.55, buff: () => 0, clock: [30000, 20000, 1500] },
  normal: { start: 0.06, step: 0.035, cap: 0.92, buff: (n) => (n > 20 ? 0.35 : 0), clock: [25000, 15000, 2000] },
  hard: { start: 0.4, step: 0.03, cap: 0.97, buff: (n) => Math.min(0.6, 0.25 + 0.015 * n), clock: [20000, 12000, 2000] },
  expert: { start: 0.55, step: 0.025, cap: 0.98, buff: () => 1, clock: [16000, 10000, 2000] },
};
export const DEFAULT_LEVEL = "normal";
const levelOf = (name) => SOLO_LEVELS[name] ?? SOLO_LEVELS[DEFAULT_LEVEL];

/** Solo: the answer window shrinks as a run goes on. */
export function soloLimit(n, level = DEFAULT_LEVEL) {
  const [first, floor, drop] = levelOf(level).clock;
  return ms(Math.max(floor, first - drop * Math.floor((n - 1) / 5)));
}

/** Solo: difficulty (0..1 within a tier) and tier for the nth question of a run. */
export function soloLevel(n, rng, level = DEFAULT_LEVEL) {
  const L = levelOf(level);
  const difficulty = Math.min(L.cap, L.start + L.step * (n - 1));
  const tier = rng() < L.buff(n) ? "buff" : "classic";
  return { difficulty, tier };
}

/**
 * Party difficulties. Each game climbs from "from" to "to" (0 easiest .. 1 hardest within a
 * tier); buff(t) is the share of Buff (deeper-cut) questions at point t (0..1) of the game.
 */
export const PARTY_LEVELS = {
  normal: { from: 0.05, to: 0.6, buff: () => 0, limitMs: 25000 },
  hard: { from: 0.35, to: 0.95, buff: (t) => 0.5 * t, limitMs: 25000 },
  insane: { from: 0.45, to: 1, buff: () => 1, limitMs: 20000 },
};
export const DEFAULT_DIFFICULTY = "normal";

/**
 * Party: the difficulty of every round, chosen when the game starts. Each round gets a point
 * in its own slice of an easy-to-hard ramp, with a little jitter so games differ, then they are
 * sorted: a game never gets easier from one round to the next.
 */
export function partyPlan(total, rng, from = 0.1, to = 0.9) {
  const plan = [];
  for (let i = 0; i < total; i++) {
    const t = total <= 1 ? 0.5 : (i + rng()) / total;
    plan.push(from + (to - from) * t);
  }
  return plan.sort((a, b) => a - b);
}

export class Room {
  constructor({ code, mode, deck, clock, rng = Math.random, onChange = () => {}, settings = {} }) {
    this.code = code;
    this.mode = mode; // "party" | "solo"
    this.deck = deck;
    this.clock = clock; // { now(), setTimeout(fn, ms), clearTimeout(h) }
    this.rng = rng;
    this.onChange = onChange;
    this.settings = {
      rounds: LENGTHS.includes(settings.rounds) ? settings.rounds : DEFAULT_LENGTH,
      difficulty: PARTY_LEVELS[settings.difficulty] ? settings.difficulty : DEFAULT_DIFFICULTY,
      topic: TOPIC_VALUES.has(settings.topic) ? settings.topic : "all",
      ...(mode === "solo" ? { level: SOLO_LEVELS[settings.level] ? settings.level : DEFAULT_LEVEL } : {}),
    };
    this.players = new Map(); // id -> player
    this.hostId = null;
    this.phase = "lobby";
    this.round = null;
    this.history = [];
    this.used = new Set(); // cards seen in this room, across rematches
    this.mix = new Map();
    this.timer = null;
    this.phaseEndsAt = null;
    this.lives = SOLO_LIVES;
    this.createdAt = clock.now();
    this.lastActivity = clock.now();
    this.gameNumber = 0;
  }

  // ---------------------------------------------------------------- players

  addPlayer({ id, name, token }) {
    if (this.players.size >= MAX_PLAYERS) throw new GameError("This room is full.");
    if (this.mode === "solo" && this.players.size >= 1) throw new GameError("That is a solo game.");
    const taken = new Set([...this.players.values()].map((p) => p.color));
    let color = 0;
    while (taken.has(color) && color < COLORS - 1) color++;
    const player = {
      id,
      token,
      name: this.#uniqueName(name),
      color,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correct: 0,
      connected: true,
      rttMs: 0,
      joinedAt: this.clock.now(),
      disconnectedAt: null,
    };
    this.players.set(id, player);
    if (!this.hostId) this.hostId = id;
    this.touch();
    this.changed();
    return player;
  }

  #uniqueName(name) {
    const names = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (!names.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name.slice(0, 13)} ${i}`;
      if (!names.has(candidate.toLowerCase())) return candidate;
    }
  }

  setConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    p.disconnectedAt = connected ? null : this.clock.now();
    if (connected) this.touch();
    if (!connected && id === this.hostId) this.#moveHost();
    this.changed();
    if (!connected && this.phase === "question") this.#maybeEndEarly();
  }

  removePlayer(id) {
    if (!this.players.delete(id)) return;
    if (id === this.hostId) this.#moveHost();
    this.changed();
    if (this.phase === "question") this.#maybeEndEarly();
  }

  #moveHost() {
    const next = [...this.players.values()].filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (next) this.hostId = next.id;
    else if (!this.players.has(this.hostId)) this.hostId = this.players.keys().next().value ?? null;
  }

  get connectedCount() {
    return [...this.players.values()].filter((p) => p.connected).length;
  }

  touch() {
    this.lastActivity = this.clock.now();
  }

  // ---------------------------------------------------------------- host actions

  updateSettings(id, settings) {
    this.#requireHost(id);
    if (this.phase !== "lobby") throw new GameError("Settings can change only in the lobby.");
    if (LENGTHS.includes(settings.rounds)) this.settings.rounds = settings.rounds;
    if (PARTY_LEVELS[settings.difficulty]) this.settings.difficulty = settings.difficulty;
    if (TOPIC_VALUES.has(settings.topic)) this.settings.topic = settings.topic;
    this.touch();
    this.changed();
  }

  start(id) {
    if (this.mode === "party") this.#requireHost(id);
    if (!["lobby", "final"].includes(this.phase)) throw new GameError("A game is already running.");
    for (const p of this.players.values()) {
      p.score = 0;
      p.streak = 0;
      p.bestStreak = 0;
      p.correct = 0;
    }
    this.history = [];
    this.mix = new Map();
    this.lives = SOLO_LIVES;
    this.round = null;
    this.plan = this.mode === "party" ? this.#partyPlan() : null;
    this.gameNumber++;
    this.touch();
    this.#enter("countdown", TIMING.countdown, () => this.#nextQuestion());
  }

  toLobby(id) {
    this.#requireHost(id);
    if (this.mode !== "party") throw new GameError("Solo games have no lobby.");
    this.#clearTimer();
    this.phase = "lobby";
    this.phaseEndsAt = null;
    this.round = null;
    this.touch();
    this.changed();
  }

  #requireHost(id) {
    if (id !== this.hostId) throw new GameError("Only the host can do that.");
  }

  // ---------------------------------------------------------------- rounds

  #level() {
    return PARTY_LEVELS[this.settings.difficulty] ?? PARTY_LEVELS[DEFAULT_DIFFICULTY];
  }

  /** Every round's difficulty and tier, rising across the game. */
  #partyPlan() {
    const L = this.#level();
    const total = this.settings.rounds;
    return partyPlan(total, this.rng, L.from, L.to).map((difficulty, i) => ({
      difficulty,
      tier: this.rng() < L.buff(total <= 1 ? 1 : i / (total - 1)) ? "buff" : "classic",
    }));
  }

  #nextQuestion() {
    const n = (this.round?.n ?? 0) + 1;
    let tier, difficulty, limitMs;
    if (this.mode === "solo") {
      ({ tier, difficulty } = soloLevel(n, this.rng, this.settings.level));
      limitMs = soloLimit(n, this.settings.level);
    } else {
      this.plan ??= this.#partyPlan();
      ({ tier, difficulty } = this.plan[n - 1] ?? this.plan[this.plan.length - 1]);
      limitMs = ms(this.#level().limitMs);
    }
    const q = this.deck.pick({ tier, difficulty, used: this.used, mix: this.mix, rng: this.rng, topic: this.settings.topic ?? "all" });
    for (const i of [q.a, q.b, q.c]) {
      this.used.add(i);
      const cat = this.deck.cards[i].category;
      this.mix.set(cat, (this.mix.get(cat) ?? 0) + 1);
    }
    const now = this.clock.now();
    const finalRound = this.mode === "party" && n === this.settings.rounds;
    this.round = {
      n,
      q,
      tier,
      limitMs,
      startsAt: now,
      deadline: now + limitMs,
      multiplier: finalRound ? 2 : 1,
      finalRound,
      answers: new Map(),
      gains: null,
    };
    this.#enter("question", limitMs + TIMING.grace, () => this.#reveal());
  }

  answer(id, { n, choice }) {
    const p = this.players.get(id);
    if (!p) throw new GameError("You are not in this room.");
    if (this.phase !== "question" || !this.round || this.round.n !== n) return false; // stale tap: ignore
    if (choice !== "B" && choice !== "C") throw new GameError("Unknown choice.");
    if (this.round.answers.has(id)) return false;
    const now = this.clock.now();
    if (now > this.round.deadline + TIMING.grace) return false;
    const allowance = Math.min(p.rttMs / 2, TIMING.maxLatencyAllowance);
    const elapsed = Math.min(Math.max(now - this.round.startsAt - allowance, 0), this.round.limitMs);
    this.round.answers.set(id, { choice, ms: Math.round(elapsed) });
    this.touch();
    this.changed();
    this.#maybeEndEarly();
    return true;
  }

  #maybeEndEarly() {
    if (this.phase !== "question" || !this.round || this.closing) return;
    const waiting = [...this.players.values()].filter((p) => p.connected && !this.round.answers.has(p.id));
    if (waiting.length === 0 && this.round.answers.size > 0) {
      this.#enter("question", TIMING.allAnswered, () => this.#reveal(), { closing: true });
    }
  }

  #reveal() {
    const r = this.round;
    const correctChoice = r.q.answer;
    const gains = {};
    let anyCorrect = false;
    for (const p of this.players.values()) {
      const a = r.answers.get(p.id);
      const correct = !!a && a.choice === correctChoice;
      p.streak = correct ? p.streak + 1 : 0;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      if (correct) p.correct++;
      const s = score({ correct, ms: a?.ms ?? r.limitMs, limitMs: r.limitMs, streak: p.streak, multiplier: r.multiplier });
      p.score += s.points;
      gains[p.id] = { choice: a?.choice ?? null, correct, ms: a?.ms ?? null, ...s, streak: p.streak };
      anyCorrect ||= correct;
    }
    if (this.mode === "solo" && !anyCorrect) this.lives--;
    r.gains = gains;
    this.history.push({
      n: r.n,
      multiplier: r.multiplier,
      tier: r.tier,
      solution: this.deck.solution(r.q),
      picks: Object.fromEntries(
        [...this.players.values()].map((p) => [p.id, { name: p.name, color: p.color, ...gains[p.id] }]),
      ),
    });
    const over = this.mode === "solo" ? this.lives <= 0 : r.n >= this.settings.rounds;
    const hold = this.mode === "solo" ? null : TIMING.reveal;
    this.#enter("reveal", hold, () => (over ? this.#finish() : this.#nextQuestion()));
  }

  /** Solo only: move on from the answer as soon as the player is ready. */
  /** Party: "I've seen it". Once everyone still connected is ready, the next round comes early. */
  ready(id) {
    const r = this.round;
    if (this.mode !== "party" || this.phase !== "reveal" || !r || !this.players.has(id)) return;
    r.ready ??= new Set();
    if (r.ready.has(id)) return;
    r.ready.add(id);
    const waiting = [...this.players.values()].filter((p) => p.connected && !r.ready.has(p.id));
    if (waiting.length === 0 && (this.phaseEndsAt ?? 0) - this.clock.now() > TIMING.allReady) {
      const then = this.pending;
      this.#clearTimer();
      this.#enter("reveal", TIMING.allReady, then);
      return;
    }
    this.changed();
  }

  skip(id) {
    if (this.mode !== "solo" || this.phase !== "reveal" || !this.players.has(id)) return;
    this.timer && this.clock.clearTimeout(this.timer);
    this.timer = null;
    this.#fire();
  }

  #finish() {
    this.#clearTimer();
    this.phase = "final";
    this.phaseEndsAt = null;
    this.changed();
  }

  #enter(phase, duration, then, { closing = false } = {}) {
    this.#clearTimer();
    this.phase = phase;
    this.closing = closing;
    this.phaseEndsAt = duration == null ? null : this.clock.now() + duration;
    this.pending = then;
    if (duration != null) this.timer = this.clock.setTimeout(() => this.#fire(), duration);
    this.changed();
  }

  #fire() {
    const then = this.pending;
    this.pending = null;
    this.timer = null;
    then?.();
  }

  #clearTimer() {
    if (this.timer) this.clock.clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
  }

  dispose() {
    this.#clearTimer();
  }

  // ---------------------------------------------------------------- saving a solo run

  /** Everything needed to pick a run up later, as plain JSON. */
  save() {
    const r = this.round;
    return {
      v: 1,
      savedAt: this.clock.now(),
      mode: this.mode,
      settings: this.settings,
      players: [...this.players.values()],
      hostId: this.hostId,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      lives: this.lives,
      gameNumber: this.gameNumber,
      history: this.history,
      used: [...this.used],
      mix: [...this.mix],
      round: r && { ...r, answers: [...r.answers], gains: r.gains },
      plan: this.plan,
    };
  }

  /**
   * Restore a saved run and carry on. Time away counts: a question left open runs out
   * while the phone is away, exactly as if the player had sat there.
   */
  load(data) {
    this.settings = this.mode === "solo" ? { level: DEFAULT_LEVEL, ...data.settings } : data.settings;
    this.plan = data.plan ?? null;
    this.players = new Map(data.players.map((p) => [p.id, { ...p, connected: true }]));
    this.hostId = data.hostId;
    this.lives = data.lives;
    this.gameNumber = data.gameNumber;
    this.history = data.history;
    this.used = new Set(data.used);
    this.mix = new Map(data.mix);
    this.round = data.round && { ...data.round, answers: new Map(data.round.answers) };
    const left = (t) => Math.max(0, t - this.clock.now());
    switch (data.phase) {
      case "countdown":
        this.#enter("countdown", left(data.phaseEndsAt), () => this.#nextQuestion());
        break;
      case "question":
        this.#enter("question", left(this.round.deadline + TIMING.grace), () => this.#reveal());
        break;
      case "reveal": {
        const over = this.mode === "solo" ? this.lives <= 0 : this.round.n >= this.settings.rounds;
        const then = () => (over ? this.#finish() : this.#nextQuestion());
        this.#enter("reveal", this.mode === "solo" ? null : left(data.phaseEndsAt), then);
        break;
      }
      default:
        this.phase = data.phase;
        this.phaseEndsAt = null;
        this.changed();
    }
    return this;
  }

  changed() {
    this.onChange(this);
  }

  // ---------------------------------------------------------------- what each phone sees

  view(forId) {
    const r = this.round;
    const players = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      score: p.score,
      streak: p.streak,
      correct: p.correct,
      connected: p.connected,
      answered: this.phase === "question" && !!r?.answers.has(p.id),
    }));
    const out = {
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      now: this.clock.now(),
      phaseEndsAt: this.phaseEndsAt,
      hostId: this.hostId,
      you: forId,
      settings: this.settings,
      players,
      game: this.gameNumber,
      lives: this.mode === "solo" ? this.lives : null,
      maxLives: SOLO_LIVES,
    };
    if (r && (this.phase === "question" || this.phase === "reveal")) {
      out.round = {
        n: r.n,
        total: this.mode === "party" ? this.settings.rounds : null,
        limitMs: r.limitMs,
        startsAt: r.startsAt,
        deadline: r.deadline,
        multiplier: r.multiplier,
        finalRound: r.finalRound,
        prompt: this.deck.prompt(r.q),
        yourAnswer: r.answers.get(forId)?.choice ?? null,
        answered: r.answers.size,
        closing: this.phase === "question" && !!this.closing,
      };
    }
    if (this.phase === "reveal") {
      out.reveal = { ...this.history[this.history.length - 1], over: this.mode === "solo" ? this.lives <= 0 : r.n >= this.settings.rounds };
      if (this.mode === "party") {
        const here = [...this.players.values()].filter((p) => p.connected);
        out.reveal.ready = here.filter((p) => r.ready?.has(p.id)).length;
        out.reveal.readyOf = here.length;
        out.reveal.youReady = !!r.ready?.has(forId);
      }
    }
    if (this.phase === "final") {
      out.final = { history: this.history };
    }
    return out;
  }
}

export class GameError extends Error {}
