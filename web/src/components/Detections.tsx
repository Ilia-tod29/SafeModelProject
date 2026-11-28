"use client";

import type { Detection, DetectionStatus, Provenance } from "@/lib/types";
import { Attribution, SimBadge } from "./ui";

export type MarkStatus = DetectionStatus | "clean";

export interface Mark {
  det: Detection;
  status: MarkStatus;
}

export const STATUS_COLOR: Record<MarkStatus, string> = {
  clean: "var(--color-signal)",
  retained: "var(--color-signal)",
  vanished: "var(--color-lost)",
  new: "var(--color-ghost)",
};

/**
 * Detection glyphs. Shape carries the status as well as colour:
 * corner brackets = detected, dashed box with a cross = vanished, diamond = new false detection.
 */
export function Glyph({ status, s }: { status: MarkStatus; s: number }) {
  const h = s / 2;
  const c = s * 0.32;
  if (status === "vanished") {
    return (
      <g stroke={STATUS_COLOR.vanished} fill="none">
        <rect x={-h} y={-h} width={s} height={s} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" strokeWidth={1.25} />
        <path d={`M${-h * 0.45} ${-h * 0.45}L${h * 0.45} ${h * 0.45}M${h * 0.45} ${-h * 0.45}L${-h * 0.45} ${h * 0.45}`} vectorEffect="non-scaling-stroke" strokeWidth={1.25} />
      </g>
    );
  }
  if (status === "new") {
    return (
      <path
        d={`M0 ${-h * 1.15}L${h * 1.15} 0L0 ${h * 1.15}L${-h * 1.15} 0Z`}
        stroke={STATUS_COLOR.new}
        fill="none"
        vectorEffect="non-scaling-stroke"
        strokeWidth={1.25}
      />
    );
  }
  return (
    <path
      d={`M${-h} ${-h + c}V${-h}H${-h + c}M${h - c} ${-h}H${h}V${-h + c}M${h} ${h - c}V${h}H${h - c}M${-h + c} ${h}H${-h}V${h - c}`}
      stroke={STATUS_COLOR[status]}
      fill="none"
      vectorEffect="non-scaling-stroke"
      strokeWidth={1.5}
    />
  );
}

export function DetectionOverlay({
  marks,
  width,
  height,
  showScores = false,
  activeId,
  onHover,
  className = "",
}: {
  marks: Mark[];
  width: number;
  height: number;
  showScores?: boolean;
  activeId?: string | null;
  onHover?: (m: Mark | null) => void;
  className?: string;
}) {
  const s = Math.max(width, height) * 0.042;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`absolute inset-0 h-full w-full overflow-visible ${className}`}
      role="img"
      aria-label={`${marks.length} detection markers`}
    >
      {marks.map((m) => {
        const key = `${m.status}-${m.det.det_id}`;
        const active = activeId === key;
        return (
          <g
            key={key}
            transform={`translate(${m.det.x} ${m.det.y})`}
            onPointerEnter={onHover ? () => onHover(m) : undefined}
            onPointerLeave={onHover ? () => onHover(null) : undefined}
            style={{ cursor: onHover ? "crosshair" : undefined }}
          >
            {/* generous hit target */}
            <rect x={-s} y={-s} width={s * 2} height={s * 2} fill="transparent" />
            <g transform={active ? "scale(1.35)" : undefined} style={{ transition: "transform .2s" }}>
              <Glyph status={m.status} s={s} />
            </g>
            {showScores && m.status !== "vanished" && (
              <text
                x={s * 0.75}
                y={-s * 0.7}
                fontSize={s * 0.62}
                fill={STATUS_COLOR[m.status]}
                className="mono"
                style={{ paintOrder: "stroke", stroke: "rgb(5 7 10 / .85)", strokeWidth: s * 0.16 }}
              >
                {m.det.score.toFixed(2)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function StatusLegend({ show = ["retained", "vanished", "new"] }: { show?: MarkStatus[] }) {
  const text: Record<MarkStatus, string> = {
    clean: "Detected",
    retained: "Retained",
    vanished: "Vanished",
    new: "New (false)",
  };
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
      {show.map((s) => (
        <li key={s} className="flex items-center gap-2">
          <svg width="14" height="14" viewBox="-9 -9 18 18" aria-hidden>
            <Glyph status={s} s={12} />
          </svg>
          <span className="mono text-[11px] uppercase tracking-[0.1em] text-fg-soft">{text[s]}</span>
        </li>
      ))}
    </ul>
  );
}

/** A Sentinel image with detections drawn over it, a caption, attribution, and the mock badge. */
export function ChipFigure({
  src,
  alt,
  width = 800,
  height = 800,
  marks = [],
  showScores = false,
  caption,
  provenance,
  className = "",
  children,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  marks?: Mark[];
  showScores?: boolean;
  caption?: React.ReactNode;
  provenance?: Provenance;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <figure className={className}>
      <div className="ticks relative overflow-hidden border border-line bg-ink-900" style={{ aspectRatio: `${width} / ${height}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" loading="lazy" draggable={false} />
        {marks.length > 0 && <DetectionOverlay marks={marks} width={width} height={height} showScores={showScores} />}
        {children}
        {provenance === "mock" && <SimBadge provenance="mock" className="absolute left-2 top-2 bg-ink-950/80" />}
      </div>
      <figcaption className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-xs text-fg-soft">{caption}</span>
        <Attribution />
      </figcaption>
    </figure>
  );
}
