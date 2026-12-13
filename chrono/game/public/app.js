import { Net } from "./net.js";
import { Solo } from "./solo.js";
import { Daily, history as dailyHistory, shareText, streaks, localDay, roundsOn, dailySteps } from "./daily.js";
import { h, icon } from "./dom.js";
import * as fmt from "./format.js";
import * as sound from "./sound.js";
import { nameProblem } from "./names.js";
import * as metrics from "./metrics.js";
import { TOPICS, topicOf } from "./deck-core.js";

// ------------------------------------------------------------------ state

// Player seals in historical pigments: vermilion, verdigris, ultramarine, ochre, madder, Prussian
// blue, olive, sepia, indigo, carmine, umber, slate. All carry white initials at 4.5:1 or better.
const COLORS = ["#C2410C", "#0F7B5A", "#2F55D4", "#8B3FD9", "#C0266D", "#0E7490",
  "#A15C00", "#4D7C0F", "#5B4FD6", "#B3261E", "#1D4ED8", "#6D28D9"];
const LEVELS = [
  { value: "easy", label: "Easy", meta: "Famous" },
  { value: "normal", label: "Normal", meta: "Builds up" },
  { value: "hard", label: "Hard", meta: "Deeper" },
  { value: "expert", label: "Expert", meta: "Buff only" },
];
const levelName = (v) => (LEVELS.find((l) => l.value === v) ?? LEVELS[1]).label;
// Normal keeps the key the best score always had.
// Each topic keeps its own best, beside the mixed one.
const bestKey = (level, topic) => (level && level !== "normal" ? `cc.best.${level}` : "cc.best") + (topic && topic !== "all" ? `.${topic}` : "");
/** " · Film & TV" after a mode name, or nothing for every topic. */
const topicSuffix = (topic) => (topic && topic !== "all" ? ` · ${topicOf(topic).label}` : "");
const PARTY_DIFFICULTIES = [
  { value: "normal", label: "Normal", meta: "Famous moments" },
  { value: "hard", label: "Hard", meta: "Closer calls" },
  { value: "insane", label: "Insane", meta: "Deep cuts, 20 s" },
];
const difficultyName = (v) => (PARTY_DIFFICULTIES.find((d) => d.value === v) ?? PARTY_DIFFICULTIES[0]).label;
/** "Today’s five" */
const todaysN = (n) => `Today’s ${["", "one", "two", "three", "four", "five", "six"][n] ?? n}`;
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
  settings: { rounds: 10, difficulty: "normal", topic: "all", ...(readJSON("cc.settings") ?? {}) },
  daily: null, // the Daily Challenge in progress: see openDaily()
  level: ls.get("cc.level") ?? "normal",
  topic: TOPICS.some((t) => t.value === ls.get("cc.topic")) ? ls.get("cc.topic") : "all",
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
metrics.start(!net.offline);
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
  if (store.screen === "daily") return `daily|${store.daily?.phase}|${store.daily?.n ?? ""}`;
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
  if (store.screen === "daily") return dailyScreenFor();
  const s = store.state;
  if (!s) return loadingScreen;
  if (s.phase === "lobby") return lobbyScreen;
  if (s.phase === "countdown") return countdownScreen;
  if (s.phase === "question") return questionScreen;
  if (s.phase === "reveal") return revealScreen;
  return s.mode === "solo" ? soloFinalScreen : partyFinalScreen;
}

function frame() {
  current.screen?.tick?.(store.screen === "daily" ? store.daily : store.state);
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
    // Two moments on a line, almost touching: the one in question (signal) and the nearer one.
    html: '<svg viewBox="0 0 46 24"><rect x="1.5" y="9.5" width="43" height="5" rx="2.5" fill="#e9dbbd" stroke="#1a1612" stroke-width="2"/><circle class="p1 acc-fill" cx="15.5" cy="12" r="7.5" stroke="#1a1612" stroke-width="2.5"/><circle class="p2" cx="31" cy="12" r="7.5" fill="#fff6e3" stroke="#1a1612" stroke-width="2.5"/></svg>',
  });
}

function soundToggle() {
  const btn = h("button", { class: "sound-toggle", type: "button" });
  const paint = () => {
    const on = sound.soundOn();
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? "Sound is on. Turn it off" : "Sound is off. Turn it on");
    fill(btn, icon(on ? "soundOn" : "soundOff"), h("span", { class: "sound-word" }, on ? "Sound on" : "Sound off"));
  };
  btn.addEventListener("click", () => {
    sound.setSound(!sound.soundOn());
    paint();
  });
  paint();
  return btn;
}

function wordmark() {
  return h("div", { class: "brand" }, brandMark(), h("span", { class: "brand-name" }, "Nigh"));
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

/** The clock as a ruler: a tick a second, the inked part is the time left. */
function timerRuler(fillEl, limitMs) {
  return h("div", { class: "timer-track", style: { "--ticks": String(Math.max(1, Math.round(limitMs / 1000))) } },
    h("div", { class: "timer-ticks" }), fillEl);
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
  const problem = nameProblem(name);
  if (problem) {
    toast(problem);
    input?.setAttribute("aria-invalid", "true");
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
    oninput: (e) => { ls.set("cc.name", (store.name = e.target.value)); e.target.removeAttribute("aria-invalid"); },
  });
  const create = (mode, settings) => {
    const name = mode === "solo" ? (nameInput.value.trim() || "You") : requireName(nameInput);
    if (!name || store.busy) return;
    store.busy = true;
    send({ t: "create", mode, name, settings });
  };

  // ---- The Daily: the reason to come back each day.
  const today = localDay();
  const played = dailyHistory()[today];
  const doneResults = (played?.results ?? []).filter(Boolean);
  const rounds = roundsOn(today);
  const doneToday = doneResults.length >= rounds;
  const streak = streaks(today);
  const right = doneResults.filter((r) => r.correct).length;
  const nextIn = h("span", { class: "next-in" }, `Next one in ${untilMidnight()}`);
  const slots = h("span", { class: "slots", "aria-label": doneToday ? `${right} of ${rounds} right` : `${todaysN(rounds)} questions` },
    Array.from({ length: rounds }, (_, i) => {
      const r = played?.results?.[i];
      return h("span", { class: ["slot", r && (r.correct ? "good" : "bad")], style: { "--i": String(i) } });
    }));
  const dayLabel = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
  const dailyCard = h("section", { class: "mode mode-daily", "aria-labelledby": "daily-title" },
    h("div", { class: "daily-top" },
      h("span", null, played?.number ? `Daily No. ${played.number}` : "Daily"),
      h("span", null, dayLabel)),
    h("h2", { class: "daily-headline", id: "daily-title" },
      doneToday ? `${right} of ${rounds}` : played ? "Keep going" : todaysN(rounds)),
    h("div", { class: "slot-row" }, slots, h("span", { class: "lid-art", "aria-hidden": "true", html: LID_ART })),
    streak.current
      ? h("div", { class: "streak-row" }, h("span", { class: "streak-num" }, String(streak.current)),
        h("span", { class: "streak-text" }, doneToday ? "day streak. See you tomorrow." : "day streak. Keep it alive."))
      : h("p", { class: "daily-line" }, doneToday ? "Come back tomorrow to start a streak." : rounds === 5 ? "Very easy to insane. 25 seconds each. One go." : "25 seconds each. One go. Same three for everyone."),
    doneToday
      ? [
        h("div", { class: "btn-row" },
          button("Share", () => shareDaily(played.number, today, doneResults), "rubric"),
          button("See how everyone did", () => openDaily(), "secondary")),
        nextIn,
      ]
      : button(played ? "Carry on" : "Play", () => openDaily(), "rubric"));

  // ---- ii. With friends
  const friendsCard = h("section", { class: "mode mode-friends", "aria-labelledby": "friends-title" },
    h("h2", { class: "rubric-head", id: "friends-title" }, "Play with friends"),
    net.offline
      ? h("p", { class: "mode-body" }, "Up to 16 players, each on their own phone, through the game server. Not available in this preview.")
      : [
        h("p", { class: "mode-body" }, "Same room, everyone on their own phone. Up to 16."),
        h("div", { class: "name-row" }, h("label", { class: "label sr", for: "name" }, "Your name"), nameInput),
        h("div", { class: "btn-row" },
          button("Host a game", () => create("party", store.settings)),
          button("Join a game", () => { store.screen = "join"; render(); }, "secondary")),
      ]);

  // ---- iii. Endless (solo)
  const run = solo.saved();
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
    metrics.track("solo_start");
    create("solo", { level: store.level, topic: store.topic });
  };
  // The best score is per level: shown for the level picked, updated in place when it changes.
  const bestChip = h("span", { class: "best-chip" });
  const showBest = (level) => {
    const b = Number(ls.get(bestKey(level, store.topic)) ?? 0);
    bestChip.textContent = b ? `Best ${fmt.points(b)}` : "";
    bestChip.hidden = !b;
  };
  showBest(store.level);
  const endlessCard = h("section", { class: "mode mode-endless", "aria-labelledby": "endless-title" },
    h("h2", { class: "rubric-head", id: "endless-title" }, "Endless", bestChip),
    h("p", { class: "mode-body" }, "Three lives. It gets harder the longer you last."),
    run ? h("button", { class: "btn primary split continue", type: "button", onclick: resumeRun },
      h("span", null, "Continue your run"),
      h("span", { class: "btn-meta" }, `${levelName(run.level)}${topicSuffix(run.topic)} · Round ${run.round} · ${run.lives} ${run.lives === 1 ? "life" : "lives"} · ${fmt.points(run.score)} pts`)) : null,
    segmented("Level", LEVELS, store.level, true, (v) => {
      store.level = v;
      ls.set("cc.level", v);
      showBest(v);
    }),
    topicPicker(store.topic, true, (v) => {
      store.topic = v;
      ls.set("cc.topic", v);
      showBest(store.level);
    }),
    button(run ? "New run" : "Start a run", newRun, run ? "secondary" : "primary"));

  const el = h("main", { class: "screen home" },
    h("header", { class: "masthead" },
      h("h1", { class: "brand" }, brandMark(), h("span", { class: "brand-name" }, "Nigh")),
      soundToggle()),
    h("p", { class: "tagline" }, "Which happened ", h("b", null, "nearer"), " in time?"),
    dailyCard,
    friendsCard,
    endlessCard,
    h("footer", { class: "colophon" },
      store.questions ? `${fmt.points(store.questions)} questions. ` : "",
      "Every date checked against Wikidata."));
  return {
    el,
    tick() {
      if (doneToday) nextIn.textContent = `Next one in ${untilMidnight()}`;
    },
  };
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
      h("div", { class: "topbar-mid" }, "Nigh"), h("div")),
    h("h1", { class: "title" }, "Join a game"),
    h("p", { class: "lede" }, "Ask the host for the four-letter code on their screen."),
    h("form", { class: "stack", onsubmit: join },
      h("label", { class: "label", for: "code" }, "Room code"), code,
      h("label", { class: "label", for: "name" }, "Your name"), nameInput,
      h("button", { class: "btn primary", type: "submit" }, "Join")));
  return { el };
}

function loadingScreen() {
  return { el: h("main", { class: "screen center" }, h("span", { class: "spinner big" }), h("p", { class: "count-note" }, "One moment")) };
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
      h("span", { class: "caps" }, "Room code"),
      h("div", { class: "code-letters", "aria-label": `Room code ${s0.code.split("").join(" ")}` },
        s0.code.split("").map((ch) => h("span", null, ch))),
      h("p", { class: "lede small" }, "Friends join at ", h("b", null, location.host), " with this code, or from your link."),
      h("div", { class: "invite" },
        button([icon("copy"), "Copy link"], async () => {
          try {
            await navigator.clipboard.writeText(url);
            toast("Link copied.");
          } catch {
            toast(url);
          }
        }, "secondary small"),
        navigator.share ? button([icon("share"), "Share"], () => navigator.share({ title: "Nigh", text: `Join my game of Nigh. Code ${s0.code}`, url }).catch(() => {}), "secondary small") : null)),
    h("section", { class: "panel" },
      h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "Players"), count),
      players),
    h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", { class: "panel-title" }, "Game")), settings),
    h("section", { class: "panel howto" },
      h("h2", { class: "panel-title" }, "How to play"),
      h("ol", null,
        h("li", null, "Each round names one event, and two more."),
        h("li", null, "Pick the one that happened nearer in time to the first. You have 25 seconds."),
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
      segmented("Difficulty", PARTY_DIFFICULTIES, s.settings.difficulty, host, (v) => changeSettings({ difficulty: v })),
      topicPicker(s.settings.topic ?? "all", host, (v) => changeSettings({ topic: v })),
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

/** Topic: a three-by-three grid of tiles, "Everything" first. Changes in place, like segmented(). */
function topicPicker(value, enabled, onpick) {
  let current = value;
  const opts = TOPICS.map((t) => h("button", {
    class: ["topic-opt", t.value === "all" && "all", t.value === value && "on"], type: "button", role: "radio",
    "aria-checked": String(t.value === value), disabled: !enabled, "data-topic": t.value,
    onclick: () => {
      if (t.value === current) return;
      current = t.value;
      opts.forEach((b, i) => {
        const on = TOPICS[i].value === current;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", String(on));
      });
      onpick(t.value);
    },
  }, h("span", { class: "topic-label" }, t.label)));
  return h("div", { class: "field-group" },
    h("span", { class: "label" }, "Topic"),
    h("div", { class: "topics", role: "radiogroup", "aria-label": "Topic" }, opts));
}

function segmented(label, options, value, enabled, onpick) {
  // The choice is shown at once, in place: no redraw of the screen, so nothing moves or scrolls.
  let current = value;
  const opts = options.map((o) => h("button", {
    class: ["seg-opt", o.value === value && "on"], type: "button", role: "radio",
    "aria-checked": String(o.value === value), disabled: !enabled,
    onclick: () => {
      if (o.value === current) return;
      current = o.value;
      opts.forEach((b, i) => {
        const on = options[i].value === current;
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", String(on));
      });
      onpick(o.value);
    },
  }, h("span", { class: "seg-label" }, o.label), h("span", { class: "seg-meta" }, o.meta)));
  return h("div", { class: "field-group" },
    h("span", { class: "label" }, label),
    h("div", { class: "seg", role: "radiogroup", "aria-label": label }, opts));
}

// ------------------------------------------------------------------ countdown

function countdownScreen() {
  const s = store.state;
  const num = h("div", { class: "count-num", "aria-live": "polite" }, "3");
  const el = h("main", { class: "screen countdown" },
    topbar(s, { right: s.mode === "solo" ? lives(s) : null }),
    h("div", { class: "count-wrap" },
      h("p", { class: "eyebrow" }, s.mode === "solo" ? `Solo run · ${levelName(s.settings.level)}${topicSuffix(s.settings.topic)}` : `${s.settings.rounds} rounds · ${difficultyName(s.settings.difficulty)}${topicSuffix(s.settings.topic)}`),
      num,
      h("p", { class: "count-note" }, s.mode === "solo" ? "Three wrong answers and the run ends." : "Which happened nearer in time?")));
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
  const ruler = timerRuler(bar, r.limitMs);
  const right = h("div", { class: "topbar-right" });

  const option = (key) => h("button", {
    class: "option", type: "button", "data-choice": key, "data-key": key === "B" ? "A" : "B",
    "aria-label": `${fmt.cardText(r.prompt[key.toLowerCase()])}`,
    onclick: () => pick(key),
  }, card(r.prompt[key.toLowerCase()]), h("span", { class: "lock" }, icon("check"), "Locked in"));
  const optB = option("B");
  const optC = option("C");

  function pick(key) {
    if (chosen || now() > r.deadline + 250) return;
    chosen = key;
    navigator.vibrate?.(12);
    sound.tap();
    send({ t: "answer", n: r.n, choice: key });
    paint(store.state);
  }

  const el = h("main", { class: ["screen question", r.finalRound && "final-round"] },
    h("header", { class: "topbar" },
      h("button", { class: "iconbtn", type: "button", "aria-label": "Leave game", onclick: confirmLeave }, icon("cross")),
      h("div", { class: "topbar-mid" }, roundLabel(s)),
      right),
    h("div", { class: "timer", role: "timer" }, ruler, secs),
    r.finalRound ? h("p", { class: "final-flag" }, "Final round · double points") : null,
    h("section", { class: "prompt" },
      h("p", { class: "prompt-lead" }, "Which happened nearer in time to"),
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
      bar.style.clipPath = `inset(-4px ${100 - (100 * left) / rr.limitMs}% 0 0)`;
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
  const readyBtn = solo || !mine ? null : h("button", {
    class: "btn secondary small", type: "button",
    onclick: () => { readyBtn.disabled = true; send({ t: "ready" }); },
  }, "Ready");

  const result = !mine
    ? h("div", { class: "result neutral" }, h("span", { class: "stamp" }, "Watching this round"))
    : mine.correct
      ? h("div", { class: "result good", role: "status" },
        h("span", { class: "stamp" }, icon("check"), "Right"),
        countUp(h("span", { class: "result-points" }, "+0"), mine.points, "+"))
      : h("div", { class: "result bad", role: "status" },
        h("span", { class: "stamp" }, icon("cross"), mine.choice ? "Not quite" : "Too slow"),
        pickLine(sol, mine.choice),
        solo ? h("span", { class: "result-detail" }, s.lives > 0 ? `${s.lives} ${s.lives === 1 ? "life" : "lives"} left` : "That was the last life") : null);
  if (mine?.correct) { sound.correct(mine.streak); confettiSoon(result); }

  const el = h("main", { class: "screen reveal" },
    h("header", { class: "topbar" },
      h("button", { class: "iconbtn", type: "button", "aria-label": "Leave game", onclick: confirmLeave }, icon("cross")),
      h("div", { class: "topbar-mid" }, roundLabel(s)),
      h("div", { class: "topbar-right" }, solo ? lives(s) : scorePill(s))),
    result,
    solo ? null : crowdLine(rv),
    h("section", { class: "solution" }, timeline(sol), solutionRows(sol, rv.picks, s, !solo), reportButton(sol, s.mode)),
    solo ? null : roundStandings(s, rv),
    h("footer", { class: "reveal-foot" },
      solo ? null : h("div", { class: "progress" }, progress),
      h("div", { class: "reveal-next" },
        nextLabel,
        solo ? button(rv.over ? "See results" : "Next round", () => send({ t: "skip" }), "primary small", { autofocus: true }) : readyBtn)));

  function paintReady(r) {
    if (!readyBtn) return;
    readyBtn.disabled = !!r.youReady;
    readyBtn.textContent = r.youReady ? `Ready · ${r.ready ?? 0} of ${r.readyOf ?? 0}` : (r.ready ? `Ready (${r.ready} of ${r.readyOf})` : "Ready");
  }
  paintReady(rv);

  return {
    el,
    update(st) {
      if (st.reveal) paintReady(st.reveal);
    },
    tick(st) {
      if (solo) return;
      const total = 12000; // TIMING.reveal in server/room.js
      const left = Math.max(0, st.phaseEndsAt - now());
      progress.style.transform = `scaleX(${Math.min(1, left / total)})`;
      const secsLeft = Math.ceil(left / 1000);
      nextLabel.textContent = rv.over ? `Results in ${secsLeft}` : `Next round in ${secsLeft}`;
    },
  };
}

const LID_ART = '<svg viewBox="0 0 150 60"><rect x="4" y="26" width="160" height="10" rx="5" fill="rgba(255,246,227,0.25)" stroke="#1a1612" stroke-width="2.5"/><g class="lp1"><circle cx="62" cy="31" r="15" fill="#ff4f2b" stroke="#1a1612" stroke-width="3"/></g><g class="lp2"><circle cx="94" cy="31" r="15" fill="#fff6e3" stroke="#1a1612" stroke-width="3"/></g></svg>';

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A year label rolls up to its value like an odometer. */
function rollYear(el, label, delay) {
  const m = String(label).match(/^(\D*)(\d{3,4})(\D*)$/);
  if (!m || reduceMotion()) return el;
  const [, pre, num, post] = m;
  const to = Number(num);
  const from = Math.max(0, to - 60 - Math.round(to * 0.04));
  const t0 = performance.now() + delay;
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / 650));
    el.textContent = pre + String(Math.round(from + (to - from) * (1 - (1 - k) ** 3))).padStart(num.length, "0") + post;
    if (k < 1) requestAnimationFrame(step);
  };
  el.textContent = pre + String(from).padStart(num.length, "0") + post;
  requestAnimationFrame(step);
  return el;
}

const CONFETTI_COLOURS = ["#ff4f2b", "#2340d9", "#19a84f", "#e2a33b", "#e5508f", "#6b4ce6", "#d9a520", "#fff6e3"];
/** Confetti cut from the game's own pieces: pegs, tiles and strips, in the era inks. */
function confetti(from, count = 46) {
  if (reduceMotion()) return;
  const box = from?.getBoundingClientRect?.();
  const ox = box ? box.left + Math.min(box.width, 220) / 2 : innerWidth / 2;
  const oy = box ? box.top + box.height / 2 : innerHeight * 0.35;
  const layer = h("div", { class: "confetti", "aria-hidden": "true" });
  document.body.append(layer);
  for (let i = 0; i < count; i++) {
    const shape = i % 3;
    const size = 9 + Math.random() * 8;
    const piece = h("i", { style: {
      width: `${shape === 2 ? size * 0.5 : size}px`, height: `${shape === 2 ? size * 1.6 : size}px`,
      background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
      borderRadius: shape === 0 ? "50%" : "3px",
    } });
    layer.append(piece);
    const angle = (-Math.PI / 2) + (Math.random() - 0.5) * Math.PI * 1.1;
    const speed = 260 + Math.random() * 320;
    const dx = Math.cos(angle) * speed, dy = Math.sin(angle) * speed;
    const spin = (Math.random() - 0.5) * 900;
    const at = (k) => `translate(${ox + dx * k}px, ${oy + dy * k + 900 * k * k}px) rotate(${spin * k}deg)`;
    piece.animate([
      { transform: at(0), opacity: 1 }, { transform: at(0.35), opacity: 1 },
      { transform: at(0.7), opacity: 1 }, { transform: at(1), opacity: 0 },
    ], { duration: 1300 + Math.random() * 600, easing: "cubic-bezier(.2,.7,.4,1)", fill: "forwards" });
  }
  setTimeout(() => layer.remove(), 2200);
}
function confettiSoon(from, delay = 350, count) {
  setTimeout(() => confetti(from?.querySelector?.(".stamp") ?? from, count), delay);
}

/** Count a number up from zero, easing out, so a score lands rather than appears. */
function countUp(el, to, prefix = "", ms = 700) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = prefix + fmt.points(to);
    return el;
  }
  const t0 = performance.now() + 120;
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / ms));
    el.textContent = prefix + fmt.points(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return el;
}

/** Where the three events sit in time, with the two gaps drawn as brackets. */
function timeline(sol) {
  const ys = [sol.a.year, sol.b.year, sol.c.year];
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || 1;
  lo -= span * 0.1;
  hi += span * 0.1;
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
    // The line is drawn out from the event in question towards the other one.
    return h("div", {
      class: ["bracket", good ? "good" : "other", `depth-${depth}`, x2 >= x1 ? "from-left" : "from-right"],
      style: { left: `${left}%`, width: `max(${width}%, 2px)` },
    }, h("span", { class: "bracket-label", style: labelPlacement(left, width) }, text));
  };
  const goodKey = sol.answer.toLowerCase();
  const otherKey = goodKey === "b" ? "c" : "b";
  return h("div", { class: ["timeline", `rows-${Math.max(...marks.map((m) => m.row))}`], "aria-hidden": "true" },
    h("div", { class: "tl-dates" }, marks.map((m, i) =>
      rollYear(h("span", { class: ["tl-date", `row-${m.row}`, m.key === "a" ? "anchor" : m.key === goodKey ? "good" : "bad"], style: { left: `${m.x}%`, "--i": String(i) } }, m.label), m.label, 520 + i * 180))),
    h("div", { class: "tl-axis" },
      h("div", { class: "tl-ticks" }, rulerTicks(lo, hi).map((t) =>
        h("span", { class: ["tl-tick", t.major && "major"], style: { left: `${x(t.y)}%` } }))),
      marks.map((m, i) =>
        h("span", { class: ["tl-mark", m.key === "a" ? "anchor" : m.key === goodKey ? "good" : "other"], style: { left: `${m.x}%`, "--i": String(i) } }))),
    bracket(goodKey, goodKey === "b" ? gB : gC, 1),
    bracket(otherKey, otherKey === "b" ? gB : gC, 2));
}

/** Graduations for the ruler: about a dozen ticks at a round interval (1, 2 or 5 times a power of ten), longer every fifth. */
function rulerTicks(lo, hi) {
  const raw = (hi - lo) / 12;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((v) => v >= raw);
  const out = [];
  for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) {
    out.push({ y, major: Math.abs(Math.round(y / step)) % 5 === 0 });
  }
  return out;
}

function labelPlacement(left, width) {
  // A short dimension line has no room for its label inside it: write the label just beside it,
  // on whichever side has more space.
  if (width < 24) {
    return left + width < 62
      ? { left: "calc(100% + 8px)", top: "50%", transform: "translateY(-50%)" }
      : { left: "auto", right: "calc(100% + 8px)", top: "50%", transform: "translateY(-50%)" };
  }
  // Otherwise keep the label on screen: centred when there is room, else pinned to an edge.
  const centre = left + width / 2;
  if (centre < 18) return { left: `${-left}%`, transform: "none", textAlign: "left" };
  if (centre > 82) return { right: `${-(100 - left - width)}%`, left: "auto", transform: "none", textAlign: "right" };
  return {};
}

const REPORT_REASONS = [["Wrong date", "date"], ["Confusing wording", "wording"], ["Offensive or upsetting", "offensive"], ["Something else", "other"]];

/** "Report a problem": a player flags a question, which shows up on the private numbers page. */
function reportButton(sol, mode) {
  if (net.offline) return null;
  const btn = h("button", {
    class: "report-link", type: "button",
    onclick: async () => {
      const reason = await sheet({
        title: "Report this question",
        body: "What’s wrong with it? Every report is read, and mistakes are fixed.",
        actions: REPORT_REASONS.map(([label, key]) => [label, key, "secondary"]),
      });
      if (!reason) return;
      const ok = await metrics.report({
        mode, reason, answer: sol.answer,
        cards: ["a", "b", "c"].map((k) => ({ text: fmt.cardText(sol[k]), date: sol[k].date, wiki: sol[k].wiki })),
      });
      if (ok) {
        btn.disabled = true;
        btn.textContent = "Reported. Thank you.";
      } else {
        toast("That didn’t send. Try again in a minute.");
      }
    },
  }, icon("flag"), "Report a problem with this question");
  return btn;
}

/**
 * The three events in the order they happened, each labelled with its part in the question.
 * One colour per part, everywhere (timeline, list, words): gold the prompt, green the right
 * answer, red the wrong one. Your own pick wears a tag, not a colour of its own.
 */
function solutionRows(sol, picks, s, avatars = true) {
  const [gB, gC] = fmt.gapPair(sol.gapB, sol.gapC);
  const who = (key) => {
    if (!picks || !avatars) return null;
    const list = Object.entries(picks).filter(([, p]) => p.name && p.choice === key);
    if (!list.length) return null;
    return h("span", { class: "pickers" }, list.map(([id, p]) => avatar({ ...p, id }, "xs")));
  };
  const myChoice = s ? picks?.[s.you]?.choice : null;
  const row = (key, i) => {
    const c = sol[key];
    const role = key === "a" ? "prompt" : sol.answer === key.toUpperCase() ? "right" : "wrong";
    const gap = key === "b" ? gB : key === "c" ? gC : null;
    const mine = myChoice === key.toUpperCase();
    return h("div", { class: ["sol-row", role, mine && "mine"], style: { "--i": String(i) } },
      h("div", { class: "sol-main" },
        h("span", { class: "sol-role" },
          role === "prompt" ? "The prompt" : role === "right" ? "Right answer · nearer" : "Wrong answer · further"),
        h("span", { class: "sol-title" }, fmt.cardText(c)),
        h("span", { class: "sol-date" }, c.date, gap ? h("span", { class: "sol-gap" }, ` · ${gap} from the prompt`) : null),
        mine ? h("span", { class: "sol-mine" }, role === "right" ? "You picked this ✓" : "You picked this ✗") : null),
      h("div", { class: "sol-side" },
        role === "right" ? h("span", { class: "sol-check", "aria-hidden": "true" }, icon("check"))
          : role === "wrong" ? h("span", { class: "sol-cross", "aria-hidden": "true" }, icon("cross")) : null,
        who(key.toUpperCase())));
  };
  // Oldest first; the order they happened in.
  const order = ["a", "b", "c"].map((k, i) => ({ k, y: sol[k].year, i })).sort((p, q) => p.y - q.y || p.i - q.i);
  return h("div", { class: "sol-rows" },
    h("p", { class: "sol-head" }, "In the order they happened"),
    order.map(({ k }, i) => row(k, i)),
    sol.surprise ? h("p", { class: "sol-note" }, h("span", { class: "chip" }, "Trick question")) : null);
}

/** Standings after this round, with how far each player moved. */
function roundStandings(s, rv) {
  const order = standings(s.players);
  const before = standings(s.players.map((p) => ({ ...p, score: p.score - (rv.picks[p.id]?.points ?? 0) })));
  const rankIn = (list, p) => list.findIndex((q) => q.score === p.score) + 1;
  const myIndex = order.findIndex((p) => p.id === s.you);
  const limit = 6;
  const shown = order.slice(0, limit);
  if (myIndex >= limit) shown.push(order[myIndex]);
  return h("section", { class: "round-standings", "aria-label": "Standings" },
    h("ol", null, shown.map((p, i) => {
      const g = rv.picks[p.id];
      const now = rankIn(order, p);
      const was = rankIn(before, before.find((q) => q.id === p.id));
      const move = was - now;
      return h("li", { class: ["stand-row", p.id === s.you && "me", g && !g.correct && "missed"], style: { "--i": String(i) } },
        h("span", { class: "rank" }, now),
        h("span", { class: ["move", move > 0 ? "up" : move < 0 ? "down" : "same"], "aria-label": move ? `${move > 0 ? "up" : "down"} ${Math.abs(move)}` : "no change" },
          move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : "–"),
        avatar(p, "sm"),
        h("span", { class: "stand-name" }, p.name),
        g?.points ? h("span", { class: "gain" }, `+${fmt.points(g.points)}`) : h("span", { class: "gain none" }, g ? "0" : "—"),
        h("span", { class: "stand-score" }, fmt.points(p.score)));
    })));
}

/** "3 of 5 got it right", as words and a bar. */
function crowdLine(rv) {
  const picks = Object.values(rv.picks);
  const total = picks.length;
  const right = picks.filter((p) => p.correct).length;
  if (!total) return null;
  const text = right === total ? (total === 1 ? "Right answer" : `Everyone got it right`) : right === 0 ? "Nobody got it right" : `${right} of ${total} got it right`;
  return h("div", { class: "crowd" },
    h("span", { class: "crowd-text" }, text),
    h("span", { class: "crowd-bar", "aria-hidden": "true" }, h("span", { class: "crowd-fill", style: { "--p": `${percent(right, total)}%` } })));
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
  const top = order[0];
  const tiedTop = order.filter((p) => p.score === top?.score);
  const winnerLine = !top ? null
    : tiedTop.length > 1 ? h("p", { class: "winner-line" }, "A dead heat at the top.")
    : top.id === s.you ? h("p", { class: "winner-line" }, h("b", null, "You"), " take the game.")
    : h("p", { class: "winner-line" }, h("b", null, top.name), " takes the game.");
  if (mine && !s.final.chimed) {
    s.final.chimed = true;
    if (myRank === 1) { sound.triumph(); confettiSoon(null, 1700, 90); }
    else if (myRank <= 3) sound.cheer();
  }
  const el = h("main", { class: "screen final" },
    topbar(s, { left: h("span", { class: "muted" }, "Final standings") }),
    winnerLine,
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
    h("p", { class: "review-q" }, "Nearer in time to ", h("b", null, fmt.cardText(sol.a, false)), "?"),
    solutionRows(sol, r.picks, s, !solo),
    h("footer", { class: "review-foot" },
      solo ? null : h("span", { class: "muted small" }, `${right} of ${total} got it`),
      sources(sol)));
}

/** Wikipedia links for the three events of a question. */
function sources(sol) {
  return h("span", { class: "sources" }, [sol.a, sol.b, sol.c].filter((c) => c.wiki).map((c) =>
    h("a", { href: `https://en.wikipedia.org/wiki/${encodeURIComponent(c.wiki.replace(/ /g, "_"))}`, target: "_blank", rel: "noopener" }, fmt.subjectText(c))));
}

// ------------------------------------------------------------------ final: solo

function maybeSaveBest(s, quiet = false) {
  const score = me(s)?.score ?? 0;
  const key = bestKey(s.settings?.level, s.settings?.topic);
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
  const prevBest = Number(ls.get(bestKey(s.settings?.level, s.settings?.topic)) ?? 0);
  const newBest = maybeSaveBest(s);
  const mine = me(s);
  const missed = history.filter((r) => !r.picks[s.you]?.correct);
  const reviewList = h("div", { class: "review-list" });
  const tabs = h("div", { class: "tabs", role: "tablist" });
  store.reviewFilter = "missed";

  if (newBest && !s.final.chimed) { s.final.chimed = true; sound.triumph(); confettiSoon(null, 900, 80); }
  const el = h("main", { class: "screen final solo-final" },
    topbar(s, { left: h("span", { class: "muted" }, `Run over · ${levelName(s.settings?.level)}${topicSuffix(s.settings?.topic)}`) }),
    h("section", { class: "solo-score" },
      newBest ? h("span", { class: "best-seal" }, "New personal best") : h("span", { class: "eyebrow" }, "Final score"),
      countUp(h("span", { class: "big-score" }, "0"), mine?.score ?? 0, "", 1000),
      newBest
        ? (prevBest ? h("span", { class: "muted" }, `Previous best ${fmt.points(prevBest)}`) : null)
        : (prevBest ? h("span", { class: "score-note" }, `Your best is ${fmt.points(prevBest)}.`) : null)),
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
        button("Play again", () => { metrics.track("solo_start"); send({ t: "start" }); }))));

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

// ------------------------------------------------------------------ the Daily Challenge
//
// Its own little flow beside the rooms: intro -> question -> reveal (x3) -> done. The clock is
// the server's when there is one (public/daily.js); a question is fetched only when it starts.

function openDaily() {
  const api = new Daily({ server: !net.offline, loadDeck: () => solo.load() });
  store.daily = { api, phase: "loading", n: 0, info: null, results: [], stats: undefined };
  store.screen = "daily";
  setPath("/");
  render();
  api.today().then((info) => {
    const d = store.daily;
    if (d?.api !== api) return;
    d.info = info;
    // Pick up from this phone's record (it has the solutions), else from the server's.
    const mine = dailyHistory()[api.date]?.results ?? [];
    d.results = info.results.map((r, i) => ({ ...r, ...(mine[i] ?? {}) }));
    d.steps = dailySteps(info.rounds);
    d.phase = info.answered >= info.rounds ? "done" : "intro";
    if (d.phase === "done") loadDailyStats();
    rerender();
  }).catch((err) => dailyFail(err));
}

function dailyFail(err) {
  const d = store.daily;
  if (!d) return;
  d.phase = "error";
  d.error = err?.message ?? "Something went wrong.";
  rerender();
}

function loadDailyStats() {
  const d = store.daily;
  d.stats = undefined;
  d.api.stats().then((st) => {
    if (store.daily !== d) return;
    d.stats = st ?? null;
    if (store.screen === "daily") rerender();
  }).catch(() => {
    d.stats = null;
    if (store.screen === "daily") rerender();
  });
}

function dailyStart(n) {
  const d = store.daily;
  if (n === 1) metrics.track("daily_start");
  d.phase = "loading";
  rerender();
  d.api.question(n).then((q) => {
    d.n = n;
    d.q = { ...q, deadline: Date.now() + q.leftMs };
    d.chosen = null;
    d.phase = "question";
    rerender();
    if (q.leftMs <= 0) dailyAnswer(null);
  }).catch((err) => dailyFail(err));
}

function dailyAnswer(choice) {
  const d = store.daily;
  if (d.answering) return;
  d.answering = true;
  d.chosen = choice;
  d.api.answer(d.n, choice, d.info.number).then((r) => {
    d.answering = false;
    d.results[d.n - 1] = r;
    d.result = r;
    d.phase = "reveal";
    rerender();
  }).catch((err) => {
    d.answering = false;
    dailyFail(err);
  });
}

function dailyScreenFor() {
  const phase = store.daily?.phase;
  if (phase === "intro") return dailyIntroScreen;
  if (phase === "question") return dailyQuestionScreen;
  if (phase === "reveal") return dailyRevealScreen;
  if (phase === "done") return dailyDoneScreen;
  if (phase === "error") return dailyErrorScreen;
  return loadingScreen;
}

function dailyTopbar(label, onClose) {
  return h("header", { class: "topbar" },
    h("button", { class: "iconbtn", type: "button", "aria-label": "Back", onclick: onClose ?? dailyHome }, icon("cross")),
    h("div", { class: "topbar-mid" }, label),
    h("div", { class: "topbar-right" }));
}

function dailyHome() {
  store.daily = null;
  store.screen = "home";
  render();
}

function dailyDateLabel(date) {
  const d = new Date(`${date}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

function dailyIntroScreen() {
  const d = store.daily;
  const next = d.results.filter(Boolean).length + 1;
  const el = h("main", { class: "screen daily-intro" },
    dailyTopbar(`Daily Challenge #${d.info.number}`),
    h("section", { class: "daily-hero" },
      h("p", { class: "eyebrow" }, dailyDateLabel(d.info.date)),
      h("h1", { class: "display" }, next > 1 ? "Keep going" : todaysN(d.info.rounds)),
      h("ol", { class: ["daily-steps", `steps-${d.info.rounds}`] }, d.steps.map((step, i) =>
        h("li", { class: ["daily-step", i < next - 1 && "done", i === next - 1 && "next"] },
          h("span", { class: "step-num" }, String(i + 1)),
          h("span", { class: "step-name" }, step),
          d.results[i] ? h("span", { class: ["mark-sq", d.results[i].correct ? "good" : "bad"] }) : null)))),
    h("ul", { class: "daily-rules" },
      h("li", null, `${d.info.limitMs / 1000} seconds a question. The clock keeps running if you leave.`),
      h("li", null, d.info.rounds === 5 ? "Very easy to insane. Same five for everyone. One go." : "Same three for everyone. One go.")),
    h("footer", { class: "daily-foot" },
      button(next > 1 ? `Start question ${next}` : "Start", () => dailyStart(next), "primary", { autofocus: true })));
  return { el };
}

function dailyQuestionScreen() {
  const d = store.daily;
  const q = d.q;
  const bar = h("div", { class: "timer-fill" });
  const secs = h("span", { class: "timer-secs" });
  const option = (key) => h("button", {
    class: "option", type: "button", "data-choice": key, "data-key": key === "B" ? "A" : "B",
    "aria-label": fmt.cardText(q.prompt[key.toLowerCase()]),
    onclick: () => pick(key),
  }, card(q.prompt[key.toLowerCase()]), h("span", { class: "lock" }, icon("check"), "Locked in"));
  const optB = option("B");
  const optC = option("C");
  function pick(key) {
    if (d.chosen || Date.now() > d.q.deadline + 250) return;
    navigator.vibrate?.(12);
    sound.tap();
    for (const [btn, k] of [[optB, "B"], [optC, "C"]]) {
      btn.classList.toggle("chosen", k === key);
      btn.classList.toggle("dim", k !== key);
      btn.disabled = true;
    }
    dailyAnswer(key);
  }
  const leave = async () => {
    const ok = await sheet({
      title: "Leave this question?",
      body: "Its clock keeps running. If it runs out before you are back, it counts as a miss.",
      actions: [["Leave", true, "danger"]],
    });
    if (ok) dailyHome();
  };
  const el = h("main", { class: "screen question daily-question" },
    dailyTopbar(`Question ${d.n} of ${d.info.rounds} · ${d.steps[d.n - 1]}`, leave),
    h("div", { class: "timer", role: "timer" }, timerRuler(bar, q.limitMs), secs),
    h("section", { class: "prompt" },
      h("p", { class: "prompt-lead" }, "Which happened nearer in time to"),
      card(q.prompt.a, { anchor: true })),
    h("section", { class: "options" }, optB, h("span", { class: "or" }, "or"), optC),
    h("div", { class: "answered" }, h("span", { class: "muted small" }, `Daily Challenge #${d.info.number}`)));
  let urgent = false;
  return {
    el,
    tick() {
      const left = Math.max(0, d.q.deadline - Date.now());
      bar.style.clipPath = `inset(-4px ${100 - (100 * left) / d.q.limitMs}% 0 0)`;
      secs.textContent = String(Math.ceil(left / 1000));
      if ((left < 5000) !== urgent) el.classList.toggle("urgent", (urgent = left < 5000));
      if (left <= 0 && !d.chosen && !d.answering) {
        optB.disabled = optC.disabled = true;
        dailyAnswer(null);
      }
    },
  };
}

/** After a wrong answer: which one you picked, and which was right, in words. */
function pickLine(sol, choice) {
  if (!sol || !choice) return null;
  const picked = sol[choice.toLowerCase()];
  const right = sol[sol.answer.toLowerCase()];
  return h("p", { class: "result-pick" },
    "You picked ", h("b", null, fmt.cardText(picked, false)), ". The nearer one was ", h("b", { class: "good" }, fmt.cardText(right, false)), ".");
}

function percent(right, total) {
  return total ? Math.round((100 * right) / total) : 0;
}

function dailyRoundLine(round, correct) {
  if (!round || !round.total) return "Your answer is in. Today’s numbers appear as others play.";
  if (round.total === 1) return "You’re the first to answer this one today.";
  const p = percent(round.right, round.total);
  return `${p}% of players got this right${correct && p < 50 ? ". Nicely done." : "."}`;
}

function dailyRevealScreen() {
  const d = store.daily;
  const r = d.result;
  const last = d.n >= d.info.rounds;
  const result = r.correct
    ? h("div", { class: "result good", role: "status" },
      h("span", { class: "stamp" }, icon("check"), "Right"),
      countUp(h("span", { class: "result-points" }, "+0"), r.points, "+"))
    : h("div", { class: "result bad", role: "status" },
      h("span", { class: "stamp" }, icon("cross"), r.choice ? "Not quite" : "Too slow"),
      pickLine(r.solution, r.choice));
  if (r.correct && !d.chimed?.[d.n]) {
    (d.chimed ??= {})[d.n] = true;
    let run = 0; // right answers in a row, ending with this one
    for (let i = d.n - 1; i >= 0 && d.results[i]?.correct; i--) run++;
    sound.correct(run);
    confettiSoon(result);
  }

  const el = h("main", { class: "screen reveal daily-reveal" },
    dailyTopbar(`Question ${d.n} of ${d.info.rounds} · ${d.steps[d.n - 1]}`),
    result,
    h("p", { class: "crowd" }, dailyRoundLine(r.round, r.correct)),
    r.round?.total > 1 ? h("div", { class: "crowd-bar", "aria-hidden": "true" },
      h("span", { class: "crowd-fill", style: { "--p": `${percent(r.round.right, r.round.total)}%` } })) : null,
    h("section", { class: "solution" }, timeline(r.solution), solutionRows(r.solution, { me: { choice: r.choice } }, { you: "me" }), reportButton(r.solution, "daily")),
    h("footer", { class: "reveal-foot" },
      h("div", { class: "reveal-next" },
        h("span", { class: "muted small" }, last ? `That’s ${todaysN(d.info.rounds).toLowerCase()}.` : `Next: ${d.steps[d.n]}`),
        button(last ? "See how everyone did" : "Next question", () => {
          if (last) {
            d.phase = "done";
            loadDailyStats();
            rerender();
          } else {
            dailyStart(d.n + 1);
          }
        }, "primary small", { autofocus: true }))));
  return { el };
}

/** Where you stand among everyone else who finished today. */
function beatLine(st) {
  // A share, never a head count: "higher than 62% of players today".
  return [`You scored higher than `, h("b", null, `${Math.round(st.beat * 100)}%`), ` of players today.`];
}

function untilMidnight() {
  const n = new Date();
  const m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
  const s = Math.max(0, Math.floor((m - n) / 1000));
  const p = (x) => String(x).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** Share a finished Daily: the system share sheet on phones, the clipboard elsewhere. */
async function shareDaily(number, date, results) {
  const text = shareText(number, results, net.offline ? "" : location.origin);
  const counted = () => {
    if (ls.get("cc.sharedDay") === date) return;
    ls.set("cc.sharedDay", date);
    metrics.track("share", "daily");
  };
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text });
      counted();
    } else {
      await navigator.clipboard.writeText(text);
      counted();
      toast("Copied. Paste it in your group chat.");
    }
  } catch {
    toast(text);
  }
}

function dailyDoneScreen() {
  const d = store.daily;
  const results = d.results.filter(Boolean);
  const right = results.filter((r) => r.correct).length;
  const points = results.reduce((a, r) => a + r.points, 0);
  const st = d.stats;
  const sk = streaks(d.info.date);
  const clock = h("span", { class: "next-clock" }, untilMidnight());

  const share = () => shareDaily(d.info.number, d.info.date, results);

  let crowd;
  if (st === undefined) crowd = h("p", { class: "muted center" }, "Loading today’s numbers…");
  else if (st === null) crowd = h("p", { class: "muted center" }, "Today’s numbers are not available here.");
  else {
    const max = Math.max(1, ...st.dist);
    crowd = h("section", { class: "crowd-stats" },
      h("p", { class: "crowd-head" },
        st.players > 1 && st.beat != null ? beatLine(st) : `You’re the first to finish today. Check back later to see how others do.`),
      h("div", { class: "dist", role: "img", "aria-label": "How many questions players got right today" },
        st.dist.map((n, k) => h("div", { class: ["dist-row", k === right && "mine"] },
          h("span", { class: "dist-k" }, `${k}/${d.info.rounds}`),
          h("span", { class: "dist-bar" }, h("span", { class: "dist-fill", style: { "--w": `${(100 * n) / max}%` } })),
          h("span", { class: "dist-n" }, `${percent(n, st.players)}%`)))),
      h("div", { class: ["per-q", `per-q-${st.rounds.length}`] }, st.rounds.map((r, i) =>
        h("div", { class: ["per-q-item", results[i] && (results[i].correct ? "you-right" : "you-wrong")] },
          results[i] ? h("span", { class: "per-q-you", role: "img", "aria-label": results[i].correct ? "You got it right" : "You got it wrong" },
            icon(results[i].correct ? "check" : "cross")) : null,
          h("span", { class: "label" }, d.steps[i]),
          h("span", { class: "per-q-pct" }, `${percent(r.right, r.total)}%`),
          h("span", { class: "muted small" }, "got it right")))));
  }

  const review = results.map((r, i) => r.solution ? h("article", { class: ["review-item", r.correct ? "good" : "bad"] },
    h("header", { class: "review-head" },
      h("span", { class: "review-round" }, `${i + 1} · ${d.steps[i]}`),
      r.correct ? h("span", { class: "verdict good" }, icon("check"), `+${fmt.points(r.points)}`)
        : h("span", { class: "verdict bad" }, icon("cross"), r.choice ? "Missed" : "Out of time")),
    h("p", { class: "review-q" }, "Nearer in time to ", h("b", null, fmt.cardText(r.solution.a, false)), "?"),
    solutionRows(r.solution, { me: { choice: r.choice } }, { you: "me" }),
    h("footer", { class: "review-foot" }, sources(r.solution))) : null);

  if (right === d.info.rounds && !d.cheered) { d.cheered = true; sound.triumph(); confettiSoon(null, 900, 90); }
  if (ls.get("cc.dailyCounted") !== d.info.date) {
    ls.set("cc.dailyCounted", d.info.date);
    metrics.track("daily_done", right);
  }
  const el = h("main", { class: "screen final daily-done" },
    dailyTopbar(`Daily Challenge #${d.info.number}`),
    h("section", { class: "daily-score" },
      h("span", { class: "eyebrow" }, dailyDateLabel(d.info.date)),
      h("span", { class: "daily-marks big" }, results.map((r) => h("span", { class: ["mark-sq", r.correct ? "good" : "bad"] }))),
      h("span", { class: "big-score" }, `${right}/${d.info.rounds}`),
      h("span", { class: "muted" }, `${fmt.points(points)} points`)),
    crowd,
    h("section", { class: "stats" },
      stat("Played", String(sk.played)),
      stat("Streak", String(sk.current)),
      stat("Best streak", String(sk.best)),
      stat("Perfect days", String(sk.perfect))),
    h("div", { class: "btn-row" },
      button("Share", share, "rubric"),
      button("Home", dailyHome, "secondary")),
    h("p", { class: "next-daily muted center" }, "Next challenge in ", clock),
    h("section", { class: "review-list" }, review));
  return {
    el,
    tick() {
      clock.textContent = untilMidnight();
    },
  };
}

function dailyErrorScreen() {
  const d = store.daily;
  const el = h("main", { class: "screen center" },
    h("p", null, d.error),
    button("Back", dailyHome, "secondary"));
  return { el };
}
