import * as THREE from "three";
import type { LonLat } from "@/lib/types";

export const DEG = Math.PI / 180;

/** Unit-sphere convention used everywhere: +Y north pole, lon 0 on +Z. */
export function ll(lon: number, lat: number, r = 1, out = new THREE.Vector3()): THREE.Vector3 {
  const la = lat * DEG;
  const lo = lon * DEG;
  const c = Math.cos(la);
  return out.set(r * c * Math.sin(lo), r * Math.sin(la), r * c * Math.cos(lo));
}

export interface GeoFile {
  /** flat [lon, lat, lon, lat, ...] polylines */
  land: number[][];
  coast?: number[][];
  coastLow?: number[][];
  borders: number[][];
  bbox?: [number, number, number, number];
}

const cache = new Map<string, Promise<GeoFile>>();
export function loadGeo(name: "world" | "region"): Promise<GeoFile> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`/geo/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`geo/${name}.json: HTTP ${r.status}`);
      return r.json() as Promise<GeoFile>;
    });
    cache.set(name, p);
  }
  return p;
}

const inside = (lon: number, lat: number, b: [number, number, number, number]) =>
  lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3];

/** Line-segment positions on the sphere. Segments wholly inside `skip` are left out. */
export function lineSegments(lines: number[][], r: number, skip?: [number, number, number, number]): Float32Array {
  let n = 0;
  for (const l of lines) n += l.length / 2 - 1;
  const out = new Float32Array(n * 6);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let o = 0;
  for (const l of lines) {
    for (let i = 0; i + 3 < l.length; i += 2) {
      if (skip && inside(l[i], l[i + 1], skip) && inside(l[i + 2], l[i + 3], skip)) continue;
      ll(l[i], l[i + 1], r, a);
      ll(l[i + 2], l[i + 3], r, b);
      out[o++] = a.x; out[o++] = a.y; out[o++] = a.z;
      out[o++] = b.x; out[o++] = b.y; out[o++] = b.z;
    }
  }
  return out.subarray(0, o);
}

/** Land mask as a canvas: white land on black, equirectangular over `bbox`. */
export function landCanvas(
  rings: number[][],
  width: number,
  height: number,
  bbox: [number, number, number, number] = [-180, -90, 180, 90],
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  const kx = width / (bbox[2] - bbox[0]);
  const ky = height / (bbox[3] - bbox[1]);
  ctx.beginPath();
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const x = (r[i] - bbox[0]) * kx;
      const y = (bbox[3] - r[i + 1]) * ky;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fillStyle = "#fff";
  ctx.fill("evenodd");
  return c;
}

/** Ring without its closing duplicate, longitudes unwrapped around the first vertex. */
export function cleanRing(ring: LonLat[]): LonLat[] {
  if (!ring.length) return [];
  const pts = ring.map(([lon, lat]) => [lon, lat] as LonLat);
  const last = pts[pts.length - 1];
  if (pts.length > 1 && last[0] === pts[0][0] && last[1] === pts[0][1]) pts.pop();
  const ref = pts[0][0];
  for (const p of pts) {
    while (p[0] - ref > 180) p[0] -= 360;
    while (p[0] - ref < -180) p[0] += 360;
  }
  return pts;
}

/** Triangulate a lon/lat polygon and drape it on the sphere (each triangle split `levels` times). */
export function drapePolygon(ring: LonLat[], r: number, levels = 2): number[] {
  const pts = cleanRing(ring);
  if (pts.length < 3) return [];
  const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const out: number[] = [];
  const v = new THREE.Vector3();
  const push = (p: THREE.Vector2) => {
    ll(p.x, p.y, r, v);
    out.push(v.x, v.y, v.z);
  };
  const split = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, n: number) => {
    if (n === 0) {
      push(a); push(b); push(c);
      return;
    }
    const ab = a.clone().add(b).multiplyScalar(0.5);
    const bc = b.clone().add(c).multiplyScalar(0.5);
    const ca = c.clone().add(a).multiplyScalar(0.5);
    split(a, ab, ca, n - 1);
    split(ab, b, bc, n - 1);
    split(ca, bc, c, n - 1);
    split(ab, bc, ca, n - 1);
  };
  for (const [i, j, k] of faces) split(contour[i], contour[j], contour[k], levels);
  return out;
}

/** Outline of a lon/lat ring as line segments following the sphere. */
export function drapeOutline(ring: LonLat[], r: number, steps = 8): number[] {
  const pts = cleanRing(ring);
  const out: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    for (let s = 0; s < steps; s++) {
      const u0 = s / steps;
      const u1 = (s + 1) / steps;
      ll(p[0] + (q[0] - p[0]) * u0, p[1] + (q[1] - p[1]) * u0, r, a);
      ll(p[0] + (q[0] - p[0]) * u1, p[1] + (q[1] - p[1]) * u1, r, b);
      out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  return out;
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const remap = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
export const smooth = (v: number) => v * v * v * (v * (v * 6 - 15) + 10);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = remap(v, a, b);
  return t * t * (3 - 2 * t);
};
