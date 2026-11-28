// Prints browser console output and page errors for a URL. Usage: node scripts/console-check.mjs [url]
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:3111/?3d";
const b = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=metal", "--enable-gpu"] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on("console", (m) => console.log(m.type(), m.text().slice(0, 1500)));
p.on("pageerror", (e) => console.log("PAGEERR", e.message));
await p.goto(url, { waitUntil: "networkidle" });
await p.waitForTimeout(5000);
console.log(
  "renderer:",
  await p.evaluate(() => {
    const c = document.querySelector("canvas");
    const gl = c?.getContext("webgl2");
    const e = gl?.getExtension("WEBGL_debug_renderer_info");
    return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "n/a";
  }),
);
await b.close();
