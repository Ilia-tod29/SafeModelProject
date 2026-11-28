// Fills deck/data.json from the pipeline's artifacts. Nothing is invented: a value that cannot be
// read from the artifacts stays "TBD". Team, demo and progress labels are never touched
// (progress *statuses* are inferred, see below, and can be corrected by hand afterwards).
//
//   node submission/tools/fill-data.mjs [ARTIFACTS_DIR]      default: <repo>/artifacts
//   node submission/tools/fill-data.mjs artifacts/_fixtures  (mock data: the deck then shows "SIMULATED DATA")
//
// Mapping (also in deck/README.md):
//   provenance                   <- report.provenance
//   headline_sentence            <- report.headline.sentence
//   realistic.*                  <- run R = report.headline.run_id if its threat_model is "transfer",
//                                   else the first run_id of report.scores[test=transfer]
//        .vanish_rate_pct        <- round(100 * R.metrics.vanish_rate)
//        .clean_count / .vanished<- R.metrics.clean_count / R.metrics.vanished
//        .strength_db            <- R.metrics.linf_db
//   full_access.vanish_rate_pct  <- white_box run on the same chip as R (else first of scores[test=white_box]),
//                                   round(100 * metrics.vanish_rate)
//   counts.scenes                <- manifest.scenes.length
//   counts.models                <- distinct model_id + surrogate_model_id over all runs
//   counts.tests                 <- number of runs whose kind is not "clean"
//   grades.<test>                <- report.scores[test].grade
//   hook.image / .detections     <- R's clean.webp copied to deck/assets/hook.webp; R.detections_clean,
//                                   "retained" if a retained detection_after lies within match_radius_px
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const deck = join(here, "..", "deck");
const art = resolve(process.argv[2] || join(here, "..", "..", "artifacts"));
const read = (p) => JSON.parse(readFileSync(join(art, p), "utf8"));
const tryRead = (p) => { try { return read(p); } catch { return null; } };

const report = tryRead("report/report.json");
if (!report) { console.error("No report at " + join(art, "report/report.json") + ". data.json left unchanged."); process.exit(1); }
const manifest = tryRead("manifest.json") || { scenes: [], runs: [] };
const run = (id) => (id ? tryRead("runs/" + id + "/run.json") : null);
const score = (t) => (report.scores || []).find((s) => s.test === t);
const pct = (m) => (m && typeof m.vanish_rate === "number" ? Math.round(m.vanish_rate * 100) : "TBD");
const val = (v) => (v == null ? "TBD" : v);

const data = JSON.parse(readFileSync(join(deck, "data.json"), "utf8"));
data.provenance = report.provenance || "TBD";
data.headline_sentence = val(report.headline && report.headline.sentence);

let R = run(report.headline && report.headline.run_id);
if (!R || R.threat_model !== "transfer") R = run(score("transfer") && score("transfer").run_ids[0]) || null;
data.realistic = R && R.metrics
  ? { run_id: R.run_id, vanish_rate_pct: pct(R.metrics), clean_count: val(R.metrics.clean_count), vanished: val(R.metrics.vanished), strength_db: val(R.metrics.linf_db) }
  : { run_id: "TBD", vanish_rate_pct: "TBD", clean_count: "TBD", vanished: "TBD", strength_db: "TBD" };

const wbIds = (score("white_box") && score("white_box").run_ids) || [];
const WB = run(wbIds.find((id) => R && run(id) && run(id).chip_id === R.chip_id) || wbIds[0]);
data.full_access = { vanish_rate_pct: WB ? pct(WB.metrics) : "TBD" };

const runs = (manifest.runs || []).map(run).filter(Boolean);
const models = new Set(); runs.forEach((r) => { models.add(r.model_id); if (r.surrogate_model_id) models.add(r.surrogate_model_id); });
data.counts = {
  scenes: (manifest.scenes || []).length || "TBD",
  models: models.size || "TBD",
  tests: runs.filter((r) => r.kind !== "clean").length || "TBD",
};
for (const t of Object.keys(data.grades)) data.grades[t] = val(score(t) && score(t).grade);

// opening slide: the real chip of the headline run, boxes from its clean detections
const H = R || WB;
if (H && existsSync(join(art, "runs", H.run_id, "clean.webp"))) {
  copyFileSync(join(art, "runs", H.run_id, "clean.webp"), join(deck, "assets", "hook.webp"));
  const size = 800, rad = (H.metrics && H.metrics.match_radius_px) || 8;
  const kept = (H.detections_after || []).filter((d) => d.status === "retained");
  data.hook.image = "assets/hook.webp";
  data.hook.caption = "Contains modified Copernicus Sentinel data 2026" + (report.provenance === "mock" ? " · SIMULATED" : "");
  data.hook.detections = (H.detections_clean || []).map((d) => ({
    x: +(d.x / size).toFixed(4), y: +(d.y / size).toFixed(4),
    status: kept.some((k) => Math.hypot(k.x - d.x, k.y - d.y) <= rad) ? "retained" : "vanished",
  }));
}

// progress statuses, inferred conservatively; "mock" is shown on the slide as a tag
const real = report.provenance === "real";
const st = (ok) => (ok ? (real ? "done" : "mock") : "TBD");
const kinds = (pred) => runs.some(pred);
const set = (i, s) => { if (data.progress[i]) data.progress[i].status = s; };
set(0, st((manifest.scenes || []).length > 0));
set(1, st(kinds((r) => r.kind === "clean")));
set(2, st(kinds((r) => r.threat_model === "white_box") && kinds((r) => r.threat_model === "transfer")));
set(3, st(kinds((r) => r.kind === "stress")));
set(4, st(!!(report.defense && report.defense.checksum && report.defense.checksum.verified)));
set(5, st(true));
// item 6 (product site) cannot be inferred from artifacts: set it by hand.

writeFileSync(join(deck, "data.json"), JSON.stringify(data, null, 2) + "\n");
console.log("data.json filled from " + art + " (provenance: " + data.provenance + ").");
if (R && R.survives_product_format !== true) console.warn("WARNING: the realistic run does not have survives_product_format=true. Slide 7 says the noise must survive the product format: check before pitching.");
const said = /(\d+(?:\.\d+)?)\s*%/.exec(String(data.headline_sentence));
if (said && data.realistic.vanish_rate_pct !== "TBD" && Math.round(Number(said[1])) !== data.realistic.vanish_rate_pct)
  console.warn("WARNING: the headline sentence says " + said[1] + "% but the realistic run " + data.realistic.run_id + " gives " + data.realistic.vanish_rate_pct + "%. Slide 4 shows both: make them agree (edit data.json) before pitching.");
if (data.provenance !== "real") console.warn("WARNING: provenance is not 'real'. Do not submit a deck built from this.");
await import("./sync-data.mjs");
