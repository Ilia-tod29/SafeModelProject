"use client";

import { useEffect, useRef, useState } from "react";
import type { Provenance } from "@/lib/types";
import { ATTRIBUTION, type DataState } from "@/lib/data";

/** Firm requirement: anything with provenance "mock" carries this badge. */
export function SimBadge({ provenance, className = "" }: { provenance: Provenance | undefined; className?: string }) {
  if (provenance !== "mock") return null;
  return (
    <span
      className={`mono inline-flex shrink-0 items-center gap-1.5 border border-ghost/60 bg-ghost/10 px-1.5 py-[3px] align-middle text-[10px] font-medium uppercase leading-none tracking-[0.12em] text-ghost ${className}`}
      title="This content comes from mock fixtures, not from a real model run."
    >
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
        <path d="M4 .6 7.6 7.2H.4z" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>
      Simulated data
    </span>
  );
}

export function Attribution({ className = "" }: { className?: string }) {
  return <span className={`mono text-[10px] tracking-[0.04em] text-fg-mute ${className}`}>{ATTRIBUTION}</span>;
}

export function Loading({ label = "Loading results" }: { label?: string }) {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center" role="status">
      <div className="flex items-center gap-3">
        <span className="blink h-2 w-2 bg-signal" />
        <span className="label">{label}</span>
      </div>
    </div>
  );
}

export function LoadError({ error }: { error: string }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-xl flex-col justify-center px-6">
      <p className="label text-lost">No results found</p>
      <h1 className="title mt-3 text-3xl">The site could not read its data folder.</h1>
      <p className="prose-smp mt-4">
        Run <code className="mono text-fg">npm run sync-data</code> in <code className="mono text-fg">web/</code> to copy
        the pipeline results into <code className="mono text-fg">public/data</code>, then reload.
      </p>
      <p className="mono mt-4 text-xs text-fg-mute">{error}</p>
    </div>
  );
}

/** Renders children once data is there; loading and error states otherwise. */
export function Gate({
  state,
  children,
}: {
  state: DataState;
  children: (data: NonNullable<DataState["data"]>) => React.ReactNode;
}) {
  if (state.status === "loading") return <Loading />;
  if (state.status === "error") return <LoadError error={state.error} />;
  return <>{children(state.data)}</>;
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={`mono flex h-8 shrink-0 items-center gap-2 border px-2.5 text-[10px] uppercase tracking-[0.12em] transition-colors ${
        done ? "border-signal text-signal" : "border-line-strong text-fg-soft hover:border-fg hover:text-fg"
      }`}
      aria-live="polite"
    >
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
        {done ? (
          <path d="M2 6.5 5 9l5-6" stroke="currentColor" strokeWidth="1.4" />
        ) : (
          <>
            <rect x="3.5" y="3.5" width="7" height="7" stroke="currentColor" />
            <path d="M8.5 1.5h-7v7" stroke="currentColor" />
          </>
        )}
      </svg>
      {done ? "Copied" : label}
    </button>
  );
}

const GRADE_COLOR: Record<string, string> = {
  A: "var(--color-signal)",
  B: "#b9d86a",
  C: "var(--color-ghost)",
  D: "#ff8a52",
  E: "var(--color-lost)",
};
export const gradeColor = (g: string) => GRADE_COLOR[g?.toUpperCase?.()] ?? "var(--color-fg-soft)";

const GRADE_ORDER = ["A", "B", "C", "D", "E"];

/** Five-step scale with the awarded grade lit, so the letter never stands on colour alone. */
export function GradeScale({ grade }: { grade: string }) {
  return (
    <div className="flex gap-[3px]" aria-hidden>
      {GRADE_ORDER.map((g) => (
        <span
          key={g}
          className="h-[5px] w-4"
          style={{ background: g === grade ? gradeColor(g) : "var(--color-ink-600)" }}
        />
      ))}
    </div>
  );
}

/** Reveals children when scrolled into view (used by the static story and the report). */
export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} data-shown={shown} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
