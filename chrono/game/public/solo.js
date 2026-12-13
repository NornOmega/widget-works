// Solo runs in the browser, with the same room and scoring code as the server, and are
// saved on the phone after every change: leave in the middle of a streak and carry on later.
// Speaks the same messages as the network client, so the screens do not know the difference.

import { Deck } from "./deck-core.js";
import { Room } from "./room.js";

const ME = "me";
const KEY = "cc.run";

function store() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class Solo {
  constructor({ onMessage, deckUrl = "solo-deck.json" }) {
    this.onMessage = onMessage;
    this.deckUrl = deckUrl;
    this.room = null;
    this.pending = false;
    this.deck = null;
    this.ready = null;
  }

  load() {
    this.ready ??= fetch(this.deckUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`questions ${r.status}`);
        return r.json();
      })
      .then((raw) => (this.deck = new Deck(raw)));
    return this.ready;
  }

  /** The saved run, if there is one worth continuing: { round, lives, score, savedAt }. */
  saved() {
    try {
      const data = JSON.parse(store()?.getItem(KEY));
      if (!data || data.v !== 1 || data.phase === "final") return null;
      const p = data.players[0];
      return { round: data.round?.n ?? 1, lives: data.lives, score: p?.score ?? 0, streak: p?.streak ?? 0,
        level: data.settings?.level ?? "normal", topic: data.settings?.topic ?? "all", savedAt: data.savedAt };
    } catch {
      return null;
    }
  }

  async send(msg) {
    try {
      await this.load();
      this.#handle(msg);
    } catch (err) {
      this.onMessage({ t: "error", message: /questions/.test(err.message) ? "The questions did not load. Try again." : err.message });
    }
  }

  #newRoom(settings = {}) {
    this.room?.dispose();
    const clock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h) };
    this.room = new Room({ code: "SOLO", mode: "solo", deck: this.deck, clock, settings,
      onChange: (r) => this.#changed(r) });
    return this.room;
  }

  #handle(msg) {
    switch (msg.t) {
      case "create": {
        const room = this.#newRoom({ level: msg.settings?.level, topic: msg.settings?.topic });
        room.addPlayer({ id: ME, name: String(msg.name ?? "").trim().slice(0, 16) || "You", token: "local" });
        this.onMessage({ t: "joined", code: "SOLO", mode: "solo", you: ME });
        room.start(ME);
        return;
      }
      case "continue": {
        const data = JSON.parse(store()?.getItem(KEY) ?? "null");
        if (!data) throw new Error("There is no saved run.");
        const room = this.#newRoom();
        this.onMessage({ t: "joined", code: "SOLO", mode: "solo", you: ME });
        room.load(data);
        return;
      }
      case "pause": // keep the run, leave the screen
        this.#persist();
        this.room?.dispose();
        this.room = null;
        return this.onMessage({ t: "left" });
      case "leave": // end the run
        this.room?.dispose();
        this.room = null;
        store()?.removeItem(KEY);
        return this.onMessage({ t: "left" });
      case "answer":
        return this.room?.answer(ME, { n: Number(msg.n), choice: msg.choice });
      case "skip":
        return this.room?.skip(ME);
      case "start":
        return this.room?.start(ME);
    }
  }

  #persist() {
    if (!this.room) return;
    try {
      if (this.room.phase === "final") store()?.removeItem(KEY);
      else store()?.setItem(KEY, JSON.stringify(this.room.save()));
    } catch {
      /* not saved: private browsing or storage full */
    }
  }

  #changed(room) {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      if (this.room !== room) return;
      this.#persist();
      this.onMessage({ t: "state", state: room.view(ME) });
    });
  }
}
