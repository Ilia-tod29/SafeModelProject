import type { Framework, ReportScore } from "@/lib/types";
import { testLabel } from "@/lib/derive";
import { GradeScale, gradeColor } from "../ui";

/** Compact grade tiles (landing page, report summary). */
export function GradeTiles({ scores, className = "" }: { scores: ReportScore[]; className?: string }) {
  return (
    <ul className={`grid grid-cols-2 gap-px sm:grid-cols-3 ${className}`}>
      {scores.map((s, i) => (
        <li key={s.test} className="beat-step flex flex-col justify-between gap-5 bg-ink-900/90 p-4 shadow-[0_0_0_1px_var(--color-line)]" style={{ ["--at" as string]: 0.16 + i * 0.035 }}>
          <div className="flex items-start justify-between gap-2">
            <span className="display text-5xl leading-none" style={{ color: gradeColor(s.grade) }}>
              {s.grade}
            </span>
            <GradeScale grade={s.grade} />
          </div>
          <div>
            <p className="mono text-[10px] uppercase tracking-[0.1em] text-fg">{testLabel(s.test)}</p>
            <p className="mt-1 text-xs leading-snug text-fg-soft">{s.summary}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FrameworkChips({ frameworks, className = "" }: { frameworks: Framework[]; className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {frameworks.map((f) => (
        <li key={f.framework} className="mono border border-line-strong px-2.5 py-1.5 text-[10px] uppercase tracking-[0.12em] text-fg-soft">
          {f.framework}
        </li>
      ))}
    </ul>
  );
}
