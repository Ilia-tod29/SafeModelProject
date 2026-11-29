import type { Chip, Detection, LonLat, Report, Run, Scene, SmpData } from "@/lib/types";
import {
  centroid,
  chipOf,
  fates,
  fmtDate,
  fmtDateSpan,
  headlineRun,
  newDetections,
  rings,
  sceneOf,
  scenePin,
  stressRunsFor,
} from "@/lib/derive";
import { DEG, remap, smoothstep } from "./geo";

/** Beats of the landing story, in scroll order. Heights are in viewport heights. */
export const BEATS = [
  { id: "hero", vh: 110 },
  { id: "exposure", vh: 190 },
  { id: "baseline", vh: 190 },
  { id: "test", vh: 280 },
  { id: "stress", vh: 210 },
  { id: "defence", vh: 220 },
  { id: "report", vh: 190 },
  { id: "closing", vh: 180 },
] as const;
export type BeatId = (typeof BEATS)[number]["id"];
export const beatIndex = (id: BeatId) => BEATS.findIndex((b) => b.id === id);

/** Scroll state shared by the DOM and the 3D scene. Mutated in place, never re-rendered. */
export const story = {
  /** progress 0..1 through each beat's section */
  p: new Float32Array(BEATS.length),
  /** beat index + progress, continuous */
  t: 0,
};

export interface StoryMark {
  det: Detection;
  /** 0..1 across the chip, left to right / top to bottom */
  u: number;
  v: number;
  /** clean detection lost in the headline run */
  vanishes: boolean;
  /** lost in stress run A / B */
  stressA: boolean;
  stressB: boolean;
  /** false detection that appears in the headline run */
  isNew: boolean;
  /** order of appearance on the baseline beat, 0..1 */
  order: number;
}

/** An area of interest and every Sentinel-1 scene taken over it. */
export interface Site {
  aoi: string;
  label: string;
  at: LonLat;
  scenes: Scene[];
}

/** One label per place: "S1C · 3 dates · 06 Sept – 05 Nov 2026". */
export function siteDates(site: Site): string {
  const first = site.scenes[0];
  const last = site.scenes[site.scenes.length - 1];
  const platforms = [...new Set(site.scenes.map((s) => s.platform))].join("/");
  if (site.scenes.length === 1) return `${platforms} · ${fmtDate(first.acquired_at)}`;
  return `${platforms} · ${site.scenes.length} dates · ${fmtDateSpan(first.acquired_at, last.acquired_at)}`;
}

export interface StoryModel {
  data: SmpData;
  report: Report | null;
  run: Run | undefined;
  scene: Scene | undefined;
  chip: Chip | undefined;
  chipW: number;
  chipH: number;
  marks: StoryMark[];
  cleanCount: number;
  vanishCount: number;
  stress: Run[];
  pins: { scene: Scene; at: LonLat }[];
  /** the same pins grouped by area of interest, one per place, scenes oldest first */
  sites: Site[];
  /** centre of all pins, and how far apart they are (degrees) */
  region: { at: LonLat; span: number };
  checksumScene: Scene | undefined;
  anyMock: boolean;
}

export function buildStory(data: SmpData): StoryModel {
  const run = headlineRun(data);
  const scene = run ? sceneOf(data, run.scene_id) : data.scenes[0];
  const chip = run ? chipOf(data, run) : scene?.chips[0];
  const chipW = chip?.width ?? 800;
  const chipH = chip?.height ?? 800;
  const stress = stressRunsFor(data, run);

  const lostIn = (r: Run | undefined) =>
    new Set(r ? fates(r).filter((f) => f.status === "vanished").map((f) => f.det.det_id) : []);
  const lostA = lostIn(stress[0]?.chip_id === run?.chip_id ? stress[0] : undefined);
  const lostB = lostIn(stress[1]?.chip_id === run?.chip_id ? stress[1] : undefined);

  const fs = run ? fates(run) : [];
  const byScore = [...fs].sort((a, b) => b.det.score - a.det.score).map((f) => f.det.det_id);
  const marks: StoryMark[] = [
    ...fs.map((f) => ({
      det: f.det,
      u: f.det.x / chipW,
      v: f.det.y / chipH,
      vanishes: f.status === "vanished",
      stressA: lostA.has(f.det.det_id),
      stressB: lostB.has(f.det.det_id),
      isNew: false,
      order: byScore.indexOf(f.det.det_id) / Math.max(1, fs.length - 1),
    })),
    ...(run ? newDetections(run) : []).map((det) => ({
      det,
      u: det.x / chipW,
      v: det.y / chipH,
      vanishes: false,
      stressA: false,
      stressB: false,
      isNew: true,
      order: 0,
    })),
  ];

  const pins = data.scenes.map((s) => ({ scene: s, at: scenePin(s) }));
  const sites: Site[] = [];
  for (const p of pins) {
    const site = sites.find((x) => x.aoi === p.scene.aoi);
    if (site) site.scenes.push(p.scene);
    else sites.push({ aoi: p.scene.aoi, label: p.scene.aoi_label, at: p.at, scenes: [p.scene] });
  }
  for (const site of sites) site.scenes.sort((a, b) => a.acquired_at.localeCompare(b.acquired_at));
  const all = pins.map((p) => p.at);
  const at = all.length ? centroid(all) : ([29, 43] as LonLat);
  const span = Math.max(
    1.5,
    ...all.map((p) => Math.hypot((p[0] - at[0]) * Math.cos((at[1] * Math.PI) / 180), p[1] - at[1]) * 2),
  );

  const ck = data.report?.defense?.checksum;
  return {
    data,
    report: data.report,
    run,
    scene,
    chip,
    chipW,
    chipH,
    marks,
    cleanCount: fs.length,
    vanishCount: fs.filter((f) => f.status === "vanished").length,
    stress,
    pins,
    sites,
    region: { at, span },
    checksumScene: (ck && sceneOf(data, ck.scene_id)) || scene,
    anyMock:
      data.scenes.some((s) => s.provenance === "mock") ||
      data.runs.some((r) => r.provenance === "mock") ||
      data.report?.provenance === "mock",
  };
}

// ---------- choreography shared by DOM and 3D ----------

/** Position of the perturbation front across the chip (−0.05 … 1.5, i.e. it runs on past the edge) for a progress through the test beat. */
export const sweepAt = (pTest: number) => -0.05 + remap(pTest, 0.14, 0.76) * 1.55;

/** How far a vanishing mark has gone (0 alive … 1 gone) for a given front position. */
export const vanishAt = (sweep: number, u: number) => remap(sweep - u, 0, 0.07);

/** Number of clean detections already lost at this front position. */
export function lostAt(model: StoryModel, sweep: number): number {
  let n = 0;
  for (const m of model.marks) if (m.vanishes && sweep - m.u > 0.035) n++;
  return n;
}

export const footprintCentre = (scene: Scene | undefined): LonLat | undefined => {
  const r = rings(scene?.footprint)[0];
  return r?.length ? centroid(r.slice(0, -1)) : undefined;
};

// ---------- state shared between the 3D scene and its DOM labels ----------

/** Written by the 3D scene every frame. */
export const view = {
  /** camera altitude above the surface, in Earth radii */
  alt: 3,
  /** opacity of the chip stage (it only exists near the surface) */
  chip: 0,
};

/** 1 between b and c, easing in over a→b and out over c→d. */
export const win = (v: number, a: number, b: number, c: number, d: number) =>
  smoothstep(a, b, v) * (1 - smoothstep(c, d, v));

export const CAMERA_FOV = 30;

/** Altitude at which the chip fills about 60% of the viewport height. */
export function chipAltitude(model: StoryModel): number {
  const b = model.chip?.bounds_lonlat;
  const h = b ? (b[3] - b[1]) * DEG : 0.004;
  return h / (0.6 * 2 * Math.tan((CAMERA_FOV / 2) * DEG));
}

export interface MarkState {
  appear: number;
  vanish: number;
}

/** Where a detection marker is in its life, for the current scroll position. */
export function markState(m: StoryMark, out: MarkState): MarkState {
  const p2 = story.p[2];
  const p3 = story.p[3];
  const p4 = story.p[4];
  const sweep = sweepAt(p3);
  const reset = smoothstep(0.02, 0.1, p4);
  if (m.isNew) {
    out.appear = remap(sweep - m.u, 0, 0.05) * (1 - reset);
    out.vanish = 0;
    return out;
  }
  const start = 0.44 + m.order * 0.3;
  out.appear = story.t >= 3 ? 1 : remap(p2, start, start + 0.07);
  const head = m.vanishes ? vanishAt(sweep, m.u) * (1 - reset) : 0;
  const a = m.stressA ? win(p4, 0.18, 0.26, 0.5, 0.56) : 0;
  const b = m.stressB ? smoothstep(0.6, 0.68, p4) : 0;
  out.vanish = Math.max(head, a, b);
  return out;
}

/** Lon/lat of a point given in chip-relative coordinates (u right, v down). */
export function chipLonLat(chip: Chip, u: number, v: number): LonLat {
  const [w, s, e, n] = chip.bounds_lonlat;
  return [w + (e - w) * u, n + (s - n) * v];
}

/** Defence beat: the product travels from the satellite to the ground. */
export const downlink = {
  head: () => remap(story.p[beatIndex("defence")], 0.18, 0.62),
  vis: () => win(story.t, 5.12, 5.3, 6.02, 6.2),
};

export function downlinkPoints(model: StoryModel): { g: LonLat; sat: LonLat; mid: LonLat } {
  const g = footprintCentre(model.checksumScene) ?? model.region.at;
  const sat: LonLat = [g[0] + 5.5, g[1] + 4.5];
  return { g, sat, mid: [(g[0] + sat[0]) / 2, (g[1] + sat[1]) / 2] };
}
