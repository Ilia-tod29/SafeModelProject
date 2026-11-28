"use client";

import { useEffect, useState } from "react";
import type { Manifest, Report, Run, Scene, SmpData, Swaths } from "./types";

export const DATA_ROOT = "/data";
export const ATTRIBUTION = "Contains modified Copernicus Sentinel data 2026";

/** URL of a file referenced by a path relative to ARTIFACTS_DIR. */
export const dataUrl = (rel: string) => `${DATA_ROOT}/${rel.replace(/^\/+/, "")}`;

async function getJson<T>(rel: string): Promise<T> {
  const res = await fetch(dataUrl(rel), { cache: "no-store" });
  if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function tryJson<T>(rel: string): Promise<T | null> {
  try {
    return await getJson<T>(rel);
  } catch {
    return null;
  }
}

async function exists(rel: string): Promise<boolean> {
  try {
    const res = await fetch(dataUrl(rel), { method: "HEAD", cache: "no-store" });
    const type = res.headers.get("content-type") ?? "";
    return res.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}

async function loadAll(): Promise<SmpData> {
  const manifest = await getJson<Manifest>("manifest.json");
  const [scenes, runs, report, swaths, hasReportPdf] = await Promise.all([
    Promise.all(manifest.scenes.map((id) => tryJson<Scene>(`scenes/${id}/scene.json`))),
    Promise.all(manifest.runs.map((id) => tryJson<Run>(`runs/${id}/run.json`))),
    manifest.report ? tryJson<Report>(manifest.report) : Promise.resolve(null),
    tryJson<Swaths>("swaths.geojson"),
    // `npm run sync-data` records whether a PDF was copied; probe only if that note is missing.
    tryJson<{ has_report_pdf?: boolean }>("_sync.json").then((s) =>
      typeof s?.has_report_pdf === "boolean" ? s.has_report_pdf : exists("report/report.pdf"),
    ),
  ]);
  return {
    manifest,
    scenes: scenes.filter((s): s is Scene => !!s),
    runs: runs.filter((r): r is Run => !!r),
    report,
    swaths,
    hasReportPdf,
  };
}

let cached: Promise<SmpData> | null = null;

export function loadSmpData(): Promise<SmpData> {
  if (!cached) {
    cached = loadAll().catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

export type DataState =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: SmpData; error: null }
  | { status: "error"; data: null; error: string };

export function useSmpData(): DataState {
  const [state, setState] = useState<DataState>({ status: "loading", data: null, error: null });
  useEffect(() => {
    let alive = true;
    loadSmpData().then(
      (data) => alive && setState({ status: "ready", data, error: null }),
      (e: unknown) =>
        alive && setState({ status: "error", data: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
