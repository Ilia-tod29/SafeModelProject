"use client";

import { useEffect, useMemo, useState } from "react";
import { fmtDate, rings } from "@/lib/derive";
import type { LonLat } from "@/lib/types";
import { DEG, type GeoFile, cleanRing, loadGeo } from "./geo";
import type { StoryModel } from "./model";

function useGeoFile(name: "world" | "region") {
  const [geo, setGeo] = useState<GeoFile | null>(null);
  useEffect(() => {
    let alive = true;
    loadGeo(name).then((g) => alive && setGeo(g), () => undefined);
    return () => {
      alive = false;
    };
  }, [name]);
  return geo;
}

/** Still, non-WebGL globe: orthographic view with the Sentinel-1 footprints. */
export function GlobeStill({ model, className = "" }: { model: StoryModel; className?: string }) {
  const world = useGeoFile("world");
  const [lon0, lat0] = [model.region.at[0] - 12, model.region.at[1] - 8];
  const R = 240;

  const project = useMemo(() => {
    const cl = Math.cos(lat0 * DEG);
    const sl = Math.sin(lat0 * DEG);
    return (lon: number, lat: number): [number, number, number] => {
      const dl = (lon - lon0) * DEG;
      const c = Math.cos(lat * DEG);
      const s = Math.sin(lat * DEG);
      return [R * c * Math.sin(dl), -R * (cl * s - sl * c * Math.cos(dl)), sl * s + cl * c * Math.cos(dl)];
    };
  }, [lon0, lat0]);

  const coast = useMemo(() => {
    if (!world) return "";
    let d = "";
    for (const l of world.coastLow ?? []) {
      let pen = false;
      for (let i = 0; i < l.length; i += 2) {
        const [x, y, z] = project(l[i], l[i + 1]);
        if (z <= 0) {
          pen = false;
          continue;
        }
        d += `${pen ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
        pen = true;
      }
    }
    return d;
  }, [world, project]);

  const graticule = useMemo(() => {
    let d = "";
    const line = (pts: LonLat[]) => {
      let pen = false;
      for (const [lon, lat] of pts) {
        const [x, y, z] = project(lon, lat);
        if (z <= 0) {
          pen = false;
          continue;
        }
        d += `${pen ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
        pen = true;
      }
    };
    for (let lon = -180; lon < 180; lon += 20) line(Array.from({ length: 61 }, (_, i) => [lon, -90 + i * 3] as LonLat));
    for (let lat = -60; lat <= 60; lat += 20) line(Array.from({ length: 121 }, (_, i) => [-180 + i * 3, lat] as LonLat));
    return d;
  }, [project]);

  const swaths = useMemo(() => {
    const out: string[] = [];
    for (const f of model.data.swaths?.features ?? []) {
      for (const ring of rings(f.geometry)) {
        const pts = cleanRing(ring).map(([lon, lat]) => project(lon, lat));
        if (pts.some((p) => p[2] <= 0.05)) continue;
        out.push(pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("") + "Z");
      }
    }
    return out;
  }, [model, project]);

  return (
    <svg viewBox="-260 -260 520 520" className={className} role="img" aria-label="Globe with recent Sentinel-1 acquisition footprints">
      <defs>
        <radialGradient id="gs-body" cx="42%" cy="38%" r="75%">
          <stop offset="0" stopColor="#10181c" />
          <stop offset="1" stopColor="#05070a" />
        </radialGradient>
        <radialGradient id="gs-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0.9" stopColor="#8fe3cf" stopOpacity="0.22" />
          <stop offset="1" stopColor="#8fe3cf" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="260" fill="url(#gs-glow)" />
      <circle r={R} fill="url(#gs-body)" stroke="rgb(169 207 198 / .35)" />
      <path d={graticule} fill="none" stroke="rgb(191 230 220 / .08)" strokeWidth="0.6" />
      <path d={coast} fill="none" stroke="rgb(169 207 198 / .55)" strokeWidth="0.7" />
      {swaths.map((d, i) => (
        <path key={i} d={d} fill="rgb(200 245 66 / .14)" stroke="#c8f542" strokeWidth="0.7" strokeOpacity="0.8" />
      ))}
    </svg>
  );
}

/** Still map of the region with the areas of interest pinned. */
export function RegionStill({ model, className = "" }: { model: StoryModel; className?: string }) {
  const region = useGeoFile("region");
  const pts = model.pins.map((p) => p.at);
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  const pad = Math.max(1.6, model.region.span * 0.45);
  const west = Math.min(...lons, model.region.at[0]) - pad * 1.5;
  const east = Math.max(...lons, model.region.at[0]) + pad * 3.4;
  const south = Math.min(...lats, model.region.at[1]) - pad;
  const north = Math.max(...lats, model.region.at[1]) + pad;
  const k = Math.cos(((south + north) / 2) * DEG);
  const S = 100; // units per degree of latitude
  const X = (lon: number) => (lon - west) * k * S;
  const Y = (lat: number) => (north - lat) * S;
  const W = X(east);
  const H = Y(south);

  const path = (lines: number[][] | undefined, close: boolean) => {
    let d = "";
    for (const l of lines ?? []) {
      for (let i = 0; i < l.length; i += 2) d += `${i ? "L" : "M"}${X(l[i]).toFixed(1)} ${Y(l[i + 1]).toFixed(1)}`;
      if (close) d += "Z";
    }
    return d;
  };
  const land = useMemo(() => path(region?.land, true), [region, west, north, k]); // eslint-disable-line react-hooks/exhaustive-deps
  const coast = useMemo(() => path(region?.coast, false), [region, west, north, k]); // eslint-disable-line react-hooks/exhaustive-deps
  const u = W / 100;

  return (
    <svg viewBox={`0 0 ${W.toFixed(0)} ${H.toFixed(0)}`} className={className} role="img" aria-label="Map of the areas of interest">
      <rect width={W} height={H} fill="#06090c" />
      <path d={land} fill="#131b1f" fillRule="evenodd" />
      <path d={coast} fill="none" stroke="rgb(169 207 198 / .6)" strokeWidth={u * 0.14} />
      {model.pins.map((p) =>
        rings(p.scene.footprint).map((ring, i) => (
          <path
            key={p.scene.scene_id + i}
            d={cleanRing(ring).map(([lon, lat], j) => `${j ? "L" : "M"}${X(lon).toFixed(1)} ${Y(lat).toFixed(1)}`).join("") + "Z"}
            fill="rgb(200 245 66 / .05)"
            stroke="#c8f542"
            strokeOpacity="0.55"
            strokeWidth={u * 0.14}
          />
        )),
      )}
      {model.pins.map((p) => (
        <g key={p.scene.scene_id} transform={`translate(${X(p.at[0])} ${Y(p.at[1])})`}>
          <rect x={-u * 0.7} y={-u * 0.7} width={u * 1.4} height={u * 1.4} fill="rgb(200 245 66 / .3)" stroke="#c8f542" strokeWidth={u * 0.16} />
          <text x={u * 1.8} y={u * 0.2} fontSize={u * 2.5} fill="#e9eeeb" className="title" style={{ paintOrder: "stroke", stroke: "#05070a", strokeWidth: u * 0.7 }}>
            {p.scene.aoi_label}
          </text>
          <text x={u * 1.8} y={u * 2.6} fontSize={u * 1.55} fill="#b4beb9" className="mono" style={{ paintOrder: "stroke", stroke: "#05070a", strokeWidth: u * 0.6 }}>
            {p.scene.platform} · {fmtDate(p.scene.acquired_at)}
          </text>
        </g>
      ))}
    </svg>
  );
}
