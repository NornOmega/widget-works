// The connection to the server: reconnects on its own, and keeps an estimate of the
// server's clock so every phone draws the same timer.

export class Net {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.ws = null;
    this.queue = [];
    this.retry = 0;
    this.offset = 0; // server time - local time
    this.bestRtt = Infinity;
    this.status = "connecting";
    this.syncTimer = null;
  }

  connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws = ws;
    this.#setStatus(this.retry ? "reconnecting" : "connecting");
    ws.addEventListener("open", () => {
      this.retry = 0;
      this.#setStatus("open");
      this.bestRtt = Infinity;
      for (let i = 0; i < 5; i++) setTimeout(() => this.#sync(), i * 150);
      clearInterval(this.syncTimer);
      this.syncTimer = setInterval(() => this.#sync(), 20000);
      const pending = this.queue.splice(0);
      for (const m of pending) ws.send(JSON.stringify(m));
    });
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t === "time") return this.#onTime(msg);
      this.onMessage(msg);
    });
    ws.addEventListener("close", () => {
      if (this.ws !== ws) return;
      clearInterval(this.syncTimer);
      this.#setStatus("reconnecting");
      const delay = Math.min(8000, 400 * 2 ** this.retry++) * (0.8 + Math.random() * 0.4);
      setTimeout(() => this.connect(), delay);
    });
  }

  /** Reconnect now (the page came back to the foreground). */
  nudge() {
    if (this.ws && (this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING)) {
      this.retry = 0;
      this.connect();
    }
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.queue.push(msg);
  }

  /** Current server time in ms. */
  now() {
    return Date.now() + this.offset;
  }

  #sync() {
    this.send({ t: "time", c: Date.now() });
  }

  #onTime({ c, s }) {
    const now = Date.now();
    const rtt = now - c;
    // Keep the estimate from the fastest round trip: its midpoint is the most certain.
    if (rtt <= this.bestRtt) {
      this.bestRtt = rtt;
      this.offset = s - (c + now) / 2;
    }
  }

  #setStatus(s) {
    this.status = s;
    this.onStatus(s);
  }
}
