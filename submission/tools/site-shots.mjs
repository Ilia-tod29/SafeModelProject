// Screenshots of the running product site, for planning the demo recording.
//   node tools/site-shots.mjs [baseUrl]     default http://localhost:3111   -> submission/build/site/*.jpg
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const base = process.argv.slice(2).find((a) => !a.startsWith("--")) || "http://localhost:3111";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "build", "site");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
for (const path of ["/dashboard", "/report", "/connect"]) {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, path.slice(1) + ".jpg"), fullPage: true, type: "jpeg", quality: 70 });
  const heads = await page.evaluate(() => Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => h.tagName + " " + h.textContent.trim().slice(0, 90)));
  console.log(path, "\n  " + heads.join("\n  "));
}
// deep links used in the shot list: the same chip and test for the two detectors
for (const id of ["ai2-vds-frcnn__bosphorus-002__speckle", "ai2-rslearn-s1__bosphorus-002__speckle"]) {
  await page.goto(base + "/dashboard?run=" + id, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, "run-" + id.split("__")[0] + ".jpg"), type: "jpeg", quality: 70 });
  const body = await page.evaluate(() => document.body.innerText);
  const rate = /VANISH RATE\s*([\d.]+%)/i.exec(body), of = /(\d+) of (\d+) vessels/i.exec(body.replace(/\s+/g, " ")), tm = /Target model\s*(\S+)/i.exec(body);
  console.log("deep link", id, "->", rate && rate[1], of && of[0], "| target model:", tm && tm[1]);
}
if (process.argv.includes("--links")) { await browser.close(); process.exit(0); }
await page.goto(base + "/", { waitUntil: "networkidle" });
await page.waitForTimeout(2500);
const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
console.log("/ scroll height", total);
for (let i = 0; i <= 8; i++) {
  await page.evaluate((y) => scrollTo(0, y), (total * i) / 8);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: join(out, "landing-" + i + ".jpg"), type: "jpeg", quality: 70 });
  const txt = await page.evaluate(() => {
    const vis = [];
    document.querySelectorAll("h1,h2,h3,p").forEach((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); if (r.top >= 0 && r.bottom <= innerHeight && r.width > 0 && Number(s.opacity) > 0.5 && e.textContent.trim()) vis.push(e.textContent.trim().slice(0, 110)); });
    return vis.slice(0, 6);
  });
  console.log(" landing", i, JSON.stringify(txt));
}
await browser.close();
