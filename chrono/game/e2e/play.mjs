// End-to-end: three phones play a party game, one reloads mid-game, then a solo run.
//
//   node e2e/play.mjs [--shots DIR] [--scale 0.3]
//
// Starts its own server with shortened timers, drives real browsers, and fails on any
// console error or missing screen. With --shots it saves a screenshot of every phase.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  env: { ...process.env, PORT: String(PORT), TIMING_SCALE: SCALE, DAILY_DIR: mkdtempSync(join(tmpdir(), "cc-daily-")),
    METRICS_DIR: mkdtempSync(join(tmpdir(), "cc-metrics-")), STATS_KEY: "e2e-key" },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((resolve) => server.stdout.on("data", (d) => String(d).includes("Nigh on") && resolve()));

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
  await host.click(".seg-opt:has-text('Hard')");
  await p2.waitForSelector(".seg-opt.on:has-text('5 rounds')");
  await host.click(".topic-opt[data-topic='war']");
  await p2.waitForSelector(".topic-opt.on[data-topic='war']");
  if (await host.locator(".netbanner.show").count()) throw new Error("reconnecting banner shown on a healthy connection");
  await shot(host, "02-lobby-host");
  await shot(p2, "03-lobby-guest");
  await host.click("text=Start game");
  await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".countdown")));
  if (!/War & conflict/.test(await p3.locator(".countdown .eyebrow").innerText())) throw new Error("party topic not shown");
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
    await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".reveal .timeline", { timeout: 40000 })));
    if (n === 1) {
      await host.waitForTimeout(700);
      for (const p of [host, p2, p3]) {
        if (!(await p.locator(".reveal .round-standings .stand-row").count())) throw new Error(`${p.label}: no standings between rounds`);
        if (!(await p.locator(".reveal .crowd-text").count())) throw new Error(`${p.label}: no count of who got it right`);
      }
      await Promise.all([shot(host, "07-reveal"), shot(p2, "08-reveal-other")]);
    }
    if (n === 2) {
      // Everyone taps Ready: the next question comes without waiting out the clock.
      for (const p of [host, p2, p3]) await p.click(".reveal-next .btn:has-text('Ready')");
      step("everyone ready moves on early");
    }
    step(`round ${n} revealed`);
  }
  await Promise.all([host, p2, p3].map((p) => p.waitForSelector(".final .podium", { timeout: 40000 })));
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
  await solo.click(".mode-endless .topic-opt[data-topic='screen']");
  await solo.click("text=Start a run");
  await solo.waitForSelector(".countdown");
  if (!/Film & TV/.test(await solo.locator(".countdown .eyebrow").innerText())) throw new Error("solo topic not shown");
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
  await solo.waitForSelector(".home .mode-endless");
  if (scored && !(await solo.locator(".mode-endless .best-chip").count())) throw new Error("best score not shown");
  if (await solo.locator(".continue").count()) throw new Error("a finished run is still offered to continue");
  await shot(solo, "15-home-with-best");
  step("best score saved");

  // ---------------------------------------------------------- daily
  console.log("daily challenge");
  const d1 = await phone("daily-1");
  const d2 = await phone("daily-2", "Pixel 7", "dark");
  async function playDaily(p, picks) {
    await p.goto(BASE);
    await p.click(".mode-daily .btn");
    await p.waitForSelector(".daily-intro");
    if (p === d1) await shot(p, "16-daily-intro");
    const rounds = await p.locator(".daily-step").count();
    if (rounds !== 5) throw new Error(`expected five daily questions, got ${rounds}`);
    await p.click(".daily-foot .btn");
    for (let n = 1; n <= rounds; n++) {
      await p.waitForSelector(".daily-question .option:not(:disabled)");
      if (p === d1 && n === 1) await shot(p, "17-daily-question");
      if (picks[n - 1]) await p.click(`.option[data-choice='${picks[n - 1]}']`);
      await p.waitForSelector(".daily-reveal .timeline", { timeout: 40000 });
      if (p === d2 && n === 1) await shot(p, "18-daily-reveal-dark");
      if (p === d1 && n === 1) {
        await p.click(".report-link");
        await p.waitForSelector("dialog.sheet");
        await shot(p, "18b-report-sheet");
        await p.click("dialog.sheet .btn:has-text('Wrong date')");
        await p.waitForSelector(".report-link:disabled:has-text('Reported')");
      }
      await p.click(".reveal-next .btn");
    }
    await p.waitForSelector(".daily-done .crowd-stats");
  }
  await playDaily(d1, ["B", "C", "B", "C", "B"]);
  step("first player finished");
  await playDaily(d2, ["C", "B", "C", "B", null]); // question 5: the clock runs out
  const crowd = await d2.locator(".crowd-head").innerText();
  if (!/higher than \d+% of players today/.test(crowd) || /\b1 other\b/.test(crowd)) throw new Error(`daily stats did not count both players: ${crowd}`);
  if ((await d2.locator(".daily-done .review-item").count()) !== 5) throw new Error("daily review missing");
  if (!(await d2.locator(".daily-done .review-item .sources a[href^='https://en.wikipedia.org/wiki/']").count())) throw new Error("daily review has no Wikipedia links");
  await shot(d2, "19-daily-done-dark");
  await d2.screenshot({ path: SHOTS ? `${SHOTS}/19-daily-done-full.png` : join(tmpdir(), "x.png"), fullPage: true });
  step("timed out question counted; stats compare both players");
  await d1.goto(BASE);
  await d1.click(".mode-daily .btn:has-text('See how everyone did')");
  await d1.waitForSelector(".daily-done .dist");
  await d1.goto(BASE);
  await d1.waitForSelector(".mode-daily .streak-row:has-text('day streak') .streak-num:text-is('1')");
  step("one go a day; streak shown on home");

  // ---------------------------------------------------------- numbers page
  const stats = await phone("stats");
  await stats.setViewportSize({ width: 1100, height: 900 });
  const res = await stats.goto(`${BASE}/stats?key=e2e-key`);
  if (res.status() !== 200) throw new Error(`stats page: ${res.status()}`);
  const cells = await stats.locator(".stats-table:not(.reports) tbody tr").first().locator("td").allInnerTexts();
  const [players, , , , dailies, , soloRuns, parties] = cells.map((c) => Number(c.replace(/[^\d.]/g, "")) || 0);
  if (players < 5) throw new Error(`stats: ${players} players counted`);
  if (dailies !== 2) throw new Error(`stats: ${dailies} dailies done`);
  if (soloRuns < 1) throw new Error("stats: no solo run counted");
  if (parties < 2) throw new Error(`stats: ${parties} party games`);
  if (!(await stats.locator(".stats-table.reports td:has-text('Wrong date')").count())) throw new Error("stats: report missing");
  await shot(stats, "20-stats");
  if ((await (await fetch(`${BASE}/stats?key=wrong`)).status) !== 404) throw new Error("stats page open without the key");
  step("numbers page counts players, dailies, solo runs, party games and the report");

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
