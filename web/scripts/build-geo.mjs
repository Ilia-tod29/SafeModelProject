// Builds the small, licence-clean geometry files the globe uses, from Natural Earth
// (public domain) as packaged by `world-atlas`. Output is committed under public/geo,
// so this only needs re-running if the region or detail level changes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { geoEquirectangular, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";

const require = createRequire(import.meta.url);
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const load = (name) => JSON.parse(readFileSync(require.resolve(`world-atlas/${name}`), "utf8"));

// Identity-like projection: x = lon, y = -lat (degrees).
const proj = (bbox) => {
  const p = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0.02);
  if (bbox) p.clipExtent([[bbox[0], -bbox[3]], [bbox[2], -bbox[1]]]);
  return p;
};

// geoPath can draw into anything with a canvas-like API; record the calls as polylines.
function collect(geometry, bbox, digits) {
  const k = 10 ** digits;
  const out = [];
  let cur = null;
  const r = (v) => Math.round(v * k) / k;
  const ctx = {
    moveTo(x, y) { cur = [r(x), r(-y)]; out.push(cur); },
    lineTo(x, y) { cur.push(r(x), r(-y)); },
    closePath() { cur.push(cur[0], cur[1]); },
    arc() {},
  };
  geoPath(proj(bbox), ctx)(geometry);
  // A polygon wound the wrong way makes d3 emit the whole clip rectangle as a ring; drop it.
  const onEdge = (l) =>
    bbox && l.length <= 10 && l.every((v, i) => (i % 2 === 0 ? v === bbox[0] || v === bbox[2] : v === bbox[1] || v === bbox[3]));
  return out.filter((l) => l.length >= 4 && !onEdge(l));
}

const REGION = [18, 34, 46, 50]; // west, south, east, north — Black Sea and surroundings

const land110 = load("land-110m.json");
const land50 = load("land-50m.json");
const c50 = load("countries-50m.json");
const land10 = load("land-10m.json");
const c10 = load("countries-10m.json");

const inner = (t) => mesh(t, t.objects.countries, (a, b) => a !== b);

const world = {
  source: "Natural Earth (public domain) via world-atlas",
  land: collect(feature(land50, land50.objects.land), null, 2),
  coastLow: collect(mesh(land110, land110.objects.land), null, 1),
  borders: collect(inner(c50), null, 2),
};
const region = {
  source: "Natural Earth (public domain) via world-atlas",
  bbox: REGION,
  land: collect(feature(land10, land10.objects.land), REGION, 3),
  coast: collect(mesh(land10, land10.objects.land), REGION, 3),
  borders: collect(inner(c10), REGION, 3),
};

mkdirSync(join(web, "public", "geo"), { recursive: true });
for (const [name, data] of Object.entries({ world, region })) {
  const text = JSON.stringify(data);
  writeFileSync(join(web, "public", "geo", `${name}.json`), text);
  const counts = Object.fromEntries(
    Object.entries(data).filter(([, v]) => Array.isArray(v) && Array.isArray(v[0])).map(([k, v]) => [k, v.length]),
  );
  console.log(name, (text.length / 1024).toFixed(0) + " kB", counts);
}
