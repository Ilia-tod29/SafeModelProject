// Checks the deck as a presenter sees it (no capture mode): opened from disk (file://), animations
// run on their own clock, keys navigate. Prints PASS/FAIL lines. Usage: node tools/live-check.mjs
import { chromium } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const deck = join(dirname(fileURLToPath(import.meta.url)), "..", "deck");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(pathToFileURL(join(deck, "index.html")).href);
await page.waitForFunction(() => window.__deck && window.__deck.ready);

const ok = (name, cond, extra = "") => { console.log((cond ? "PASS " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!cond) process.exitCode = 1; };
const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
const active = () => page.evaluate(() => document.querySelector(".slide.is-active").id);

const c0 = await text("hk-a-n"); await page.waitForTimeout(3600);
const c1 = await text("hk-a-n"); await page.waitForTimeout(5200);
const c2 = await text("hk-a-n"); const b2 = await text("hk-b-n");
ok("slide 1 detector A counter runs up by itself", Number(c1) > Number(c0), `${c0} -> ${c1}`);
ok("slide 1 detector A counter drops as the noise rises", Number(c2) < Number(c1), `${c1} -> ${c2}`);
// detector B ends at its own clean count minus what it lost (data.json chip.b), whatever the story
const bEnd = await page.evaluate(() => { const b = (window.SMP_DATA || {}).chip?.b; return b ? String(b.clean - b.lost) : null; });
ok("slide 1 detector B counter ends at its measured value", bEnd !== null && b2 === bEnd, `${b2} (expected ${bEnd})`);
for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
ok("ArrowRight x5 reaches slide 6", (await active()) === "s-fit", await active());
const s0 = await text("fi-state"); await page.waitForTimeout(7600);
const s1 = await text("fi-state");
ok("slide 6 checksum flips", s0 === "MATCH" && s1 === "MISMATCH", `${s0} -> ${s1}`);
await page.keyboard.press("r"); await page.waitForTimeout(300);
ok("R replays the slide", (await text("fi-state")) === "MATCH");
await page.keyboard.press("ArrowLeft");
ok("ArrowLeft goes back", (await active()) === "s-value");
await page.keyboard.press("End");
ok("End reaches the team slide", (await active()) === "s-team");
const box = await page.evaluate(() => { const r = document.getElementById("stage").getBoundingClientRect(); return [r.width, r.height, r.left, r.top].map(Math.round); });
ok("stage scaled to fit 1440x900 as 16:9", box[0] === 1440 && box[1] === 810 && box[2] === 0 && box[3] === 45, box.join(","));
ok("no page errors", errors.length === 0, errors.join(" | "));
await browser.close();
