"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { OperatingLimit, SweepPoint } from "@/lib/types";

/**
 * Strength → vanish-rate curve. One series, one axis; false detections are reported in the
 * tooltip and the table rather than on a second scale.
 */
export function SweepChart({
  sweep,
  xLabel,
  unit,
  limit,
  current,
}: {
  sweep: SweepPoint[];
  xLabel: string;
  unit: string;
  limit?: OperatingLimit;
  /** Strength used for the run's images, if it lies on the sweep axis. */
  current?: number;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  const [hi, setHi] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo(() => [...sweep].sort((a, b) => a.strength - b.strength), [sweep]);
  const h = 250;
  const m = { l: 44, r: 18, t: 18, b: 40 };
  const iw = w - m.l - m.r;
  const ih = h - m.t - m.b;
  const xs = pts.map((p) => p.strength);
  const x0 = Math.min(0, ...xs);
  const x1 = Math.max(...xs, limit?.safe_up_to ?? -Infinity, 1e-9);
  const sx = (v: number) => m.l + ((v - x0) / (x1 - x0 || 1)) * iw;
  const sy = (v: number) => m.t + (1 - v) * ih;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.strength).toFixed(1)} ${sy(p.vanish_rate).toFixed(1)}`).join("");
  const area = pts.length
    ? `${line}L${sx(pts[pts.length - 1].strength).toFixed(1)} ${sy(0)}L${sx(pts[0].strength).toFixed(1)} ${sy(0)}Z`
    : "";
  const fmt = (v: number) => `${+v.toFixed(2)}${unit ? ` ${unit}` : ""}`;
  const nearest = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r || !pts.length) return null;
    const px = clientX - r.left;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(sx(p.strength) - px) < Math.abs(sx(pts[best].strength) - px)) best = i;
    });
    return best;
  };
  const hp = hi != null ? pts[hi] : null;
  const showLimit = limit && limit.safe_up_to >= x0 && limit.safe_up_to <= x1;

  if (!pts.length) return null;

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <p className="label">Vanish rate by strength</p>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          aria-pressed={table}
          className="mono text-[10px] uppercase tracking-[0.12em] text-fg-mute underline decoration-line-strong underline-offset-4 hover:text-fg"
        >
          {table ? "Show chart" : "Show table"}
        </button>
      </div>

      {table ? (
        <table className="mono mt-4 w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line text-fg-mute">
              <th className="py-2 font-normal">{xLabel}</th>
              <th className="py-2 font-normal">Vanish rate</th>
              <th className="py-2 font-normal">New false detections</th>
            </tr>
          </thead>
          <tbody>
            {pts.map((p) => (
              <tr key={p.strength} className="border-b border-line/60">
                <td className="py-2">{fmt(p.strength)}</td>
                <td className="py-2">{(p.vanish_rate * 100).toFixed(1)}%</td>
                <td className="py-2">{p.new_false}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div
          ref={wrap}
          className="relative mt-3"
          onPointerMove={(e) => setHi(nearest(e.clientX))}
          onPointerLeave={() => setHi(null)}
        >
          <svg width={w} height={h} role="img" aria-label={`Vanish rate against ${xLabel}, ${pts.length} points`}>
            <defs>
              <linearGradient id="sweep-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--color-signal)" stopOpacity="0.2" />
                <stop offset="1" stopColor="var(--color-signal)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((v) => (
              <g key={v}>
                <line x1={m.l} x2={w - m.r} y1={sy(v)} y2={sy(v)} stroke="var(--color-line)" strokeDasharray={v === 0 ? undefined : "2 4"} />
                <text x={m.l - 10} y={sy(v) + 3.5} textAnchor="end" className="mono" fontSize="10" fill="var(--color-fg-mute)">
                  {v * 100}%
                </text>
              </g>
            ))}
            {pts.map((p) => (
              <text key={p.strength} x={sx(p.strength)} y={h - m.b + 16} textAnchor="middle" className="mono" fontSize="10" fill="var(--color-fg-mute)">
                {+p.strength.toFixed(2)}
              </text>
            ))}
            <text x={m.l + iw / 2} y={h - 4} textAnchor="middle" className="mono" fontSize="10" fill="var(--color-fg-mute)" letterSpacing="0.08em">
              {xLabel.toUpperCase()}
            </text>

            {showLimit && (
              <g>
                <rect x={m.l} y={m.t} width={sx(limit.safe_up_to) - m.l} height={ih} fill="var(--color-signal)" opacity="0.05" />
                <line x1={sx(limit.safe_up_to)} x2={sx(limit.safe_up_to)} y1={m.t} y2={m.t + ih} stroke="var(--color-fg-soft)" strokeDasharray="4 3" />
                <text
                  x={sx(limit.safe_up_to) + 6}
                  y={m.t + 10}
                  className="mono"
                  fontSize="10"
                  fill="var(--color-fg-soft)"
                >
                  operating limit {+limit.safe_up_to.toFixed(2)} {limit.unit}
                </text>
              </g>
            )}

            <path d={area} fill="url(#sweep-fill)" />
            <path d={line} fill="none" stroke="var(--color-signal)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {hp && <line x1={sx(hp.strength)} x2={sx(hp.strength)} y1={m.t} y2={m.t + ih} stroke="var(--color-fg-mute)" />}
            {pts.map((p, i) => {
              const isCurrent = current != null && Math.abs(p.strength - current) < 1e-6;
              return (
                <circle
                  key={p.strength}
                  cx={sx(p.strength)}
                  cy={sy(p.vanish_rate)}
                  r={hi === i ? 6 : isCurrent ? 5 : 4}
                  fill={isCurrent || hi === i ? "var(--color-signal)" : "var(--color-ink-900)"}
                  stroke={isCurrent || hi === i ? "var(--color-ink-900)" : "var(--color-signal)"}
                  strokeWidth="2"
                  style={{ transition: "r .15s" }}
                />
              );
            })}
            {/* direct label on the last point only */}
            {pts.length > 0 && hi == null && (
              <text
                x={sx(pts[pts.length - 1].strength) - 8}
                y={sy(pts[pts.length - 1].vanish_rate) - 10}
                textAnchor="end"
                className="mono"
                fontSize="11"
                fill="var(--color-fg)"
              >
                {(pts[pts.length - 1].vanish_rate * 100).toFixed(0)}%
              </text>
            )}
          </svg>
          {hp && (
            <div
              className="panel-glass mono pointer-events-none absolute z-10 min-w-36 px-3 py-2 text-[11px]"
              style={{
                left: Math.min(Math.max(sx(hp.strength) + 12, 0), w - 170),
                top: Math.max(sy(hp.vanish_rate) - 62, 0),
              }}
            >
              <div className="text-fg-mute">{fmt(hp.strength)}</div>
              <div className="mt-1 text-sm text-fg">{(hp.vanish_rate * 100).toFixed(1)}% vanished</div>
              <div className="text-fg-soft">{hp.new_false} new false</div>
            </div>
          )}
        </div>
      )}
      {limit && (
        <p className="mt-2 text-xs text-fg-soft">
          Operating limit {+limit.safe_up_to.toFixed(2)} {limit.unit}. {limit.note}
        </p>
      )}
    </div>
  );
}
