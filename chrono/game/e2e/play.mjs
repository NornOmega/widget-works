// End-to-end: three phones play a party game, one reloads mid-game, then a solo run.
//
//   node e2e/play.mjs [--shots DIR] [--scale 0.3]
//
// Starts its own server with shortened timers, drives real browsers, and fails on any
// console error or missing screen. With --shots it saves a screenshot of every phase.

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Playwright is preinstalled globally on dev machines and CI images, not a dependency.
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const SHOTS = args.shots;
const SCALE = args.scale ?? "0.3";
const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `http://localhost:${PORT}`;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = spawn(process.execPath, [fileURLToPath(new URL("../server/index.js", import.meta.url))], {
  env: { ...process.env, PORT: String(PORT), TIMING_SCALE: SCALE },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((resolve) => server.stdout.on("data", (d) => String(d).includes("Closer Call on") && resolve()));

const browser = await chromium.launch();
const errors = [];
let failed = false;

async function phone(name, device = "iPhone 13", scheme = "light") {
  const ctx = await browser.newContext({ ...devices[device], colorScheme: scheme });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.label = name;
  return page;
}

async function shot(page, file) {
  if (!SHOTS) return;
  await page.waitForTimeout(900); // let entrance animations finish
  // Viewport shots show what a phone shows; long screens get a full-page shot as well.
  await page.screenshot({ path: `${SHOTS}/${file}.png` });
  if (/final|lobby/.test(file)) await page.screenshot({ path: `${SHOTS}/${file}-full.png`, fullPage: true });
}

function step(msg) {
  console.log(`  - ${msg}`);
}

try {
  // ---------------------------------------------------------- party
  console.log("party game");
  const host = await phone("host");
  const p2 = await phone("p2", "Pixel 7");
  const p3 = await phone("p3", "iPhone 13", "dark");

  await host.goto(BASE);
  await host.waitForSelector(".home");
  await shot(host, "01-home");
  await host.fill("#name", "Ada");
  await host.click("text=Host a game");
  await host.waitForSelector(".code-letters");
  const code = (await host.textContent(".code-letters")).trim();
  step(`room ${code}`);
  if (!/^[A-Z]{4}$/.test(code)) throw new Error(`bad code ${code}`);

  await p2.goto(`${BASE}/${code}`); // invite link
  await p2.waitForSelector(".join");
  await p2.fill("#name", "Bartholomew");
  await p2.click("button:has-text('Join')");
  await p2.waitForSelector(".lobby");

  await p3.goto(BASE);
  await p3.click("text=Join a game");
  await p3.fill("#code", code.toLowerCase());
  await p3.fill("#name", "Chen");
  await p3.click("button:has-text('Join')");
  await p3.waitForSelector(".lobby");
  await host.waitForFunction(() => document.querySelectorAll(".player").length === 3);
  step("three players in the lobby");

  await host.click(".seg-opt:has-text('5 rounds')");
  await p2.waitForSelector(".seg-opt.on:has-text('5 rounds')");
  if (await host.locator(".netbanner.show").count()) throw new Error("reconnecting banner shown on a healthy connection");
  await shot(host, "02-lobby-host");
  await shot(p2, "03-lobby-guest");
  await host.click("text=Start game");
  await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".countdown")));
  await shot(host, "04-countdown");

  const rounds = 5;
  for (let n = 1; n <= rounds; n++) {
    await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".question .option:not(:disabled)")));
    if (n === 1) await shot(host, "05-question");
    if (n === rounds) await shot(p3, "09-final-round-dark");
    if (n === 2) {
      // p2 drops mid-question and comes back: it must land in the same seat.
      await p2.reload();
      await p2.waitForSelector(".question");
      step("reload mid-question resumed into the game");
    }
    await host.click(`.option[data-choice='${n % 2 ? "B" : "C"}']`);
    if (n === 1) {
      await host.waitForSelector(".option.chosen");
      await shot(host, "06-locked-in");
    }
    await p2.click(".option[data-choice='B']");
    if (n !== 3) await p3.click(".option[data-choice='C']"); // round 3: p3 lets the clock run out
    await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".reveal .timeline", { timeout: 20000 })));
    if (n === 1) {
      await host.waitForTimeout(700);
      await shot(host, "07-reveal");
      await shot(p2, "08-reveal-other");
    }
    step(`round ${n} revealed`);
  }
  await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".final .podium", { timeout: 20000 })));
  const items = await host.locator(".review-item").count();
  if (items !== rounds) throw new Error(`review shows ${items} rounds, expected ${rounds}`);
  await host.waitForTimeout(600);
  await shot(host, "10-final");
  await p3.click(".tab:has-text('Missed')");
  await shot(p3, "11-final-missed-dark");
  step("final standings and round-by-round review shown");

  if (await p2.locator("text=Play again").count()) throw new Error("guest sees host controls");
  await host.click("text=Play again");
  await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".countdown")));
  step("play again starts a new game for everyone");
  await host.click(".topbar .iconbtn");
  await host.click(".sheet .btn.danger");
  await host.waitForSelector(".home");
  await p2.waitForFunction(() => document.querySelector(".question, .countdown"));
  step("host left; game continues for the others");

  // ---------------------------------------------------------- solo
  console.log("solo run");
  const solo = await phone("solo");
  await solo.goto(BASE);
  await solo.fill("#name", "Sol");
  await solo.click("text=Play solo");
  await solo.waitForSelector(".countdown");
  let n = 0;
  for (;;) {
    await solo.waitForSelector(".question .option:not(:disabled), .solo-final", { timeout: 30000 });
    if (await solo.locator(".solo-final").count()) break;
    n++;
    if (n === 1) await shot(solo, "12-solo-question");
    await solo.click(".option[data-choice='B']");
    await solo.waitForSelector(".reveal .timeline");
    if (n === 1) {
      await solo.waitForTimeout(600);
      await shot(solo, "13-solo-reveal");
    }
    if (n === 2) {
      // The answer waits for the player; leave, come back later, carry on from here.
      await solo.waitForTimeout(3000);
      if (!(await solo.locator(".reveal .timeline").count())) throw new Error("solo reveal moved on by itself");
      await solo.click("[aria-label='Leave game']");
      await solo.click(".sheet >> text=Save and exit");
      await solo.waitForSelector(".continue:has-text('Round 2')");
      await shot(solo, "13b-home-continue");
      await solo.reload();
      await solo.click(".continue");
      await solo.waitForSelector(".reveal .timeline");
      step("solo run saved and resumed after a reload");
    }
    await solo.click(".reveal-next .btn");
    if (n > 60) throw new Error("solo run never ended");
  }
  step(`solo run over after ${n} rounds`);
  await solo.waitForTimeout(500);
  await shot(solo, "14-solo-final");
  const missed = await solo.locator(".review-item").count();
  if (missed !== 3) throw new Error(`solo review shows ${missed} misses, expected 3`);
  const scored = (await solo.locator(".solo-score").innerText()).match(/[1-9]/);
  await solo.click("text=Home");
  // A best score is kept only if the run scored (this run answers B every time, so it may not).
  await solo.waitForSelector(scored ? ".home .btn-meta:has-text('Best')" : ".home .btn-meta:has-text('three lives')");
  if (await solo.locator(".continue").count()) throw new Error("a finished run is still offered to continue");
  await shot(solo, "15-home-with-best");
  step("best score saved");

  if (SHOTS) {
    const icon = await phone("icon");
    await icon.setViewportSize({ width: 512, height: 512 });
    await icon.goto(`${BASE}/icon.svg`);
  }
} catch (err) {
  failed = true;
  console.error("FAILED:", err.message);
} finally {
  await browser.close();
  server.kill();
}

const real = errors.filter((e) => !/favicon/.test(e));
if (real.length) {
  failed = true;
  console.error("console errors:\n" + real.join("\n"));
}
console.log(failed ? "e2e: FAIL" : "e2e: PASS");
process.exit(failed ? 1 : 0);
