// Offline stand-in for public/net.js in the single-page build: there is no server, so
// party rooms are not available. Solo runs through public/solo.js as everywhere else.

export class Net {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.offline = true;
  }
  connect() {
    setTimeout(() => this.onStatus("open"));
  }
  nudge() {}
  now() {
    return Date.now();
  }
  send(msg) {
    if (msg.t === "time" || msg.t === "resume") return;
    this.onMessage({ t: "error", message: "Party games need the game server." });
  }
}
