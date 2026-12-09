import { Net } from "./net.js";
import { Solo } from "./solo.js";
import { h, icon } from "./dom.js";
import * as fmt from "./format.js";

// ------------------------------------------------------------------ state

const COLORS = ["#C2410C", "#0F766E", "#1D4ED8", "#7C3AED", "#BE185D", "#15803D",
  "#B45309", "#0369A1", "#4D7C0F", "#9F1239", "#6D28D9", "#475569"];
const LEVELS = [
  { value: "easy", label: "Easy", meta: "Famous" },
  { value: "normal", label: "Normal", meta: "Builds up" },
  { value: "hard", label: "Hard", meta: "Deeper" },
  { value: "expert", label: "Expert", meta: "Buff only" },
];
const levelName = (v) => (LEVELS.find((l) => l.value === v) ?? LEVELS[1]).label;
// Normal keeps the key the best score always had.
const bestKey = (level) => (level && level !== "normal" ? `cc.best.${level}` : "cc.best");
const LENGTH_INFO = { 5: "about 3 min", 10: "about 6 min", 15: "about 9 min" };

// Storage and URL changes can be refused (private browsing, sandboxed frames): never fatal.
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* not kept */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};
function setPath(p) {
  try { history.replaceState(null, "", p); } catch { /* address bar not ours */ }
}

const store = {
  name: ls.get("cc.name") ?? "",
  session: readJSON("cc.session"),
  mode: null, // "party" | "solo" while in a game
  settings: readJSON("cc.settings") ?? { rounds: 10, deck: "classic" },
  level: ls.get("cc.level") ?? "normal",
  state: null,
  screen: "home", // home | join | room
  joinCode: "",
  busy: false,
  status: "connecting",
  questions: null,
  reviewFilter: null,
};

const codeInPath = location.pathname.match(/^\/([A-Za-z]{4})$/);
if (codeInPath) {
  store.joinCode = codeInPath[1].toUpperCase();
  if (!store.session || store.session.code !== store.joinCode) {
    store.session = null;
    store.screen = "join";
  }
}
if (store.session?.mode === "solo") store.session = null;
if (store.session) {
  store.screen = "room";
  store.mode = "party";
}

const net = new Net({ onMessage, onStatus });
const solo = new Solo({ onMessage });
net.connect();
(net.offline ? solo.load().then((d) => d.size) : fetch("healthz").then((r) => r.json()).then((j) => j.questions))
  .then((n) => { store.questions = n; if (store.screen === "home") rerender(); })
  .catch(() => {});

/** Solo messages go to the in-page engine, everything else to the server. */
function send(msg) {
  const toSolo = msg.t === "create" || msg.t === "continue" ? msg.mode === "solo" || msg.t === "continue" : store.mode === "solo";
  (toSolo ? solo : net).send(msg);
}

/** Server time for party rounds; the phone's own clock for solo. */
function now() {
  return store.mode === "solo" ? Date.now() : net.now();
}

function readJSON(key) {
  try {
    return JSON.parse(ls.get(key));
  } catch {
    return null;
  }
}

function saveSession(s) {
  store.session = s;
  if (s) ls.set("cc.session", JSON.stringify(s));
  else ls.del("cc.session");
}

function onStatus(s) {
  store.status = s;
  if (s === "open" && store.session) net.send({ t: "resume", code: store.session.code, token: store.session.token });
  banner();
}

function onMessage(msg) {
  switch (msg.t) {
    case "joined":
      store.busy = false;
      store.mode = msg.mode;
      // A party seat is resumed through the server; a solo run is saved by solo.js itself.
      if (msg.mode === "party") saveSession({ code: msg.code, token: msg.token, mode: msg.mode });
      store.screen = "room";
      if (msg.mode === "party") setPath(`/${msg.code}`);
      return;
    case "state":
      store.state = msg.state;
      store.screen = "room";
      return render();
    case "resume-failed":
      saveSession(null);
      store.state = null;
      if (store.screen === "room") {
        store.screen = codeInPath ? "join" : "home";
        if (!net.offline) toast("That game has ended.");
        render();
      }
      return;
    case "closed":
    case "left":
      if (store.mode !== "solo") saveSession(null);
      store.mode = null;
      store.state = null;
      store.screen = "home";
      setPath("/");
      if (msg.reason) toast(msg.reason);
      releaseWakeLock();
      return render();
    case "error":
      store.busy = false;
      toast(msg.message);
      return render();
  }
}

// ------------------------------------------------------------------ rendering

const app = document.getElementById("app");

/** replaceChildren that skips empty slots (null, false). */
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
}
let current = { key: null, screen: null };

function screenKey() {
  if (store.screen !== "room") return store.screen;
  const s = store.state;
  if (!s) return "loading";
  return `${s.phase}|${s.game}|${s.round?.n ?? ""}`;
}

function render() {
  const key = screenKey();
  if (key === current.key && current.screen?.update) {
    current.screen.update(store.state);
    return;
  }
  const make = screenFor();
  const screen = make();
  current = { key, screen };
  app.replaceChildren(screen.el);
  screen.update?.(store.state);
  app.scrollTop = 0;
  window.scrollTo(0, 0);
  const focus = screen.el.querySelector("[autofocus]");
  if (focus && matchMedia("(hover: hover)").matches) focus.focus();
  if (store.screen === "room" && store.state && store.state.phase !== "final" && store.state.phase !== "lobby") requestWakeLock();
  else releaseWakeLock();
  banner();
}

function rerender() {
  current.key = null;
  render();
}

function screenFor() {
  if (store.screen === "home") return homeScreen;
  if (store.screen === "join") return joinScreen;
  const s = store.state;
  if (!s) return loadingScreen;
  if (s.phase === "lobby") return lobbyScreen;
  if (s.phase === "countdown") return countdownScreen;
  if (s.phase === "question") return questionScreen;
  if (s.phase === "reveal") return revealScreen;
  return s.mode === "solo" ? soloFinalScreen : partyFinalScreen;
}

function frame() {
  current.screen?.tick?.(store.state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    net.nudge();
    if (wakeWanted) requestWakeLock();
  }
});

// ------------------------------------------------------------------ shared pieces

function me(s = store.state) {
  return s?.players.find((p) => p.id === s.you);
}

function isHost(s = store.state) {
  return s?.hostId === s?.you;
}

function avatar(p, size = "") {
  return h("span", { class: ["avatar", size], style: { "--c": COLORS[p.color % COLORS.length] }, title: p.name, "aria-hidden": "true" },
    size === "xs" ? initials(p.name)[0] : initials(p.name));
}

function initials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

function brandMark(cls = "mark") {
  return h("span", {
    class: cls,
    "aria-hidden": "true",
    html: '<svg viewBox="0 0 40 24"><path d="M2 16h36" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="acc-stroke" d="M14 16c0-6 5-10 11-10" fill="none" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="16" r="3" fill="currentColor"/><rect class="acc-fill" x="11" y="13" width="6" height="6" transform="rotate(45 14 16)"/><circle cx="34" cy="16" r="3" fill="currentColor"/></svg>',
  });
}

function wordmark() {
  return h("div", { class: "brand" }, brandMark(), h("span", { class: "brand-name" }, "Closer Call"));
}

function button(label, onclick, cls = "primary", extra = {}) {
  return h("button", { class: ["btn", cls], type: "button", onclick, ...extra }, label);
}

function topbar(s, { left, right } = {}) {
  return h("header", { class: "topbar" },
    h("button", { class: "iconbtn", type: "button", "aria-label": "Leave game", onclick: confirmLeave }, icon("cross")),
    h("div", { class: "topbar-mid" }, left ?? ""),
    h("div", { class: "topbar-right" }, right ?? ""));
}

function roundLabel(s) {
  if (!s.round) return "";
  return s.mode === "solo" ? `Round ${s.round.n}` : `Round ${s.round.n} of ${s.round.total}`;
}

function lives(s) {
  const out = [];
  for (let i = 0; i < s.maxLives; i++) out.push(icon(i < s.lives ? "heart" : "heartEmpty", ["life", i < s.lives ? "on" : "off"].join(" ")));
  return h("span", { class: "lives", "aria-label": `${s.lives} of ${s.maxLives} lives left` }, out);
}

function scorePill(s) {
  const p = me(s);
  return h("span", { class: "score-pill" }, h("span", { class: "num" }, fmt.points(p?.score ?? 0)), " pts");
}

function standings(players) {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function rankOf(s) {
  const order = standings(s.players);
  const myScore = me(s)?.score ?? 0;
  return order.findIndex((p) => p.score === myScore) + 1;
}

/** A card: what happened, without its date. */
function card(c, { anchor = false } = {}) {
  return h("div", { class: ["card-face", anchor && "anchor"] },
    h("span", { class: "card-title" },
      h("span", { class: "subj" }, fmt.subjectText(c)),
      c.tag && !c.subtitle ? h("span", { class: "tag" }, ` (${c.tag})`) : null,
      c.predicate ? h("span", { class: "pred" }, ` ${c.predicate}`) : null),
    c.subtitle ? h("span", { class: "card-sub" }, c.subtitle) : null);
}

async function confirmLeave() {
  const s = store.state;
  if (s?.mode === "solo") {
    const choice = await sheet({
      title: "Leave this run?",
      body: s.phase === "question"
        ? "Save it and carry on later from here. This question’s clock keeps running while you are away."
        : "Save it and carry on later from here, with your score, streak and lives.",
      actions: [["Save and exit", "pause", "primary"], ["End run", "end", "danger"]],
    });
    if (!choice) return;
    if (choice === "end") maybeSaveBest(s, true);
    send({ t: choice === "end" ? "leave" : "pause" });
    store.state = null;
    store.screen = "home";
    render();
    return;
  }
  const ok = await sheet({
    title: "Leave this game?",
    body: "You can rejoin with the room code, but your score starts again.",
    actions: [["Leave", true, "danger"]],
  });
  if (!ok) return;
  send({ t: "leave" });
  saveSession(null);
  store.state = null;
  store.screen = "home";
  setPath("/");
  render();
}

/** A modal choice. actions: [label, value, style]; Cancel resolves false. */
function sheet({ title, body, actions, cancel = "Cancel" }) {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: "sheet" },
      h("h2", { class: "sheet-title" }, title),
      body ? h("p", { class: "sheet-body" }, body) : null,
      h("div", { class: ["sheet-actions", actions.length > 1 && "stacked"] },
        actions.map(([label, value, style]) => button(label, () => close(value), style)),
        button(cancel, () => close(false), "secondary")));
    function close(v) {
      dlg.close();
      dlg.remove();
      resolve(v);
    }
    dlg.addEventListener("cancel", (e) => (e.preventDefault(), close(false)));
    document.body.append(dlg);
    dlg.showModal();
  });
}

let toastTimer = null;
function toast(text) {
  let el = document.getElementById("toast");
  if (!el) {
    el = h("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" });
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3600);
}

function banner() {
  let el = document.getElementById("netbanner");
  const show = store.screen === "room" && store.status !== "open";
  if (!el) {
    el = h("div", { id: "netbanner", class: "netbanner", role: "status" }, h("span", { class: "spinner" }), "Reconnecting");
    document.body.append(el);
  }
  el.classList.toggle("show", show);
}

let wakeLock = null;
let wakeWanted = false;
async function requestWakeLock() {
  wakeWanted = true;
  if (wakeLock || !("wakeLock" in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => (wakeLock = null));
  } catch {
    wakeLock = null;
  }
}
function releaseWakeLock() {
  wakeWanted = false;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

function requireName(input) {
  const name = (input?.value ?? store.name).trim();
  if (!name) {
    toast("Enter your name first.");
    input?.focus();
    return null;
  }
  store.name = name;
  ls.set("cc.name", name);
  return name;
}

// ------------------------------------------------------------------ home

function homeScreen() {
  const nameInput = h("input", {
    id: "name", class: "field", maxLength: 16, value: store.name, placeholder: "Your name",
    autocomplete: "nickname", autocapitalize: "words", spellcheck: false, enterkeyhint: "done",
    oninput: (e) => ls.set("cc.name", (store.name = e.target.value)),
  });
  const best = Number(ls.get(bestKey(store.level)) ?? 0);
  const run = solo.saved();
  const levelPicker = segmented("Solo level", LEVELS, store.level, true, (v) => {
    store.level = v;
    ls.set("cc.level", v);
    rerender();
  });
  const resumeRun = () => {
    if (store.busy) return;
    store.busy = true;
    send({ t: "continue" });
  };
  const newRun = async () => {
    if (run) {
      const ok = await sheet({
        title: "Start a new run?",
        body: `Your saved run (round ${run.round}, ${fmt.points(run.score)} points) will end.`,
        actions: [["Start new run", true, "danger"]],
      });
      if (!ok) return;
    }
    const name = requireName(nameInput);
    if (!name || store.busy) return;
    store.busy = true;
    send({ t: "create", mode: "solo", name, settings: { level: store.level } });
  };
  const continueCard = run ? h("button", { class: "btn primary split continue", type: "button", onclick: resumeRun },
    h("span", null, "Continue your run"),
    h("span", { class: "btn-meta" }, `${levelName(run.level)} · Round ${run.round} · ${run.lives} ${run.lives === 1 ? "life" : "lives"} · ${fmt.points(run.score)} pts`)) : null;
  const create = (mode) => {
    const name = requireName(nameInput);
    if (!name || store.busy) return;
    store.busy = true;
    send({ t: "create", mode, name, settings: store.settings });
  };
  const el = h("main", { class: "screen home" },
    wordmark(),
    h("section", { class: "hero" },
      h("h1", { class: "display" }, "Which happened ", h("em", null, "closer"), " in time?"),
      h("p", { class: "lede" }, "Each round names one famous moment and two others. Pick the one nearer to it in time. Right answers score, fast right answers score more."),
      example()),
    net.offline ? h("section", { class: "home-actions" },
      continueCard,
      h("label", { class: "label", for: "name" }, "Your name"),
      nameInput,
      levelPicker,
      h("button", { class: ["btn split", run ? "secondary" : "primary"], type: "button", onclick: newRun },
        h("span", null, run ? "New solo run" : "Play solo"),
        h("span", { class: "btn-meta" }, best ? `Best ${fmt.points(best)}` : "Endless, three lives")),
      h("p", { class: "muted small center" }, "Party games, where friends join on their own phones, run on the game server.")) :
    h("section", { class: "home-actions" },
      continueCard,
      h("label", { class: "label", for: "name" }, "Your name"),
      nameInput,
      button("Host a game", () => create("party")),
      button("Join a game", () => { store.screen = "join"; render(); }, "secondary"),
      levelPicker,
      h("button", { class: "btn ghost", type: "button", onclick: newRun },
        h("span", null, run ? "New solo run" : "Play solo"),
        h("span", { class: "btn-meta" }, best ? `Best ${fmt.points(best)}` : "Endless, three lives"))),
    h("footer", { class: "foot" },
      store.questions ? `${fmt.points(store.questions)} questions. ` : "",
      "Every date is traced to Wikidata and checked by an independent program."));
  return { el };
}

function example() {
  const sol = {
    answer: "C",
    a: { subject: "Cleopatra", predicate: "died", date: "30 BCE", year: -29 },
    b: { the: true, subject: "Great Pyramid of Giza", predicate: "was built", date: "c. 2560 BCE", year: -2559 },
    c: { subject: "Apollo 11", predicate: "landed on the Moon", date: "20 July 1969", year: 1969.55 },
    gapB: 2530, gapC: 1998,
  };
  return h("figure", { class: "example" },
    h("p", { class: "example-q" }, "Closer in time to when ", h("b", null, "Cleopatra died"), ": when the Great Pyramid was built, or when Apollo 11 landed on the Moon?"),
    timeline(sol),
    h("figcaption", { class: "example-a" }, "The Moon landing, by about 530 years."));
}

// ------------------------------------------------------------------ join

function joinScreen() {
  const code = h("input", {
    id: "code", class: "field code-field", maxLength: 4, value: store.joinCode, placeholder: "ABCD",
    autocomplete: "off", autocapitalize: "characters", spellcheck: false, inputMode: "text", enterkeyhint: "go",
    autofocus: !store.joinCode,
    oninput: (e) => (e.target.value = store.joinCode = e.target.value.toUpperCase().replace(/[^A-Z]/g, "")),
  });
  const nameInput = h("input", {
    id: "name", class: "field", maxLength: 16, value: store.name, placeholder: "Your name",
    autocomplete: "nickname", autocapitalize: "words", spellcheck: false, enterkeyhint: "go",
    autofocus: !!store.joinCode,
  });
  const join = (e) => {
    e?.preventDefault();
    if (store.busy) return;
    if (store.joinCode.length !== 4) {
      toast("Room codes have four letters.");
      code.focus();
      return;
    }
    const name = requireName(nameInput);
    if (!name) return;
    store.busy = true;
    send({ t: "join", code: store.joinCode, name });
  };
  const el = h("main", { class: "screen join" },
    h("header", { class: "topbar plain" },
      h("button", { class: "iconbtn", type: "button", "aria-label": "Back", onclick: () => { store.screen = "home"; setPath("/"); render(); } }, icon("back")),
      h("div", { class: "topbar-mid" }), h("div")),
    h("h1", { class: "title" }, "Join a game"),
    h("p", { class: "lede" }, "Ask the host for the four-letter code on their screen."),
    h("form", { class: "stack", onsubmit: join },
      h("label", { class: "label", for: "code" }, "Room code"), code,
      h("label", { class: "label", for: "name" }, "Your name"), nameInput,
      h("button", { class: "btn primary", type: "submit" }, "Join")));
  return { el };
}

function loadingScreen() {
  return { el: h("main", { class: "screen center" }, h("span", { class: "spinner big" }), h("p", { class: "muted" }, "Connecting")) };
}

// ------------------------------------------------------------------ lobby

function lobbyScreen() {
  const players = h("ul", { class: "players" });
  const count = h("span", { class: "count" });
  const settings = h("div", { class: "settings" });
  const action = h("div", { class: "sticky-actions" });
  const s0 = store.state;
  const url = `${location.origin}/${s0.code}`;

  const el = h("main", { class: "screen lobby" },
    topbar(s0, { left: h("span", { class: "muted" }, "Lobby") }),
    h("section", { class: "room-code" },
      h("span", { class: "label" }, "Room code"),
      h("div", { class: "code-letters", "aria-label": `Room code ${s0.code.split("").join(" ")}` },
        s0.code.split("").map((ch) => h("span", null, ch))),
      h("p", { class: "muted small" }, "Friends join at ", h("b", null, location.host), " with this code, or from your link."),
      h("div", { class: "invite" },
        button([icon("copy"), "Copy link"], async () => {
          try {
            await navigator.clipboard.writeText(url);
            toast("Link copied.");
          } catch {
            toast(url);
          }
        }, "secondary small"),
        navigator.share ? button([icon("share"), "Share"], () => navigator.share({ title: "Closer Call", text: `Join my game of Closer Call. Code ${s0.code}`, url }).catch(() => {}), "secondary small") : null)),
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "Players"), count),
      players),
    h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "Game")), settings),
    h("section", { class: "panel howto" },
      h("h2", { class: "panel-title" }, "How to play"),
      h("ol", null,
        h("li", null, "Each round names one event, and two more."),
        h("li", null, "Pick the one that happened closer in time to the first. You have 20 seconds."),
        h("li", null, "A right answer scores 500, plus up to 500 for speed and a bonus for streaks. The last round counts double."))),
    action);

  function update(s) {
    count.textContent = `${s.players.length} of 16`;
    fill(players, ...s.players.map((p) =>
      h("li", { class: ["player", !p.connected && "away"] }, avatar(p),
        h("span", { class: "player-name" }, p.name),
        p.id === s.you ? h("span", { class: "badge" }, "You") : null,
        p.id === s.hostId ? h("span", { class: "badge host" }, "Host") : null,
        !p.connected ? h("span", { class: "badge muted" }, "Away") : null)));
    const host = isHost(s);
    fill(settings, 
      segmented("Length", [5, 10, 15].map((n) => ({ value: n, label: `${n} rounds`, meta: LENGTH_INFO[n] })), s.settings.rounds, host,
        (v) => changeSettings({ rounds: v })),
      segmented("Questions", [
        { value: "classic", label: "Classic", meta: "Dates most people know" },
        { value: "buff", label: "Buff", meta: "Deeper cuts" },
      ], s.settings.deck, host, (v) => changeSettings({ deck: v })),
      host ? null : h("p", { class: "muted small" }, "The host chooses these."));
    const hostName = s.players.find((p) => p.id === s.hostId)?.name ?? "the host";
    fill(action, host
      ? h("div", { class: "stack tight" },
        button(s.players.length < 2 ? "Start anyway" : `Start game`, () => send({ t: "start" })),
        s.players.length < 2 ? h("p", { class: "muted small center" }, "Waiting for players to join. You can start alone to try it.") : null)
      : h("p", { class: "waiting" }, h("span", { class: "spinner" }), `Waiting for ${hostName} to start`));
  }
  return { el, update };
}

function changeSettings(partial) {
  const next = { ...store.state.settings, ...partial };
  store.settings = next;
  ls.set("cc.settings", JSON.stringify(next));
  send({ t: "settings", ...next });
}

function segmented(label, options, value, enabled, onpick) {
  return h("div", { class: "field-group" },
    h("span", { class: "label" }, label),
    h("div", { class: "seg", role: "radiogroup", "aria-label": label },
      options.map((o) => h("button", {
        class: ["seg-opt", o.value === value && "on"], type: "button", role: "radio",
        "aria-checked": String(o.value === value), disabled: !enabled,
        onclick: () => o.value !== value && onpick(o.value),
      }, h("span", { class: "seg-label" }, o.label), h("span", { class: "seg-meta" }, o.meta)))));
}

// ------------------------------------------------------------------ countdown

function countdownScreen() {
  const s = store.state;
  const num = h("div", { class: "count-num", "aria-live": "polite" }, "3");
  const el = h("main", { class: "screen countdown" },
    topbar(s, { right: s.mode === "solo" ? lives(s) : null }),
    h("div", { class: "count-wrap" },
      h("p", { class: "eyebrow" }, s.mode === "solo" ? `Solo run · ${levelName(s.settings.level)}` : `${s.settings.rounds} rounds · ${s.settings.deck === "buff" ? "Buff" : "Classic"}`),
      num,
      h("p", { class: "muted" }, s.mode === "solo" ? "Three wrong answers and the run ends." : "Get ready")));
  let last = null;
  return {
    el,
    tick(st) {
      const left = Math.max(0, st.phaseEndsAt - now());
      const n = Math.max(1, Math.ceil((left - 400) / 1000));
      if (n !== last) {
        last = n;
        num.textContent = String(n);
        num.classList.remove("pop");
        void num.offsetWidth;
        num.classList.add("pop");
      }
    },
  };
}

// ------------------------------------------------------------------ question

function questionScreen() {
  const s = store.state;
  const r = s.round;
  let chosen = r.yourAnswer;
  const bar = h("div", { class: "timer-fill" });
  const secs = h("span", { class: "timer-secs" });
  const status = h("div", { class: "answered" });
  const right = h("div", { class: "topbar-right" });

  const option = (key) => h("button", {
    class: "option", type: "button", "data-choice": key,
    "aria-label": `${fmt.cardText(r.prompt[key.toLowerCase()])}`,
    onclick: () => pick(key),
  }, card(r.prompt[key.toLowerCase()]), h("span", { class: "lock" }, icon("check"), "Locked in"));
  const optB = option("B");
  const optC = option("C");

  function pick(key) {
    if (chosen || now() > r.deadline + 250) return;
    chosen = key;
    navigator.vibrate?.(12);
    send({ t: "answer", n: r.n, choice: key });
    paint(store.state);
  }

  const el = h("main", { class: ["screen question", r.finalRound && "final-round"] },
    h("header", { class: "topbar" },
      h("button", { class: "iconbtn", type: "button", "aria-label": "Leave game", onclick: confirmLeave }, icon("cross")),
      h("div", { class: "topbar-mid" }, roundLabel(s)),
      right),
    h("div", { class: "timer", role: "timer" }, h("div", { class: "timer-track" }, bar), secs),
    r.finalRound ? h("p", { class: "final-flag" }, "Final round · double points") : null,
    h("section", { class: "prompt" },
      h("p", { class: "prompt-lead" }, r.prompt.a.predicate ? "Which happened closer in time to when" : "Which happened closer in time to"),
      card(r.prompt.a, { anchor: true })),
    h("section", { class: "options" }, optB, h("span", { class: "or" }, "or"), optC),
    status);

  function paint(st) {
    const rr = st.round;
    chosen = chosen ?? rr.yourAnswer;
    for (const [btn, key] of [[optB, "B"], [optC, "C"]]) {
      btn.classList.toggle("chosen", chosen === key);
      btn.classList.toggle("dim", !!chosen && chosen !== key);
      btn.disabled = !!chosen;
      btn.setAttribute("aria-pressed", String(chosen === key));
    }
    fill(right, st.mode === "solo" ? lives(st) : scorePill(st));
    if (st.mode === "solo") {
      fill(status, h("span", { class: "muted small" }, chosen ? "Locked in" : `${fmt.points(me(st)?.score ?? 0)} points`));
    } else {
      const active = st.players.filter((p) => p.connected);
      fill(status, 
        h("div", { class: "answered-avatars" }, active.map((p) => h("span", { class: ["dot", p.answered && "in"] }, avatar(p, "sm")))),
        h("span", { class: "muted small" }, rr.closing ? "Everyone is in" : `${rr.answered} of ${active.length} locked in`));
    }
  }

  let urgent = false;
  return {
    el,
    update: paint,
    tick(st) {
      const rr = st.round;
      const left = Math.max(0, rr.deadline - now());
      bar.style.transform = `scaleX(${left / rr.limitMs})`;
      secs.textContent = String(Math.ceil(left / 1000));
      const u = left < 5000;
      if (u !== urgent) {
        urgent = u;
        el.classList.toggle("urgent", u);
      }
      if (left <= 0 && !chosen) {
        optB.disabled = optC.disabled = true;
      }
    },
  };
}

// ------------------------------------------------------------------ reveal

function revealScreen() {
  const s = store.state;
  const rv = s.reveal;
  const sol = rv.solution;
  const mine = rv.picks[s.you];
  const progress = h("div", { class: "progress-fill" });
  const nextLabel = h("span", { class: "muted small" });
  const solo = s.mode === "solo";
  if (solo) nextLabel.textContent = "Your run is saved. Come back any time.";

  const result = !mine
    ? h("div", { class: "result neutral" }, h("span", { class: "result-word" }, "Watching this round"))
    : mine.correct
      ? h("div", { class: "result good", role: "status" },
        icon("check", "result-icon"),
        h("span", { class: "result-word" }, "Correct"),
        h("span", { class: "result-points" }, `+${fmt.points(mine.points)}`),
        h("span", { class: "result-detail" }, breakdown(mine)))
      : h("div", { class: "result bad", role: "status" },
        icon("cross", "result-icon"),
        h("span", { class: "result-word" }, mine.choice ? "Not this time" : "Out of time"),
        solo ? h("span", { class: "result-detail" }, s.lives > 0 ? `${s.lives} ${s.lives === 1 ? "life" : "lives"} left` : "Run over") : null);

  const el = h("main", { class: "screen reveal" },
    h("header", { class: "topbar" },
      h("button", { class: "iconbtn", type: "button", "aria-label": "Leave game", onclick: confirmLeave }, icon("cross")),
      h("div", { class: "topbar-mid" }, roundLabel(s)),
      h("div", { class: "topbar-right" }, solo ? lives(s) : scorePill(s))),
    result,
    h("section", { class: "solution" }, timeline(sol), solutionRows(sol, solo ? null : rv.picks, s)),
    solo ? null : miniStandings(s, rv),
    h("footer", { class: "reveal-foot" },
      solo ? null : h("div", { class: "progress" }, progress),
      h("div", { class: "reveal-next" },
        nextLabel,
        solo ? button(rv.over ? "See results" : "Next round", () => send({ t: "skip" }), "primary small", { autofocus: true }) : null)));

  return {
    el,
    tick(st) {
      if (solo) return;
      const total = 12000;
      const left = Math.max(0, st.phaseEndsAt - now());
      progress.style.transform = `scaleX(${Math.min(1, left / total)})`;
      const secsLeft = Math.ceil(left / 1000);
      nextLabel.textContent = rv.over ? `Results in ${secsLeft}` : `Next round in ${secsLeft}`;
    },
  };
}

function breakdown(g) {
  const parts = [`${fmt.points(g.base)} right`];
  if (g.speed) parts.push(`${fmt.points(g.speed)} speed`);
  if (g.streakBonus) parts.push(`${fmt.points(g.streakBonus)} streak`);
  return parts.join(" + ");
}

/** Where the three events sit in time, with the two gaps drawn as brackets. */
function timeline(sol) {
  const ys = [sol.a.year, sol.b.year, sol.c.year];
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || 1;
  lo -= span * 0.08;
  hi += span * 0.08;
  const x = (y) => ((y - lo) / (hi - lo)) * 100;
  const [gB, gC] = fmt.gapPair(sol.gapB, sol.gapC);
  const marks = [
    { key: "a", y: sol.a.year, label: fmt.shortDate(sol.a.date) },
    { key: "b", y: sol.b.year, label: fmt.shortDate(sol.b.date) },
    { key: "c", y: sol.c.year, label: fmt.shortDate(sol.c.date) },
  ].sort((p, q) => p.y - q.y);
  // Labels that would overlap go up a row.
  let prevX = -100, row = 0;
  for (const m of marks) {
    m.x = x(m.y);
    row = m.x - prevX < 22 ? row + 1 : 0;
    m.row = Math.min(row, 2);
    prevX = m.x;
  }
  const bracket = (key, text, depth) => {
    const x1 = x(sol.a.year), x2 = x(sol[key].year);
    const left = Math.min(x1, x2), width = Math.abs(x2 - x1);
    const good = sol.answer === key.toUpperCase();
    return h("div", {
      class: ["bracket", good ? "good" : "other", `depth-${depth}`],
      style: { left: `${left}%`, width: `max(${width}%, 2px)` },
    }, h("span", { class: "bracket-label", style: labelPlacement(left, width) }, text));
  };
  const goodKey = sol.answer.toLowerCase();
  const otherKey = goodKey === "b" ? "c" : "b";
  return h("div", { class: "timeline", "aria-hidden": "true" },
    h("div", { class: "tl-dates" }, marks.map((m) =>
      h("span", { class: ["tl-date", `row-${m.row}`, m.key === "a" && "anchor"], style: { left: `${m.x}%` } }, m.label))),
    h("div", { class: "tl-axis" }, marks.map((m) =>
      h("span", { class: ["tl-mark", m.key === "a" ? "anchor" : m.key === goodKey ? "good" : "other"], style: { left: `${m.x}%` } }))),
    bracket(goodKey, goodKey === "b" ? gB : gC, 1),
    bracket(otherKey, otherKey === "b" ? gB : gC, 2));
}

function labelPlacement(left, width) {
  // Keep a bracket's label on screen: centred when there is room, else pinned to an edge.
  const centre = left + width / 2;
  if (centre < 18) return { left: `${-left}%`, transform: "none", textAlign: "left" };
  if (centre > 82) return { right: `${-(100 - left - width)}%`, left: "auto", transform: "none", textAlign: "right" };
  return {};
}

function solutionRows(sol, picks, s) {
  const [gB, gC] = fmt.gapPair(sol.gapB, sol.gapC);
  const who = (key) => {
    if (!picks) return null;
    const list = Object.entries(picks).filter(([, p]) => p.choice === key);
    if (!list.length) return null;
    return h("span", { class: "pickers" }, list.map(([id, p]) => avatar({ ...p, id }, "xs")));
  };
  const row = (key, gap) => {
    const c = sol[key];
    const good = sol.answer === key.toUpperCase();
    const mine = s && picks?.[s.you]?.choice === key.toUpperCase();
    return h("div", { class: ["sol-row", good ? "good" : "other", mine && "mine"] },
      h("span", { class: ["sol-key", key === "a" ? "anchor" : good ? "good" : "other"] }),
      h("div", { class: "sol-main" },
        h("span", { class: "sol-title" }, fmt.cardText(c)),
        h("span", { class: "sol-date" }, c.date, gap ? h("span", { class: "sol-gap" }, ` · ${gap} apart`) : null)),
      h("div", { class: "sol-side" }, good ? h("span", { class: "sol-check" }, icon("check")) : null, who(key.toUpperCase())));
  };
  return h("div", { class: "sol-rows" },
    row("a", null),
    row("b", gB),
    row("c", gC),
    h("p", { class: "sol-note" },
      sol.surprise ? h("span", { class: "chip" }, "Trick question") : null,
      `Closer by about ${fmt.margin(sol.gapB, sol.gapC)}.`));
}

function miniStandings(s, rv) {
  const order = standings(s.players);
  const myIndex = order.findIndex((p) => p.id === s.you);
  const shown = order.slice(0, 5);
  if (myIndex >= 5) shown.push(order[myIndex]);
  return h("section", { class: "mini-standings" },
    h("ol", null, shown.map((p) => {
      const g = rv.picks[p.id];
      const rank = order.findIndex((q) => q.score === p.score) + 1;
      return h("li", { class: ["stand-row", p.id === s.you && "me"] },
        h("span", { class: "rank" }, rank),
        avatar(p, "sm"),
        h("span", { class: "stand-name" }, p.name),
        g?.points ? h("span", { class: "gain" }, `+${fmt.points(g.points)}`) : h("span", { class: "gain none" }, "—"),
        h("span", { class: "stand-score" }, fmt.points(p.score)));
    })));
}

// ------------------------------------------------------------------ final: party

function partyFinalScreen() {
  const s = store.state;
  const order = standings(s.players);
  const history = s.final.history;
  const myRank = rankOf(s);
  const mine = me(s);
  const answered = history.map((r) => r.picks[s.you]).filter(Boolean);
  const times = answered.filter((p) => p.correct).map((p) => p.ms);
  const action = h("div", { class: "sticky-actions" });
  const reviewList = h("div", { class: "review-list" });
  const tabs = h("div", { class: "tabs", role: "tablist" });
  store.reviewFilter = "all";

  const podium = order.slice(0, 3);
  const el = h("main", { class: "screen final" },
    topbar(s, { left: h("span", { class: "muted" }, "Final standings") }),
    h("section", { class: "podium" },
      podium.map((p, i) => h("div", { class: ["podium-spot", `place-${i + 1}`, p.id === s.you && "me"] },
        avatar(p, "lg"),
        h("span", { class: "podium-name" }, p.name),
        h("span", { class: "podium-score" }, fmt.points(p.score)),
        h("span", { class: "podium-step" }, fmt.ordinal(order.findIndex((q) => q.score === p.score) + 1))))),
    order.length > 3 ? h("ol", { class: "standings", start: 4 }, order.slice(3).map((p) =>
      h("li", { class: ["stand-row", p.id === s.you && "me"] },
        h("span", { class: "rank" }, order.findIndex((q) => q.score === p.score) + 1),
        avatar(p, "sm"), h("span", { class: "stand-name" }, p.name), h("span", { class: "stand-score" }, fmt.points(p.score))))) : null,
    h("section", { class: "stats" },
      stat("Your place", mine ? fmt.ordinal(myRank) : "—"),
      stat("Right", `${mine?.correct ?? 0} of ${history.length}`),
      stat("Best streak", String(Math.max(0, ...answered.map((p) => p.streak ?? 0)))),
      stat("Avg. time", times.length ? fmt.seconds(times.reduce((a, b) => a + b, 0) / times.length) : "—")),
    h("section", { class: "review" },
      h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "Round by round"), tabs),
      reviewList),
    action);

  function paintReview() {
    const missed = history.filter((r) => !r.picks[s.you]?.correct);
    fill(tabs, 
      tab("All", "all", history.length),
      tab("Missed", "missed", missed.length));
    const list = store.reviewFilter === "missed" ? missed : history;
    fill(reviewList, ...(list.length ? list.map((r) => reviewItem(r, s, false)) : [h("p", { class: "muted center pad" }, "Nothing missed. Well played.")]));
  }
  function tab(label, key, n) {
    return h("button", {
      class: ["tab", store.reviewFilter === key && "on"], type: "button", role: "tab", "aria-selected": String(store.reviewFilter === key),
      onclick: () => { store.reviewFilter = key; paintReview(); },
    }, label, h("span", { class: "tab-count" }, n));
  }
  paintReview();

  function update(st) {
    const hostName = st.players.find((p) => p.id === st.hostId)?.name ?? "the host";
    fill(action, isHost(st)
      ? h("div", { class: "row-actions" },
        button("Settings", () => send({ t: "lobby" }), "secondary"),
        button("Play again", () => send({ t: "start" })))
      : h("p", { class: "waiting" }, h("span", { class: "spinner" }), `Waiting for ${hostName} to start the next game`));
  }
  return { el, update };
}

function stat(label, value) {
  return h("div", { class: "stat" }, h("span", { class: "stat-value" }, value), h("span", { class: "stat-label" }, label));
}

function reviewItem(r, s, solo) {
  const mine = r.picks[s.you];
  const sol = r.solution;
  const total = Object.keys(r.picks).length;
  const right = Object.values(r.picks).filter((p) => p.correct).length;
  const verdict = !mine
    ? h("span", { class: "verdict neutral" }, "Not played")
    : mine.correct
      ? h("span", { class: "verdict good" }, icon("check"), `+${fmt.points(mine.points)}`)
      : h("span", { class: "verdict bad" }, icon("cross"), mine.choice ? "Missed" : "Out of time");
  return h("article", { class: ["review-item", mine?.correct ? "good" : "bad"] },
    h("header", { class: "review-head" },
      h("span", { class: "review-round" }, `Round ${r.n}`, r.multiplier > 1 ? " · double" : ""),
      verdict),
    h("p", { class: "review-q" }, sol.a.predicate ? "Closer in time to when " : "Closer in time to ", h("b", null, fmt.cardText(sol.a, false)), "?"),
    solutionRows(sol, solo ? null : r.picks, s),
    h("footer", { class: "review-foot" },
      solo ? null : h("span", { class: "muted small" }, `${right} of ${total} got it`),
      h("span", { class: "sources" }, [sol.a, sol.b, sol.c].filter((c) => c.wiki).map((c) =>
        h("a", { href: `https://en.wikipedia.org/wiki/${encodeURIComponent(c.wiki.replace(/ /g, "_"))}`, target: "_blank", rel: "noopener" }, fmt.subjectText(c))))));
}

// ------------------------------------------------------------------ final: solo

function maybeSaveBest(s, quiet = false) {
  const score = me(s)?.score ?? 0;
  const key = bestKey(s.settings?.level);
  const best = Number(ls.get(key) ?? 0);
  if (score > best) {
    ls.set(key, String(score));
    return !quiet;
  }
  return false;
}

function soloFinalScreen() {
  const s = store.state;
  const history = s.final.history;
  const prevBest = Number(ls.get(bestKey(s.settings?.level)) ?? 0);
  const newBest = maybeSaveBest(s);
  const mine = me(s);
  const missed = history.filter((r) => !r.picks[s.you]?.correct);
  const reviewList = h("div", { class: "review-list" });
  const tabs = h("div", { class: "tabs", role: "tablist" });
  store.reviewFilter = "missed";

  const el = h("main", { class: "screen final solo-final" },
    topbar(s, { left: h("span", { class: "muted" }, `Run over · ${levelName(s.settings?.level)}`) }),
    h("section", { class: "solo-score" },
      newBest ? h("span", { class: "chip accent" }, "New personal best") : h("span", { class: "eyebrow" }, "Final score"),
      h("span", { class: "big-score" }, fmt.points(mine?.score ?? 0)),
      newBest
        ? (prevBest ? h("span", { class: "muted" }, `Previous best ${fmt.points(prevBest)}`) : null)
        : h("span", { class: "muted" }, `Best ${fmt.points(prevBest)}`)),
    h("section", { class: "stats" },
      stat("Rounds", String(history.length)),
      stat("Right", String(mine?.correct ?? 0)),
      stat("Best streak", String(Math.max(0, ...history.map((r) => r.picks[s.you]?.streak ?? 0))))),
    h("section", { class: "review" },
      h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "What you missed"), tabs),
      reviewList),
    h("div", { class: "sticky-actions" },
      h("div", { class: "row-actions" },
        button("Home", () => { send({ t: "leave" }); store.state = null; store.screen = "home"; render(); }, "secondary"),
        button("Play again", () => send({ t: "start" })))));

  function paintReview() {
    fill(tabs, tab("Missed", "missed", missed.length), tab("All", "all", history.length));
    const list = store.reviewFilter === "missed" ? missed : history;
    fill(reviewList, ...list.map((r) => reviewItem(r, s, true)));
  }
  function tab(label, key, n) {
    return h("button", {
      class: ["tab", store.reviewFilter === key && "on"], type: "button", role: "tab", "aria-selected": String(store.reviewFilter === key),
      onclick: () => { store.reviewFilter = key; paintReview(); },
    }, label, h("span", { class: "tab-count" }, n));
  }
  paintReview();
  return { el };
}

render();
