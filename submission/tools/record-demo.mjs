// Records a draft demo of the product site with Playwright (headless, real GPU).
// Usage: node submission/tools/record-demo.mjs [base] ; output: submission/build/demo/*.webm
import { chromium } from "../../web/node_modules/playwright/index.mjs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://localhost:3111";
const out = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "build", "demo");
const size = { width: 1920, height: 1080 };
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=metal", "--enable-gpu"] });

async function clip(name, fn) {
  const ctx = await browser.newContext({ viewport: size, recordVideo: { dir: join(out, name), size } });
  const p = await ctx.newPage();
  await fn(p);
  await ctx.close();
}
const wait = (p, ms) => p.waitForTimeout(ms);

await clip("1-landing", async (p) => {
  await p.goto(`${base}/?3d`, { waitUntil: "networkidle" });
  await p.waitForSelector("canvas");
  await wait(p, 3500);
  const total = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const seconds = 48, fps = 30, steps = seconds * fps;
  for (let i = 1; i <= steps; i++) {
    await p.mouse.wheel(0, total / steps);
    await wait(p, 1000 / fps);
  }
  await wait(p, 2000);
});
await clip("2-dashboard", async (p) => {
  await p.goto(`${base}/dashboard?run=ai2-vds-frcnn__bosphorus-001__transfer-pgd`, { waitUntil: "networkidle" });
  await wait(p, 5000);
  await p.goto(`${base}/dashboard?run=ai2-rslearn-s1__bosphorus-001__transfer-pgd`, { waitUntil: "networkidle" });
  await wait(p, 5000);
});
await clip("3-report", async (p) => {
  await p.goto(`${base}/report`, { waitUntil: "networkidle" });
  await wait(p, 2500);
  for (let i = 0; i < 150; i++) { await p.mouse.wheel(0, 14); await wait(p, 33); }
  await wait(p, 1500);
});
await browser.close();
console.log("recorded to", out);
