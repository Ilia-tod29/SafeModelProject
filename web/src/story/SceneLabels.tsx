"use client";

import { useEffect, useMemo, useRef } from "react";
import { ATTRIBUTION } from "@/lib/data";
import { fmtDate } from "@/lib/derive";
import type { LonLat } from "@/lib/types";
import { type Anchor, anchors } from "./anchors";
import { ll, smoothstep } from "./geo";
import {
  type MarkState,
  type StoryModel,
  chipLonLat,
  downlink,
  downlinkPoints,
  markState,
  story,
  view,
  win,
} from "./model";

const MAX_SCORE_LABELS = 36;
const SHADOW = "[text-shadow:0_0_8px_#05070a,0_0_2px_#05070a]";

/** A DOM node pinned to a lon/lat (and radius) on the globe. */
function Pin({
  at,
  r = 1.001,
  alpha,
  children,
}: {
  at: LonLat;
  r?: number;
  alpha: (el: HTMLElement) => number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(alpha);
  useEffect(() => {
    fn.current = alpha;
  });
  useEffect(() => {
    if (!ref.current) return;
    const a: Anchor = { pos: ll(at[0], at[1], r), el: ref.current, alpha: (el) => fn.current(el), shown: false };
    anchors.add(a);
    return () => void anchors.delete(a);
  }, [at, r]);
  return (
    <div ref={ref} className="absolute left-0 top-0 will-change-transform" style={{ visibility: "hidden" }}>
      {children}
    </div>
  );
}

/** Every label that sits on the 3D scene: area pins, chip caption, scores, downlink notes. */
export function SceneLabels({ model }: { model: StoryModel }) {
  const { chip, run, scene } = model;
  const st = useMemo<MarkState>(() => ({ appear: 0, vanish: 0 }), []);
  const scored = useMemo(
    () =>
      model.marks
        .filter((m) => !m.isNew)
        .sort((a, b) => b.det.score - a.det.score)
        .slice(0, MAX_SCORE_LABELS)
        .map((m) => ({ m, at: chip ? chipLonLat(chip, m.u + 0.036, m.v - 0.036) : ([0, 0] as LonLat) })),
    [model, chip],
  );
  const corner = useMemo(
    () => (chip ? { head: chipLonLat(chip, -0.012, -0.028), cap: chipLonLat(chip, -0.012, 1.03) } : null),
    [chip],
  );
  const link = useMemo(() => downlinkPoints(model), [model]);
  const tamper = model.report?.defense?.checksum?.tamper_detected === true;
  const tone = tamper ? "var(--color-lost)" : "var(--color-signal)";

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {model.pins.map((p, i) => (
        <Pin key={p.scene.scene_id} at={p.at} alpha={() => win(story.t, 1.25 + i * 0.06, 1.42 + i * 0.06, 2.1, 2.26)}>
          <span className="absolute -left-[5px] -top-[5px] h-[10px] w-[10px] border border-signal bg-signal/30" />
          <span className="absolute -left-[13px] -top-[13px] h-[26px] w-[26px] animate-ping border border-signal/60 [animation-duration:2.4s]" />
          <div className="absolute left-5 top-[-9px] whitespace-nowrap border-l border-signal pl-2.5">
            <p className={`text-[15px] font-semibold leading-tight text-fg [font-stretch:112%] ${SHADOW}`}>{p.scene.aoi_label}</p>
            <p className={`mono mt-1 text-[10px] uppercase tracking-[0.1em] text-fg-soft ${SHADOW}`}>
              {p.scene.platform} · {fmtDate(p.scene.acquired_at)}
            </p>
          </div>
        </Pin>
      ))}

      {chip && run && corner && (
        <>
          <Pin at={corner.head} alpha={() => smoothstep(0.7, 1, view.chip)}>
            <p className={`mono -translate-y-full whitespace-nowrap pb-1.5 text-[10px] uppercase tracking-[0.12em] text-fg ${SHADOW}`}>
              {scene?.aoi_label ?? chip.chip_id} · {chip.chip_id} · {fmtDate(scene?.acquired_at)}
            </p>
          </Pin>
          <Pin at={corner.cap} alpha={() => smoothstep(0.7, 1, view.chip)}>
            <div className="flex items-center gap-3 whitespace-nowrap">
              {run.provenance === "mock" && (
                <span className="mono border border-ghost/60 bg-ink-950/80 px-1.5 py-[3px] text-[10px] font-medium uppercase leading-none tracking-[0.12em] text-ghost">
                  Simulated data
                </span>
              )}
              <span className={`mono text-[10px] tracking-[0.04em] text-fg-soft ${SHADOW}`}>{ATTRIBUTION}</span>
            </div>
          </Pin>
          {scored.map(({ m, at }) => (
            <Pin
              key={m.det.det_id}
              at={at}
              alpha={(el) => {
                markState(m, st);
                const gone = st.vanish > 0.001;
                el.style.color = gone ? "var(--color-lost)" : "var(--color-signal)";
                el.style.textDecoration = gone ? "line-through" : "none";
                return view.chip * st.appear * (gone ? 1 - smoothstep(0.3, 0.9, st.vanish) : 1);
              }}
            >
              <span className={`mono block -translate-y-full whitespace-nowrap text-[11px] leading-none ${SHADOW}`}>
                {m.det.score.toFixed(2)}
              </span>
            </Pin>
          ))}
        </>
      )}

      <Pin at={link.sat} r={1.11} alpha={downlink.vis}>
        <span className="absolute -left-[4px] -top-[4px] h-[8px] w-[8px] rotate-45 bg-fg" />
        <p className={`mono absolute left-4 top-[-6px] whitespace-nowrap text-[10px] uppercase tracking-[0.12em] text-fg ${SHADOW}`}>
          {model.checksumScene?.platform ?? "Sentinel-1"} · product in transit
        </p>
      </Pin>
      {tamper && (
        <Pin at={link.mid} r={1.055} alpha={() => downlink.vis() * smoothstep(0.5, 0.56, downlink.head())}>
          <p className={`mono ml-4 whitespace-nowrap border-l border-lost pl-2 text-[10px] uppercase tracking-[0.12em] text-lost ${SHADOW}`}>
            Bytes altered in transit
          </p>
        </Pin>
      )}
      <Pin at={link.g} r={1.002} alpha={() => downlink.vis() * smoothstep(0.96, 1, downlink.head())}>
        <span className="absolute -left-[16px] -top-[16px] h-[32px] w-[32px] animate-ping border [animation-duration:1.6s]" style={{ borderColor: tone }} />
        <span className="absolute -left-[6px] -top-[6px] h-[12px] w-[12px] border" style={{ borderColor: tone }} />
        <p
          className={`mono absolute left-6 top-[-6px] whitespace-nowrap text-[10px] uppercase tracking-[0.12em] ${SHADOW}`}
          style={{ color: tone }}
        >
          {tamper
            ? "Checksum mismatch · rejected"
            : model.report?.defense?.checksum?.verified === true
              ? "Checksum matches · accepted"
              : "Checksum check · not run in this prototype"}
        </p>
      </Pin>
    </div>
  );
}
