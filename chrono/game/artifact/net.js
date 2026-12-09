// Offline stand-in for public/net.js: runs a solo room in the page itself.
// Same interface as the networked client, so app.js is unchanged. Party rooms need the
// server and are not offered here.

import { Deck } from "./deck-core.js";
import { Room } from "./room.js";

const ME = "me";

export class Net {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.offline = true;
    this.room = null;
    this.pending = false;
    this.ready = fetch("deck.json")
      .then((r) => {
        if (!r.ok) throw new Error(`deck ${r.status}`);
        return r.json();
      })
      .then((raw) => (this.deck = new Deck(raw)));
  }

  connect() {
    this.ready.then(
      () => this.onStatus("open"),
      () => this.onMessage({ t: "error", message: "The questions did not load. Reload the page to try again." }),
    );
  }

  nudge() {}

  now() {
    return Date.now();
  }

  async send(msg) {
    try {
      await this.ready;
      this.#handle(msg);
    } catch (err) {
      this.onMessage({ t: "error", message: err.message });
    }
  }

  #handle(msg) {
    switch (msg.t) {
      case "create": {
        if (msg.mode !== "solo") throw new Error("Party games need the game server.");
        this.room?.dispose();
        const clock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h) };
        const room = new Room({ code: "SOLO", mode: "solo", deck: this.deck, clock, onChange: (r) => this.#queue(r) });
        this.room = room;
        room.addPlayer({ id: ME, name: String(msg.name ?? "").trim().slice(0, 16) || "You", token: "local" });
        this.onMessage({ t: "joined", code: "SOLO", mode: "solo", you: ME, token: "local" });
        room.start(ME);
        return;
      }
      case "resume":
        return this.onMessage({ t: "resume-failed" });
      case "leave":
        this.room?.dispose();
        this.room = null;
        return this.onMessage({ t: "left" });
      case "answer":
        return this.room?.answer(ME, { n: Number(msg.n), choice: msg.choice });
      case "skip":
        return this.room?.skip(ME);
      case "start":
        return this.room?.start(ME);
    }
  }

  #queue(room) {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      if (this.room === room) this.onMessage({ t: "state", state: room.view(ME) });
    });
  }
}
