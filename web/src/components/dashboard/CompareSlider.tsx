"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { Chip, Run } from "@/lib/types";
import { dataUrl } from "@/lib/data";
import { fates, fmtLonLat, newDetections } from "@/lib/derive";
import { DetectionOverlay, type Mark, STATUS_COLOR } from "../Detections";
import { Attribution, SimBadge } from "../ui";

const STATUS_TEXT: Record<Mark["status"], string> = {
  clean: "detected on the clean image",
  retained: "retained",
  vanished: "vanished",
  new: "new false detection",
};

export function CompareSlider({
  run,
  chip,
  showDiff,
  showOverlay,
}: {
  run: Run;
  chip: Chip | undefined;
  showDiff: boolean;
  showOverlay: boolean;
}) {
  const W = chip?.width ?? 800;
  const H = chip?.height ?? 800;
  const [pos, setPos] = useState(50);
  const [hover, setHover] = useState<Mark | null>(null);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const clean = run.images.clean ? dataUrl(run.images.clean) : null;
  const afterRel = showDiff ? run.images.diff ?? run.images.after : run.images.after;
  const after = afterRel ? dataUrl(afterRel) : null;
  const comparable = !!clean && !!after && run.kind !== "clean";

  const before: Mark[] = useMemo(() => run.detections_clean.map((det) => ({ det, status: "clean" as const })), [run]);
  const afterMarks: Mark[] = useMemo(
    () => [
      ...fates(run).map((f) => ({ det: f.after ?? f.det, status: f.status })),
      ...newDetections(run).map((det) => ({ det, status: "new" as const })),
    ],
    [run],
  );

  const move = useCallback((clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  }, []);

  const split = comparable ? pos : 100;
  const hoverKey = hover ? `${hover.status}-${hover.det.det_id}` : null;

  return (
    <figure>
      <div
        ref={box}
        className="ticks relative touch-none select-none overflow-hidden border border-line bg-ink-900"
        style={{ aspectRatio: `${W} / ${H}`, cursor: comparable ? "ew-resize" : undefined }}
        onPointerDown={(e) => {
          if (!comparable) return;
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          setDragging(true);
          move(e.clientX);
        }}
        onPointerMove={(e) => dragging && move(e.clientX)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        {clean && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={clean} alt="Radar image before the test" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        )}
        {showOverlay && (
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
            <DetectionOverlay marks={before} width={W} height={H} showScores activeId={hoverKey} onHover={setHover} />
          </div>
        )}

        {comparable && (
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={after!}
              alt={showDiff ? "Difference between the two images" : "Radar image after the test"}
              className="absolute inset-0 h-full w-full object-cover"
              style={showDiff ? { filter: "brightness(2.4) contrast(1.25) sepia(1) hue-rotate(28deg) saturate(2.2)" } : undefined}
              draggable={false}
            />
            {showOverlay && (
              <DetectionOverlay marks={afterMarks} width={W} height={H} showScores activeId={hoverKey} onHover={setHover} />
            )}
          </div>
        )}

        <span className="label pointer-events-none absolute left-3 top-3 bg-ink-950/75 px-1.5 py-1 text-fg">
          {comparable ? "Before" : "Clean product"}
        </span>
        {comparable && (
          <span className="label pointer-events-none absolute right-3 top-3 bg-ink-950/75 px-1.5 py-1 text-fg">
            {showDiff ? "Difference" : "After"}
          </span>
        )}

        {comparable && (
          <div className="absolute inset-y-0 z-10 w-px bg-fg" style={{ left: `${pos}%` }}>
            <button
              type="button"
              role="slider"
              aria-label="Before / after position"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pos)}
              aria-orientation="horizontal"
              onKeyDown={(e) => {
                const step = e.shiftKey ? 10 : 2;
                if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - step));
                else if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + step));
                else if (e.key === "Home") setPos(0);
                else if (e.key === "End") setPos(100);
                else return;
                e.preventDefault();
              }}
              className={`absolute left-1/2 top-1/2 flex h-10 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center border border-fg bg-ink-950 transition-transform ${
                dragging ? "scale-110" : "hover:scale-110"
              }`}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                <path d="M4 2 1 6l3 4M8 2l3 4-3 4" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </button>
          </div>
        )}
        {run.provenance === "mock" && <SimBadge provenance="mock" className="absolute bottom-3 left-3 bg-ink-950/85" />}
      </div>

      <figcaption className="mt-2 flex min-h-[2.25rem] flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <span className="mono text-[11px] text-fg-soft" aria-live="polite">
          {hover ? (
            <>
              <span style={{ color: STATUS_COLOR[hover.status] }}>■</span> {hover.det.det_id} · score{" "}
              {hover.det.score.toFixed(3)} · {fmtLonLat(hover.det.lon, hover.det.lat)} · {STATUS_TEXT[hover.status]}
            </>
          ) : comparable ? (
            "Drag the divider, or focus it and use the arrow keys. Hover a marker for details."
          ) : (
            "Hover a marker for details."
          )}
        </span>
        <Attribution />
      </figcaption>
    </figure>
  );
}
