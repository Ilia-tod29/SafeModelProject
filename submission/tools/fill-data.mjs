// Fills deck/data.json from the pipeline's artifacts. Every number is read or summed from the
// artifact files; nothing is typed in. Only `team` and `demo` are kept from the existing data.json.
//
//   node submission/tools/fill-data.mjs [ARTIFACTS_DIR]      default: <repo>/artifacts
//
// What is computed (also in deck/README.md):
//   headline run H        report.headline.run_id            (its test T = H.name, its model = detector A)
//   detector B            the other model in manifest.models that has a run of test T on H's chip
//   chip.a / chip.b       H and B's run on the same chip: metrics.clean_count, metrics.vanished;
//                         boxes from detections_clean, "kept" if a retained detection_after lies within match_radius_px
//   overall.a / overall.b sums of metrics.clean_count / vanished / new_false over all runs of test T per model
//   sweep                 H.sweep and B's sweep (strength -> vanish_rate), safe limit from report.operating_limits[test=T]
//   other[]               the same sums for the other graded-style stress tests (gain, resolution)
//   counts                manifest scenes / models / runs; chips and areas are distinct chip_id and scene aoi
//   tests.*               "run" when runs of that kind exist; "not run" otherwise; checksum from defense/checksum.json
//   images                H's clean.webp and after.webp copied to deck/assets/chip-clean.webp, chip-after.webp
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const deck = join(here, "..", "deck");
const repo = join(here, "..", "..");
const art = resolve(process.argv[2] || join(repo, "artifacts"));
const tryRead = (p) => { try { return JSON.parse(readFileSync(join(art, p), "utf8")); } catch { return null; } };
const die = (m) => { console.error(m + " data.json left unchanged."); process.exit(1); };

const report = tryRead("report/report.json") || die("No report/report.json in " + art + ".");
const manifest = tryRead("manifest.json") || die("No manifest.json in " + art + ".");
const runs = (manifest.runs || []).map((id) => tryRead("runs/" + id + "/run.json")).filter(Boolean);
const H = runs.find((r) => r.run_id === (report.headline && report.headline.run_id)) || die("Headline run not found.");
const T = H.name;
// the test's key in report.json: the threat model for crafted noise ("transfer", "white_box"), the run name otherwise
const TK = H.kind === "perturbation" ? H.threat_model : T.replace(/-/g, "_");
const crafted_run = H.kind === "perturbation";
const card = (id) => (manifest.models || []).find((m) => m.model_id === id) || {};
const B = runs.find((r) => r.name === T && r.chip_id === H.chip_id && r.model_id !== H.model_id) || null;
const scene = tryRead("scenes/" + H.scene_id + "/scene.json") || {};
const pct = (lost, clean) => (clean ? Math.round((100 * lost) / clean) : 0);
const repoName = (m) => { const mm = /github\.com\/[^/]+\/([^/#?]+)/.exec(m.source_url || ""); return mm ? mm[1] : m.model_id; };

const sumOf = (modelId, test) => {
  const rs = runs.filter((r) => r.model_id === modelId && r.name === test && r.metrics);
  const s = { clean: 0, lost: 0, new_false: 0, chips: rs.length };
  rs.forEach((r) => { s.clean += r.metrics.clean_count; s.lost += r.metrics.vanished; s.new_false += r.metrics.new_false; });
  s.pct = pct(s.lost, s.clean);
  return s;
};
const boxes = (r) => {
  const rad = (r.metrics && r.metrics.match_radius_px) || 8, kept = (r.detections_after || []).filter((d) => d.status === "retained");
  return (r.detections_clean || []).map((d) => ({ x: +(d.x / 800).toFixed(4), y: +(d.y / 800).toFixed(4), status: kept.some((k) => Math.hypot(k.x - d.x, k.y - d.y) <= rad) ? "kept" : "lost" }));
};
const side = (r, letter) => r && {
  letter, model_id: r.model_id, repo: repoName(card(r.model_id)), publisher: card(r.model_id).publisher || "", licence: card(r.model_id).license || "",
  clean: r.metrics.clean_count, lost: r.metrics.vanished, kept: r.metrics.retained, boxes: boxes(r),
};

const prev = JSON.parse(readFileSync(join(deck, "data.json"), "utf8"));
const score = (report.scores || []).find((s) => s.test === TK);
const limit = (report.operating_limits || []).find((l) => l.test === TK);
const gradeOf = (test) => ((report.scores || []).find((s) => s.test === test) || {}).grade;
// the full-access run of the headline model on the headline chip: the upper bound drawn next to a transfer curve
const WB = crafted_run && H.threat_model === "transfer"
  ? runs.find((r) => r.kind === "perturbation" && r.threat_model === "white_box" && r.chip_id === H.chip_id && r.model_id === H.model_id) || null
  : null;
const wbSum = (modelId) => {
  const rs = runs.filter((r) => r.model_id === modelId && r.kind === "perturbation" && r.threat_model === "white_box" && r.metrics);
  const s = { clean: 0, lost: 0, new_false: 0, chips: rs.length };
  rs.forEach((r) => { s.clean += r.metrics.clean_count; s.lost += r.metrics.vanished; s.new_false += r.metrics.new_false; });
  s.pct = pct(s.lost, s.clean);
  return s;
};
const has = (pred) => runs.some(pred);
const cks = tryRead("defense/checksum.json") || {};
// checksum.json covers one scene: name its place so no slide reads as if every product was checked
const ckScene = (cks.scene_id && tryRead("scenes/" + cks.scene_id + "/scene.json")) || {};
const ckPlace = (ckScene.aoi_label || cks.scene_id || "").split(/[\s-]/)[0];
const ckGrade = ((report.scores || []).find((s) => s.test === "checksum") || {}).grade;
const date = scene.acquired_at ? new Date(scene.acquired_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

const data = {
  _readme: [
    "Generated by submission/tools/fill-data.mjs from artifacts/ (report.json, manifest.json, runs). Do not type numbers here: re-run the script.",
    "Hand-edited and preserved by the script: `team` (names, roles, photos) and `demo` (clip).",
    "After a hand edit run: node submission/tools/sync-data.mjs",
  ],
  provenance: report.provenance,
  generated_from: { report_generated_at: report.generated_at, headline_run: H.run_id },
  headline_sentence: report.headline.sentence,
  test: {
    name: T, key: TK, kind: H.kind, threat_model: H.threat_model || null, title: H.title,
    looks: H.params && H.params.looks, eps_db: (H.params && H.params.eps_db) ?? null,
    surrogate: H.surrogate_model_id || null, sweep_unit: (H.params && H.params.sweep_strength_unit) || "",
  },
  chip: {
    chip_id: H.chip_id, area: scene.aoi_label || scene.aoi || "", date, platform: scene.platform || "",
    image_clean: "assets/chip-clean.webp", image_after: "assets/chip-after.webp",
    a: side(H, "A"), b: side(B, "B"),
  },
  overall: { a: { ...sumOf(H.model_id, T), grade: score && score.run_ids.includes(H.run_id) ? score.grade : null }, b: B ? sumOf(B.model_id, T) : null },
  sweep: {
    a: H.sweep || [], b: (B && B.sweep) || [], a_full_access: (WB && WB.sweep) || [],
    safe_up_to: limit ? limit.safe_up_to : null, unit: limit ? limit.unit : (H.params && H.params.sweep_strength_unit) || "",
  },
  full_access: WB ? { a: wbSum(H.model_id), b: B ? wbSum(B.model_id) : null, grade: gradeOf("white_box") || null } : null,
  other: ["gain", "resolution"].filter((t) => has((r) => r.name === t)).map((t) => ({
    test: t, title: (runs.find((r) => r.name === t) || {}).title || t, a: sumOf(H.model_id, t), b: B ? sumOf(B.model_id, t) : null,
  })),
  counts: {
    scenes: (manifest.scenes || []).length, models: (manifest.models || []).length, runs: runs.length,
    stress_runs: runs.filter((r) => r.kind === "stress").length,
    chips: new Set(runs.map((r) => r.chip_id)).size,
    areas: new Set((manifest.scenes || []).map((s) => (tryRead("scenes/" + s + "/scene.json") || {}).aoi || s.split("-")[0])).size,
  },
  tests: {
    speckle: has((r) => r.name === "speckle") ? "run" : "not run",
    gain: has((r) => r.name === "gain") ? "run" : "not run",
    resolution: has((r) => r.name === "resolution") ? "run" : "not run",
    other_date: has((r) => r.name === "other-date") ? "run" : "not run",
    white_box: has((r) => r.threat_model === "white_box") ? "run" : "not run",
    transfer: has((r) => r.threat_model === "transfer") ? "run" : "not run",
    checksum: cks.verified === true ? "verified" : cks.tamper_detected === true ? "built" : "not run",
  },
};

// labels shown in the report card on slide 3: a grade where the report gives one, otherwise the status
const st = (k) => (data.tests[k] === "run" ? "RUN" : data.tests[k] === "not run" ? "NOT RUN" : data.tests[k].toUpperCase());
data.card = {
  speckle: gradeOf("speckle") || st("speckle"),
  gain_resolution: data.tests.gain === "run" && data.tests.resolution === "run" ? "RUN" : "NOT RUN",
  transfer: gradeOf("transfer") || st("transfer"), white_box: gradeOf("white_box") || st("white_box"),
  checksum: data.tests.checksum === "verified" ? ckGrade || "VERIFIED" : data.tests.checksum === "built" ? "NOT VERIFIED" : "NOT RUN",
};
data.checksum_note = data.tests.checksum === "verified"
  ? `${ckPlace.toUpperCase()} PRODUCT: CATALOGUE MATCH` + (cks.tamper_detected === true ? " · ALTERED COPY: MISMATCH" : "")
  : data.tests.checksum === "built" ? "MECHANISM BUILT · CATALOGUE COMPARISON IS THE NEXT STEP" : "NOT RUN";

// one-line caption for the result slide, composed from the sums above
const o = data.other.map((x) => `${x.test} (A lost ${x.a.lost} of ${x.a.clean}` + (x.b ? `, B ${x.b.lost} of ${x.b.clean})` : ")")).join(", ");
const fa = data.full_access;
data.result_caption = crafted_run
  ? `Same ${data.counts.chips} Sentinel-1 chips. Noise of at most ${data.test.eps_db} dB per pixel, crafted on the other model ` +
    `and written back in the product format; ${data.overall.a.new_false + (data.overall.b ? data.overall.b.new_false : 0)} false ships added.` +
    (fa ? ` With full access to the weights: A lost ${fa.a.pct}%` + (fa.b ? `, B ${fa.b.pct}%.` : ".") : "")
  : `Same ${data.counts.chips} Sentinel-1 chips, same test, no attacker.` + (o ? ` Also run: ${o}.` : "");

const crafted = data.tests.white_box === "run" && data.tests.transfer === "run";
data.progress = [
  { label: `${data.counts.scenes} Sentinel-1 scenes, ${data.counts.areas} Black Sea areas`, status: data.counts.scenes ? "done" : "next" },
  { label: `${data.counts.models} published detectors running`, status: has((r) => r.kind === "clean") ? "done" : "next" },
  { label: "Natural stress: speckle, gain, resolution, date", status: data.counts.stress_runs ? "done" : "next" },
  { label: "Generated report with operating limits", status: "done" },
  { label: "Product site: story, dashboard, report", status: existsSync(join(repo, "web", "src", "app", "dashboard", "page.tsx")) ? "done" : "next" },
  { label: data.tests.checksum === "verified" ? `Checksum verified: ${ckPlace} product` : "Checksum defence", status: data.tests.checksum === "verified" ? "done" : data.tests.checksum === "built" ? "built, not yet verified" : "next" },
  { label: "Crafted noise: no access, full access", status: crafted ? "done" : "next" },
];
data.demo = prev.demo;
data.team = prev.team;

for (const k of ["clean", "after"]) {
  const src = join(art, "runs", H.run_id, k + ".webp");
  if (existsSync(src)) copyFileSync(src, join(deck, "assets", "chip-" + k + ".webp")); else console.warn("WARNING: missing " + src);
}
writeFileSync(join(deck, "data.json"), JSON.stringify(data, null, 2) + "\n");
console.log(`data.json filled from ${art} (provenance: ${data.provenance}).`);
console.log(`  ${T} on ${H.chip_id}: A ${data.chip.a.lost}/${data.chip.a.clean} lost` + (B ? `, B ${data.chip.b.lost}/${data.chip.b.clean}` : "") +
  ` | overall A ${data.overall.a.lost}/${data.overall.a.clean} (${data.overall.a.pct}%)` + (B ? `, B ${data.overall.b.lost}/${data.overall.b.clean} (${data.overall.b.pct}%)` : ""));
if (!B) console.warn("WARNING: no second model ran the headline test on the headline chip. Slides 1, 4 and 7 compare two detectors.");
if (data.provenance !== "real") console.warn("WARNING: provenance is not 'real'. Do not submit a deck built from this.");
if (!crafted_run && crafted) console.warn("NOTE: crafted-noise runs exist but the headline is natural stress. The deck text (slides 1, 4, 7) is written for a crafted-noise headline.");
if (crafted_run && !WB) console.warn("WARNING: no full-access run on the headline chip; slide 7 draws no upper-bound line.");
await import("./sync-data.mjs");
