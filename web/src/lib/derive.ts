import type { Chip, Detection, DetectionStatus, Footprint, LonLat, Run, Scene, SmpData } from "./types";

// ---------- detections ----------

export interface Fate {
  det: Detection;
  /** What happened to this clean detection after the change. */
  status: "retained" | "vanished";
  /** Matching detection after the change, if retained. */
  after?: Detection;
}

/**
 * Fate of every clean detection. The pipeline writes it on each clean detection's `status`;
 * that is honoured. Partners are found with the pipeline's own rule (`smp.common.match_detections`):
 * clean detections in order, each takes the nearest unused retained detection within the match
 * radius. Ids before and after the change are numbered independently, so they are never compared.
 */
export function fates(run: Run): Fate[] {
  const radius = run.metrics?.match_radius_px ?? 8;
  const live = (run.detections_after ?? []).filter((d) => d.status !== "vanished" && d.status !== "new");
  const used = new Set<Detection>();
  return (run.detections_clean ?? []).map((det) => {
    let best: Detection | undefined;
    let bestD = radius;
    if (det.status !== "vanished") {
      for (const d of live) {
        const dist = Math.hypot(d.x - det.x, d.y - det.y);
        if (!used.has(d) && dist <= bestD) {
          best = d;
          bestD = dist;
        }
      }
    }
    if (det.status === "vanished" || (!best && det.status !== "retained")) return { det, status: "vanished" };
    if (best) used.add(best);
    return { det, status: "retained", after: best };
  });
}

export const newDetections = (run: Run): Detection[] =>
  (run.detections_after ?? []).filter((d) => d.status === "new");

// ---------- lookups ----------

export const sceneOf = (data: SmpData, sceneId: string): Scene | undefined =>
  data.scenes.find((s) => s.scene_id === sceneId);

export const runOf = (data: SmpData, runId: string | null | undefined): Run | undefined =>
  runId ? data.runs.find((r) => r.run_id === runId) : undefined;

export function chipOf(data: SmpData, run: Run): Chip | undefined {
  const scene = sceneOf(data, run.scene_id);
  return scene?.chips.find((c) => c.chip_id === run.chip_id) ?? scene?.chips[0];
}

/** The run the story and report lead with. Falls back sensibly if the manifest names none. */
export function headlineRun(data: SmpData): Run | undefined {
  return (
    runOf(data, data.manifest.headline_run_id) ??
    runOf(data, data.report?.headline.run_id) ??
    data.runs.find((r) => r.kind === "perturbation" && r.threat_model === "transfer") ??
    data.runs.find((r) => r.kind === "perturbation") ??
    data.runs.find((r) => r.kind !== "clean")
  );
}

/**
 * Natural-variation runs to show next to the headline run: same chip first. Leaves out the
 * headline run itself and "another date", whose vanish rate is not a model failure (vessels move).
 */
export function stressRunsFor(data: SmpData, run: Run | undefined): Run[] {
  const stress = data.runs.filter(
    (r) => r.kind === "stress" && r.run_id !== run?.run_id && r.params.test !== "other-date",
  );
  const same = run ? stress.filter((r) => r.chip_id === run.chip_id && r.model_id === run.model_id) : [];
  return (same.length ? same : stress).slice(0, 2);
}

// ---------- test taxonomy ----------

export type TestGroup = "baseline" | "white_box" | "transfer" | "stress";

export function groupOf(run: Run): TestGroup {
  if (run.kind === "clean") return "baseline";
  if (run.kind === "stress") return "stress";
  return run.threat_model === "white_box" ? "white_box" : "transfer";
}

export const GROUPS: { id: TestGroup; label: string; blurb: string }[] = [
  { id: "baseline", label: "Baseline", blurb: "What the model sees on the untouched product." },
  { id: "transfer", label: "Crafted noise · no model access", blurb: "Noise computed on a stand-in model, then tried on the target." },
  { id: "white_box", label: "Crafted noise · full access", blurb: "Worst case: noise computed from the target's own gradients." },
  { id: "stress", label: "Natural variation", blurb: "Speckle and other dates. No adversary involved." },
];

const TEST_LABELS: Record<string, string> = {
  white_box: "Crafted noise, full access",
  transfer: "Crafted noise, no model access",
  speckle: "Radar speckle",
  other_date: "Another date",
  checksum: "Product integrity",
};

export const humanise = (s: string) =>
  s.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const testLabel = (test: string) => TEST_LABELS[test] ?? humanise(test);

/** Unit of the sweep's strength axis. */
export function strengthUnit(run: Run): string {
  if (run.kind === "perturbation") return "dB";
  if ("looks" in run.params) return "looks";
  if ("days" in run.params) return "days";
  return "";
}

export function strengthAxisLabel(run: Run): string {
  if (run.kind === "perturbation") return "Noise strength, dB";
  const u = strengthUnit(run);
  return u ? `Stress level, ${u}` : "Stress level";
}

// ---------- formatting ----------

export const pct = (v: number | null | undefined, digits = 0) =>
  v == null || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits)}%`;

export const num = (v: number | null | undefined, digits = 2) =>
  v == null || Number.isNaN(v) ? "–" : v.toFixed(digits);

export function fmtDate(iso: string | undefined, withTime = false): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  if (!withTime) return date;
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date} · ${time} UTC`;
}

/** "06 Sept – 05 Nov 2026": the year is written once when both dates share it. */
export function fmtDateSpan(from: string, to: string): string {
  if (from.slice(0, 10) === to.slice(0, 10)) return fmtDate(from);
  const d = new Date(from);
  if (Number.isNaN(d.getTime()) || from.slice(0, 4) !== to.slice(0, 4)) return `${fmtDate(from)} – ${fmtDate(to)}`;
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })} – ${fmtDate(to)}`;
}

export const fmtLonLat =(lon: number, lat: number) =>
  `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`;

export function fmtParam(v: unknown): string {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (v == null) return "–";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// ---------- geometry ----------

export function rings(fp: Footprint | undefined | null): LonLat[][] {
  if (!fp) return [];
  if (fp.type === "Polygon") return fp.coordinates.slice(0, 1);
  if (fp.type === "MultiPolygon") return fp.coordinates.map((p) => p[0]).filter(Boolean);
  return [];
}

export function centroid(points: LonLat[]): LonLat {
  if (!points.length) return [0, 0];
  let x = 0;
  let y = 0;
  for (const [lon, lat] of points) {
    x += lon;
    y += lat;
  }
  return [x / points.length, y / points.length];
}

export const chipCentre = (chip: Chip): LonLat => [
  (chip.bounds_lonlat[0] + chip.bounds_lonlat[2]) / 2,
  (chip.bounds_lonlat[1] + chip.bounds_lonlat[3]) / 2,
];

/** Where to pin a scene on the map: its first chip, or the footprint centre. */
export function scenePin(scene: Scene): LonLat {
  if (scene.chips[0]) return chipCentre(scene.chips[0]);
  return centroid(rings(scene.footprint)[0] ?? []);
}

export const STATUS_LABEL: Record<DetectionStatus, string> = {
  retained: "Retained",
  vanished: "Vanished",
  new: "New (false)",
};
