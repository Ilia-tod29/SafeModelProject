// Renders every slide of the deck to an H.264 video, frame by frame (deterministic, no dropped frames),
// plus a still of the final frame. Output: submission/build/slide-NN.mp4, slide-NN.png, slides.json.
//
//   node tools/capture.mjs              all slides, 30 fps
//   node tools/capture.mjs --stills     final frames only (fast check)
//   node tools/capture.mjs --only 4     one slide
//   node tools/capture.mjs --mid        also save a mid-animation still per slide (motion check)
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, statSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const deck = join(here, "..", "deck");
const out = join(here, "..", "build");
mkdirSync(out, { recursive: true });

const args = process.argv.slice(2);
const flag = (n) => args.includes("--" + n);
const opt = (n, d) => (args.includes("--" + n) ? args[args.indexOf("--" + n) + 1] : d);
const FPS = Number(opt("fps", 30)), WORKERS = Number(opt("workers", 4)), ONLY = opt("only", null);
const HOLD = 1.0; // seconds of the final frame appended to each clip

// ---- tiny static server with Range support (video seeking needs it) ----
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };
const server = createServer((req, res) => {
  let p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  if (p.endsWith("/")) p += "index.html";
  const f = join(deck, p);
  if (!f.startsWith(deck) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const size = statSync(f).size, type = types[extname(f)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    const s = m[1] ? Number(m[1]) : 0, e = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${s}-${e}/${size}`, "Accept-Ranges": "bytes", "Content-Length": e - s + 1 });
    createReadStream(f, { start: s, end: e }).pipe(res);
  } else { res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" }); createReadStream(f).pipe(res); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/?capture=1`;

// system Chrome: has H.264, so the demo recording inside slide 4 is rendered too
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required", "--force-color-profile=srgb"] });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => { console.error("PAGE ERROR:", e.message); process.exitCode = 1; });
  await page.goto(url);
  await page.waitForFunction(() => window.__deck && window.__deck.ready, null, { timeout: 30000 });
  return page;
};

const first = await open();
const info = await first.evaluate(() => window.__deck.info());
const todo = info.map((s, i) => ({ ...s, index: i })).filter((s) => !ONLY || String(s.index + 1) === String(ONLY));
const nn = (i) => String(i + 1).padStart(2, "0");

async function renderSlide(page, s) {
  const base = join(out, "slide-" + nn(s.index));
  const shot = (t, opts) => page.evaluate(([i, tt]) => window.__deck.seek(i, tt), [s.index, t]).then(() => page.screenshot(opts));
  if (flag("mid")) await shot(s.duration * 0.45, { path: base + "-mid.png" });
  if (!flag("stills")) {
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-vf", "scale=in_range=full:out_range=tv,format=yuv420p", "-color_range", "tv", "-c:v", "libx264", "-profile:v", "high", "-crf", "20", "-preset", "medium", "-r", String(FPS), "-movflags", "+faststart", "-an", base + ".mp4"], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((res, rej) => ff.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c)))));
    const frames = Math.ceil(s.duration * FPS);
    let buf;
    for (let f = 0; f <= frames; f++) {
      buf = await shot(f / FPS, { type: "jpeg", quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    }
    for (let f = 0; f < HOLD * FPS; f++) if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    ff.stdin.end();
    await done;
  }
  await shot(s.duration, { path: base + ".png" });
  console.log(`slide ${nn(s.index)} ${s.id} ${s.duration.toFixed(1)}s done`);
}

const queue = todo.slice();
const pages = [first];
for (let i = 1; i < Math.min(WORKERS, queue.length); i++) pages.push(await open());
await Promise.all(pages.map(async (page) => { for (let s; (s = queue.shift()); ) await renderSlide(page, s); }));

if (!ONLY) writeFileSync(join(out, "slides.json"), JSON.stringify({ fps: FPS, hold: HOLD, stills_only: flag("stills"),
  data_provenance: JSON.parse(readFileSync(join(deck, "data.json"), "utf8")).provenance,
  slides: info.map((s, i) => ({ ...s, video: "slide-" + nn(i) + ".mp4", still: "slide-" + nn(i) + ".png" })) }, null, 2));
await browser.close();
server.close();
console.log("Total animated time: " + info.reduce((a, s) => a + s.duration, 0).toFixed(1) + " s over " + info.length + " slides");
