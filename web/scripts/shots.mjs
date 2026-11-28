// Visual check: screenshots of every page and of several scroll positions of the landing story.
// Usage: npm run build && npm start -- -p 3111 &  then  node scripts/shots.mjs [base] [only]
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3111";
const only = process.argv[3];
const out = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "screenshots");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=metal", "--enable-gpu"] });
const errors = [];
const want = (name) => !only || name.includes(only);

async function page(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...opts });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()} pageerror: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && errors.push(`${p.url()} console: ${m.text()}`));
  return p;
}
const shot = (p, name, full = false) => p.screenshot({ path: join(out, `${name}.jpg`), type: "jpeg", quality: 82, fullPage: full });

// ---- landing, 3D: story time t = beat index + progress
if (want("story")) {
  const p = await page();
  await p.goto(`${base}/?3d`, { waitUntil: "networkidle" });
  await p.waitForSelector("canvas", { timeout: 20000 });
  await p.waitForTimeout(7000);
  await shot(p, "story-0.00-hero");
  const stops = [
    [0.7, "leaving-hero"], [1.5, "exposure"], [2.2, "dive"], [2.75, "baseline"], [3.3, "test-start"], [3.5, "test-mid"],
    [3.9, "test-end"], [4.35, "stress-a"], [4.8, "stress-b"], [5.35, "defence-a"], [5.75, "defence-b"], [6.6, "report"], [7.35, "closing"],
  ];
  for (const [t, name] of stops) {
    await p.evaluate((t) => {
      const s = [...document.querySelectorAll("[data-beat]")];
      const i = Math.min(s.length - 1, Math.floor(t));
      window.scrollTo(0, s[i].offsetTop + s[i].offsetHeight * (t - i));
    }, t);
    await p.waitForTimeout(2600);
    await shot(p, `story-${t.toFixed(2)}-${name}`);
  }
  await p.context().close();
}

// ---- landing, still fallback (forced, reduced motion, phone)
if (want("static")) {
  let p = await page({ reducedMotion: "reduce" });
  await p.goto(`${base}/`, { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  await shot(p, "static-reduced-motion", true);
  await p.context().close();
  p = await page({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await p.goto(`${base}/`, { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  // walk the page so scroll-triggered reveals have fired before the full-page capture
  for (let y = 0; y < (await p.evaluate(() => document.body.scrollHeight)); y += 600) {
    await p.evaluate((y) => window.scrollTo(0, y), y);
    await p.waitForTimeout(120);
  }
  await p.waitForTimeout(900);
  await shot(p, "static-phone", true);
  await p.context().close();
}

// ---- product pages
for (const [path, name] of [["/dashboard", "dashboard"], ["/report", "report"], ["/connect", "connect"]]) {
  if (!want(name)) continue;
  for (const [suffix, opts] of [["", { reducedMotion: "reduce" }], ["-phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce" }]]) {
    const p = await page(opts);
    await p.goto(base + path, { waitUntil: "networkidle" });
    await p.waitForTimeout(1200);
    await shot(p, name + suffix, true);
    if (name === "dashboard" && !suffix) {
      await p.getByRole("switch", { name: "Difference" }).click();
      await p.waitForTimeout(400);
      await shot(p, "dashboard-diff");
      await p.getByRole("button", { name: /Clean baseline/ }).click();
      await p.waitForTimeout(600);
      await shot(p, "dashboard-clean");
    }
    await p.context().close();
  }
}

await browser.close();
if (errors.length) {
  console.log("ERRORS:\n" + [...new Set(errors)].join("\n"));
  process.exitCode = 1;
} else console.log("no page errors; screenshots in", out);
