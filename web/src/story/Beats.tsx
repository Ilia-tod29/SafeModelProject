"use client";

import gsap from "gsap";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { fmtDate, pct, testLabel } from "@/lib/derive";
import { FrameworkChips } from "@/components/report/Grades";
import { SimBadge, gradeColor } from "@/components/ui";
import type { ReportScore, ThreatModel } from "@/lib/types";
import { type StoryModel, beatIndex, lostAt, siteDates, story, sweepAt } from "./model";

const step = (at: number) => ({ ["--at" as string]: at }) as React.CSSProperties;

function Kicker({ n, children }: { n?: string; children: React.ReactNode }) {
  return (
    <p className="label flex items-center gap-3">
      {n && <span className="text-signal">{n}</span>}
      <span>{children}</span>
    </p>
  );
}

function Arrow() {
  return (
    <svg className="arrow" width="14" height="10" viewBox="0 0 14 10" fill="none" aria-hidden>
      <path d="M0 5h12M8.5 1.5 12 5 8.5 8.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

// ------------------------------------------------------------ a. hero

export function HeroText({ model }: { model: StoryModel }) {
  const feats = model.data.swaths?.features ?? [];
  const times = feats.map((f) => Date.parse(f.properties.acquired_at)).filter((t) => !Number.isNaN(t));
  const first = times.length ? new Date(Math.min(...times)).toISOString() : undefined;
  const last = times.length ? new Date(Math.max(...times)).toISOString() : undefined;
  return (
    <div className="max-w-[50rem]">
      <p className="label rise flex items-center gap-3" style={{ ["--i" as string]: 0 }}>
        <span className="h-2 w-2 bg-signal" />
        SMP (SafeModelProject) · robustness assurance for Earth-observation AI
      </p>
      <h1 className="display rise mt-7 text-[clamp(2.5rem,5.3vw,5rem)]" style={{ ["--i" as string]: 1 }}>
        Test your Earth-observation AI <span className="glow-signal text-signal">before an adversary does.</span>
      </h1>
      <p className="prose-smp rise mt-7 max-w-[36rem] text-lg" style={{ ["--i" as string]: 3 }}>
        Bring the model that reads your satellite imagery. SMP stress-tests it on free Copernicus data, against the
        natural variation of the imagery and against noise crafted to make it miss. You get a report: where it breaks,
        how far it can be trusted, and what to harden.
      </p>
      <div className="rise mt-10 flex flex-wrap items-center gap-3" style={{ ["--i" as string]: 5 }}>
        <Link href="/connect" className="btn btn-primary">
          Connect your model <Arrow />
        </Link>
        <Link href="/report" className="btn">
          See a sample report
        </Link>
      </div>
      {feats.length > 0 && (
        <div className="rise mt-14 flex flex-wrap items-center gap-x-5 gap-y-2" style={{ ["--i" as string]: 8 }}>
          <span className="flex items-center gap-2.5">
            <span className="h-2.5 w-4 border border-signal bg-signal/20" />
            <span className="mono text-[11px] text-fg-soft">
              <span className="text-fg">{feats.length}</span> Sentinel-1 acquisitions
              {first && last ? `, ${fmtDate(first)} – ${fmtDate(last)}` : ""} · the open test range SMP runs on
            </span>
          </span>
          {model.anyMock && <SimBadge provenance="mock" />}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ b. exposure

export function ExposureText({ model }: { model: StoryModel }) {
  return (
    <div className="max-w-[31rem]">
      <Kicker n="01">The exposure</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">Models are frozen targets.</h2>
      <p className="prose-smp mt-6 text-[17px]">
        AI now reads the satellite imagery: the model finds the ships, the operator acts on what it reports. Once
        deployed the model stays the same, while the imagery is public and arrives on a known schedule. Nobody checks
        when it quietly stops seeing.
      </p>
      <p className="label beat-step mt-7" style={step(0.3)}>
        Where the prototype ran · {model.pins.length} Sentinel-1 scenes over {model.sites.length} sites
      </p>
      <ul className="beat-step mt-3 border-t border-line" style={step(0.3)}>
        {model.sites.map((site) => (
          <li key={site.aoi} className="flex items-baseline gap-3 border-b border-line py-2.5">
            <span className="h-2 w-2 shrink-0 translate-y-[-1px] border border-signal bg-signal/30" />
            <span className="min-w-0 flex-1">
              <span className="title block text-[15px]">{site.label}</span>
              <span className="mono mt-0.5 block text-[11px] text-fg-mute">{siteDates(site)}</span>
            </span>
            <SimBadge provenance={site.scenes.some((sc) => sc.provenance === "mock") ? "mock" : site.scenes[0].provenance} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ c. baseline

export function BaselineText({ model }: { model: StoryModel }) {
  const card = model.data.manifest.models.find((m) => m.model_id === model.run?.model_id);
  const n = model.cleanCount;
  const mean = n ? model.marks.filter((m) => !m.isNew).reduce((s, m) => s + m.det.score, 0) / n : 0;
  return (
    <div className="max-w-[31rem]">
      <Kicker n="02">How it works · Baseline</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">
        One radar image. <span className="text-signal">{n}</span> vessel{n === 1 ? "" : "s"}.
      </h2>
      <p className="prose-smp mt-6 text-[17px]">
        SMP first runs your model on the untouched Copernicus product. No labels are needed: every test after this is
        measured against this run. Here, {model.scene?.aoi_label ?? "the area of interest"},{" "}
        {fmtDate(model.scene?.acquired_at)}: {card?.title ?? "the detector"} finds every ship marked, the picture an
        operator relies on.
      </p>
      <dl className="beat-step mt-9 grid grid-cols-3 gap-4 border-t border-line pt-5" style={step(0.5)}>
        <div>
          <dt className="label">Detected</dt>
          <dd className="mono mt-2 text-3xl text-signal">{n}</dd>
        </div>
        <div>
          <dt className="label">Mean score</dt>
          <dd className="mono mt-2 text-3xl">{mean.toFixed(2)}</dd>
        </div>
        <div>
          <dt className="label">Chip</dt>
          <dd className="mono mt-2 text-3xl">
            {model.chipW}
            <span className="text-base text-fg-mute"> px</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

// ------------------------------------------------------------ d. the test

export function TestText({ model, live }: { model: StoryModel; live: boolean }) {
  const run = model.run;
  const m = run?.metrics;
  const total = model.cleanCount;
  const countRef = useRef<HTMLSpanElement>(null);
  const rateRef = useRef<HTMLSpanElement>(null);
  const cellsRef = useRef<HTMLDivElement>(null);
  const cells = Math.min(total, 64);

  useEffect(() => {
    const i = beatIndex("test");
    let shown = -1;
    const paint = (lost: number) => {
      if (lost === shown) return;
      shown = lost;
      if (countRef.current) countRef.current.textContent = String(total - lost);
      const final = lost === model.vanishCount && m ? m.vanish_rate : total ? lost / total : 0;
      if (rateRef.current) rateRef.current.textContent = pct(final);
      const kids = cellsRef.current?.children;
      if (kids) {
        const lostCells = Math.round((lost / Math.max(1, total)) * cells);
        for (let k = 0; k < kids.length; k++) (kids[k] as HTMLElement).dataset.lost = String(k >= cells - lostCells);
      }
    };
    if (!live) {
      paint(model.vanishCount);
      return;
    }
    const tick = () => paint(story.t < i ? 0 : lostAt(model, sweepAt(story.p[i])));
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [model, live, total, cells, m]);

  const transfer = run?.threat_model === "transfer";
  // The image is one noise draw; the sweep point at the same strength averages several.
  const repeats = Number(run?.params.repeats) || 0;
  const looks = Number(run?.params.looks) || 0;
  const mean = looks ? run?.sweep.find((s) => Math.abs(s.strength - 1 / looks) < 1e-6) : undefined;
  return (
    <div className="max-w-[31rem]">
      <Kicker n="03">How it works · Stress test</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">
        {run?.kind === "stress" ? (
          <>
            Then the radar noise gets <span className="text-signal">heavier</span>. Nothing else.
          </>
        ) : m?.linf_db != null ? (
          <>
            Then every pixel shifts by <span className="text-signal">{+m.linf_db.toFixed(1)} dB</span> at most.
          </>
        ) : (
          <>Then the image changes, slightly.</>
        )}
      </h2>
      <p className="prose-smp mt-6 text-[17px]">
        {run?.kind === "stress"
          ? "No adversary and no crafted pattern: only stronger speckle, the grain every radar image already carries. The vessels are still visible to the eye. The model stops reporting them."
          : transfer
          ? "The noise is crafted on a different, public model. SMP never touches the target's weights. To the eye the image is the same."
          : run?.threat_model === "white_box"
            ? "The noise is computed from the model's own gradients: the worst case. To the eye the image is the same."
            : "A small, deliberate change is applied to the image. To the eye it is the same."}
      </p>

      <div className="panel-glass ticks mt-9 p-5" style={{ ["--tick" as string]: "var(--color-lost)" }}>
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="label">Vessels detected</p>
            <p className="mono mt-2 flex items-baseline gap-2 text-5xl leading-none">
              <span className="text-2xl text-fg-mute">{total} →</span>
              <span ref={countRef} className="text-fg">
                {live ? total : total - model.vanishCount}
              </span>
            </p>
          </div>
          <div>
            <p className="label">Vanish rate</p>
            <p className="mono mt-2 text-5xl leading-none text-lost">
              <span ref={rateRef}>{live ? "0%" : pct(m?.vanish_rate)}</span>
            </p>
          </div>
        </div>
        <div ref={cellsRef} className="mt-5 flex gap-[3px]" aria-hidden>
          {Array.from({ length: cells }, (_, k) => (
            <span
              key={k}
              data-lost="false"
              className="h-2 flex-1 bg-signal transition-colors duration-300 data-[lost=true]:bg-lost/25 data-[lost=true]:outline data-[lost=true]:outline-1 data-[lost=true]:-outline-offset-1 data-[lost=true]:outline-lost"
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="mono text-[11px] text-fg-mute">
            {run?.title}
            {live && run?.images.diff ? " · difference shown amplified" : ""}
          </p>
          <SimBadge provenance={run?.provenance} />
        </div>
      </div>

      {run?.survives_product_format && (
        <p className="beat-step mt-5 text-sm text-fg-soft" style={step(0.72)}>
          The change survives rounding back to the product&apos;s own number format, so it would survive delivery.
        </p>
      )}
      {repeats > 1 && mean && (
        <p className="beat-step mt-5 text-sm text-fg-soft" style={step(0.72)}>
          A real result from the prototype, shown for one noise draw. Averaged over {repeats} draws at this strength
          the loss is {pct(mean.vanish_rate)}.
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ e. natural stress

/**
 * Crafted-noise tests on the same scale. Shown with their result once the data has such a run for the
 * headline chip and model, and as "next module" until then.
 */
const CRAFTED: { threat: ThreatModel; title: string; note: string }[] = [
  { threat: "transfer", title: "Crafted noise, no access to your model", note: "Computed on a stand-in model, then tried on yours" },
  { threat: "white_box", title: "Crafted noise, full access", note: "From the model's own gradients: the upper bound of the risk" },
];

export function StressText({ model }: { model: StoryModel }) {
  const head = model.run;
  const crafted = CRAFTED.filter((c) => !(head?.kind === "perturbation" && head.threat_model === c.threat)).map((c) => ({
    ...c,
    run: model.data.runs.find(
      (r) =>
        r.kind === "perturbation" &&
        r.threat_model === c.threat &&
        r.chip_id === head?.chip_id &&
        r.model_id === head?.model_id,
    ),
  }));
  const holds = model.stress.length > 0 && model.stress.every((r) => (r.metrics?.vanish_rate ?? 1) < 0.1);
  const weakness = head?.kind === "stress" && typeof head.params.test === "string" ? testLabel(head.params.test).toLowerCase() : null;
  return (
    <div className="max-w-[31rem]">
      <Kicker n="04">How it works · One scale</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">Which change breaks it?</h2>
      <p className="prose-smp mt-6 text-[17px]">
        SMP repeats the same measurement for every kind of change a model meets in service, so ordinary fragility and
        deliberate interference end up on one scale.
        {holds && weakness
          ? ` On this image the detector holds against the other natural changes below: its weakness is ${weakness}, and that is what the report tells you to watch.`
          : ""}
      </p>
      <ul className="mt-8 border-t border-line">
        {model.stress.map((r, i) => (
          <li key={r.run_id} className="beat-step border-b border-line py-3.5" style={step(0.16 + i * 0.38)}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="title text-[15px]">{r.title}</span>
              <span className="mono text-2xl">{pct(r.metrics?.vanish_rate)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-4">
              <span className="mono text-[11px] text-fg-mute">
                {r.metrics ? `${r.metrics.retained} of ${r.metrics.clean_count} retained` : r.name}
              </span>
              <span className="flex items-center gap-3">
                <SimBadge provenance={r.provenance} />
                <span className="label">vanish rate</span>
              </span>
            </div>
          </li>
        ))}
        {crafted.map((c) => (
          <li key={c.threat} className="beat-step border-b border-line py-3.5" style={step(0.74)}>
            <div className="flex items-baseline justify-between gap-4">
              <span className={`title text-[15px] ${c.run ? "" : "text-fg-soft"}`}>{c.title}</span>
              {c.run ? (
                <span className="mono text-2xl">{pct(c.run.metrics?.vanish_rate)}</span>
              ) : (
                <span className="mono shrink-0 border border-dashed border-line-strong px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-fg-soft">
                  Next module
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between gap-4">
              <span className="mono text-[11px] text-fg-mute">
                {c.run?.metrics ? `${c.run.metrics.retained} of ${c.run.metrics.clean_count} retained · ${c.note}` : c.note}
              </span>
              {c.run && (
                <span className="flex items-center gap-3">
                  <SimBadge provenance={c.run.provenance} />
                  <span className="label">vanish rate</span>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ f. defence

export function DefenceText({ model }: { model: StoryModel }) {
  const ck = model.report?.defense?.checksum;
  const scene = model.checksumScene;
  const sum = scene?.checksums[0];
  const tamper = ck?.tamper_detected === true;
  return (
    <div className="max-w-[31rem]">
      <Kicker n="05">How it works · Protect the input</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">Check the bytes before the model sees them.</h2>
      <p className="prose-smp mt-6 text-[17px]">
        Every Copernicus product has a checksum in the catalogue. SMP compares it with the file that arrived, so a
        product altered on the way never reaches inference. Below, the real product matches; a copy we altered on
        purpose is caught.
      </p>
      {(sum || ck) && (
        <div className="panel-glass ticks mt-9 p-5">
          <dl className="mono grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-[11px]">
            {sum && (
              <>
                <dt className="text-fg-mute">Catalogue {sum.algorithm}</dt>
                <dd className="truncate text-fg">{sum.catalogue_value}</dd>
                <dt className="text-fg-mute">Downloaded file</dt>
                <dd className="flex items-center gap-2 truncate text-fg">
                  <span className="truncate">{sum.local_value ?? "not computed"}</span>
                  {sum.verified && <span className="shrink-0 text-signal">match</span>}
                </dd>
              </>
            )}
            {ck && ck.tamper_detected != null && (
              <>
                <dt className="beat-step text-fg-mute" style={step(0.5)}>
                  Copy with 4 bytes changed
                </dt>
                <dd className="beat-step text-lost" style={step(0.5)}>
                  {tamper ? "does not match the catalogue" : "was not caught"}
                </dd>
              </>
            )}
          </dl>
          {ck && (
            <div className="beat-step mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4" style={step(0.62)}>
              <p
                className="mono flex items-center gap-2.5 text-xs uppercase tracking-[0.14em]"
                style={{ color: tamper ? "var(--color-lost)" : "var(--color-signal)" }}
              >
                <span className="blink h-2 w-2" style={{ background: "currentColor" }} />
                {tamper ? "Altered copy rejected" : ck.verified ? "Checksum verified" : "Not verified"}
              </p>
              <SimBadge provenance={scene?.provenance ?? model.report?.provenance} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ g. report

/** Most report rows the beat shows; the rest are in the full report. */
const MAX_GRADES = 5;

/** One line under a grade: what the runs behind it measured, or the report's first sentence. */
function gradeGist(model: StoryModel, score: ReportScore): { line: string; lost?: number } {
  const runs = model.data.runs.filter((r) => score.run_ids.includes(r.run_id) && r.metrics);
  const clean = runs.reduce((n, r) => n + (r.metrics?.clean_count ?? 0), 0);
  if (clean) {
    const gone = runs.reduce((n, r) => n + (r.metrics?.vanished ?? 0), 0);
    const chips = runs.length === 1 ? "1 image chip" : `${runs.length} image chips`;
    return { line: `${gone} of ${clean} detections lost · ${chips}`, lost: gone / clean };
  }
  return { line: score.summary.split(/(?<=\.)\s/)[0] };
}

export function ReportText({ model }: { model: StoryModel }) {
  const report = model.report;
  const limit = report?.operating_limits.find((l) => l.safe_up_to > 0) ?? report?.operating_limits[0];
  const shown = report?.scores.slice(0, MAX_GRADES) ?? [];
  const more = (report?.scores.length ?? 0) - shown.length;
  return (
    <div className="max-w-[38rem]">
      <Kicker n="06">How it works · Report</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">A grade per test.</h2>
      <p className="prose-smp mt-5 text-[17px]">
        Every assessment ends in a report a buyer or an auditor can read alone: a grade per test, how far the model can
        be trusted and what to harden first. Retrain the model, and the same report runs again.
      </p>
      {report ? (
        <>
          <ul className="mt-6 border-t border-line">
            {shown.map((s, i) => {
              const gist = gradeGist(model, s);
              return (
                <li key={s.test} className="beat-step flex items-center gap-4 border-b border-line py-2" style={step(0.16 + i * 0.04)}>
                  <span className="display w-9 shrink-0 text-[2rem] leading-none" style={{ color: gradeColor(s.grade) }}>
                    {s.grade}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="title block text-[15px] leading-snug">{testLabel(s.test)}</span>
                    <span className="mono block text-[11px] text-fg-mute">{gist.line}</span>
                  </span>
                  {gist.lost != null && (
                    <span className="mono shrink-0 text-right text-[11px] uppercase tracking-[0.1em] text-fg-mute">
                      <span className="display block text-xl normal-case tracking-normal text-fg">{pct(gist.lost)}</span>
                      lost
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {(limit || more > 0) && (
            <p className="beat-step mono mt-4 text-[12px] text-fg-soft" style={step(0.34)}>
              {limit && (
                <>
                  <span className="label mr-3">Operating limit</span>
                  {testLabel(limit.test)}: safe up to {+limit.safe_up_to.toFixed(3)} {limit.unit}
                </>
              )}
              {more > 0 && <span className="ml-3 text-fg-mute">+{more} more in the report</span>}
            </p>
          )}
          <div className="beat-step mt-6 flex flex-wrap items-center gap-x-5 gap-y-3" style={step(0.4)}>
            <Link href="/report" className="btn pointer-events-auto">
              See the sample report <Arrow />
            </Link>
            <span className="flex flex-wrap items-center gap-3">
              <span className="label">Mapped to</span>
              <FrameworkChips frameworks={report.frameworks} />
            </span>
            <SimBadge provenance={report.provenance} />
          </div>
        </>
      ) : (
        <p className="mono mt-8 text-xs text-fg-mute">The report has not been built yet.</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ h. closing

const SCOPE = [
  { k: "Today", v: "Vessel detectors on Sentinel-1 radar" },
  { k: "Next", v: "Floods and oil spills, then Sentinel-2 optical" },
  { k: "Goal", v: "Every AI task on every ESA mission" },
];

export function ClosingText() {
  return (
    <div className="relative mx-auto w-full max-w-[1100px] text-center">
      <div className="pointer-events-none absolute -inset-x-24 -bottom-16 top-1/3 -z-10 bg-[radial-gradient(ellipse_at_center,rgb(5_7_10/.82)_0%,rgb(5_7_10/.55)_45%,transparent_72%)]" />
      <p className="label">07 · Beyond the prototype</p>
      <h2 className="display mx-auto mt-6 max-w-4xl text-[clamp(2.1rem,4.6vw,4rem)]">
        One method for every model that reads <span className="text-signal">Europe&apos;s space data.</span>
      </h2>
      <p className="prose-smp mx-auto mt-6 max-w-2xl text-balance text-[17px]">
        The model is measured against itself, so no labels are needed and the method carries over to any task and any
        sensor. The prototype tests ship detectors. The product is built for all of it.
      </p>
      <ul className="mx-auto mt-10 grid max-w-3xl gap-px border border-line bg-line text-left sm:grid-cols-3">
        {SCOPE.map((s) => (
          <li key={s.k} className="bg-ink-950/85 p-5 backdrop-blur-sm">
            <p className="label">{s.k}</p>
            <p className="title mt-2 text-[17px]">{s.v}</p>
          </li>
        ))}
      </ul>
      <a href="#product" className="btn pointer-events-auto mt-10">
        What SMP is for <Arrow />
      </a>
    </div>
  );
}
