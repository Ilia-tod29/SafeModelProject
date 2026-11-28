"use client";

import gsap from "gsap";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { fmtDate, pct } from "@/lib/derive";
import { FrameworkChips, GradeTiles } from "@/components/report/Grades";
import { SimBadge } from "@/components/ui";
import { type StoryModel, beatIndex, lostAt, story, sweepAt } from "./model";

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
        SMP (SafeModelProject) · assurance for Earth-observation AI
      </p>
      <h1 className="display rise mt-7 text-[clamp(2.5rem,5.3vw,5rem)]" style={{ ["--i" as string]: 1 }}>
        Test your Earth-observation AI <span className="glow-signal text-signal">before an adversary does.</span>
      </h1>
      <p className="prose-smp rise mt-7 max-w-[34rem] text-lg" style={{ ["--i" as string]: 3 }}>
        SMP measures how easily a model that reads satellite imagery can be made to miss what it is looking for, and
        reports what to harden.
      </p>
      <div className="rise mt-10 flex flex-wrap items-center gap-3" style={{ ["--i" as string]: 5 }}>
        <Link href="/dashboard" className="btn btn-primary">
          Open the dashboard <Arrow />
        </Link>
        <Link href="/report" className="btn">
          Read the report
        </Link>
      </div>
      {feats.length > 0 && (
        <div className="rise mt-14 flex flex-wrap items-center gap-x-5 gap-y-2" style={{ ["--i" as string]: 8 }}>
          <span className="flex items-center gap-2.5">
            <span className="h-2.5 w-4 border border-signal bg-signal/20" />
            <span className="mono text-[11px] text-fg-soft">
              <span className="text-fg">{feats.length}</span> Sentinel-1 acquisition footprints
              {first && last ? ` · ${fmtDate(first)} – ${fmtDate(last)}` : ""}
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
        A deployed detector does not change between releases. The imagery it reads is free, public and arrives on a
        known schedule. Anyone can rehearse against it for as long as they like.
      </p>
      <ul className="beat-step mt-9 border-t border-line" style={step(0.3)}>
        {model.pins.map((p) => (
          <li key={p.scene.scene_id} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <span className="flex items-baseline gap-3">
              <span className="h-2 w-2 translate-y-[-1px] border border-signal bg-signal/30" />
              <span className="title text-[15px]">{p.scene.aoi_label}</span>
            </span>
            <span className="mono flex items-center gap-3 text-[11px] text-fg-mute">
              {p.scene.platform} · {fmtDate(p.scene.acquired_at)}
              <SimBadge provenance={p.scene.provenance} />
            </span>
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
      <Kicker n="02">Baseline</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">
        One radar image. <span className="text-signal">{n}</span> vessel{n === 1 ? "" : "s"}.
      </h2>
      <p className="prose-smp mt-6 text-[17px]">
        {model.scene?.aoi_label ?? "The area of interest"}, {fmtDate(model.scene?.acquired_at)}. On the untouched
        Sentinel-1 product, {card?.title ?? "the detector"} finds every ship marked here. This is the picture an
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
  return (
    <div className="max-w-[31rem]">
      <Kicker n="03">The test</Kicker>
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
          ? "No adversary and no crafted pattern: only stronger speckle, the grain every radar image already carries. The vessels are still there. The model stops reporting them."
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
    </div>
  );
}

// ------------------------------------------------------------ e. natural stress

export function StressText({ model }: { model: StoryModel }) {
  return (
    <div className="max-w-[31rem]">
      <Kicker n="04">Natural variation</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">Not every failure needs an adversary.</h2>
      <p className="prose-smp mt-6 text-[17px]">
        The same measurement with nobody attacking: heavier radar speckle, and the same water on another date. It
        separates ordinary fragility from deliberate interference.
      </p>
      {model.stress.length > 0 && (
        <ul className="mt-9 border-t border-line">
          {model.stress.map((r, i) => (
            <li key={r.run_id} className="beat-step border-b border-line py-4" style={step(0.16 + i * 0.38)}>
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
        </ul>
      )}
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
      <Kicker n="05">Defence</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">Check the bytes before the model sees them.</h2>
      <p className="prose-smp mt-6 text-[17px]">
        Every Copernicus product has a checksum in the catalogue. SMP compares it with the file that arrived. A product
        altered on the way never reaches inference.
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
                  Altered copy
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
                {tamper ? "Tampering detected" : ck.verified ? "Checksum verified" : "Not verified"}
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

export function ReportText({ model }: { model: StoryModel }) {
  const report = model.report;
  return (
    <div className="max-w-[38rem]">
      <Kicker n="06">The report</Kicker>
      <h2 className="display mt-5 text-[clamp(2.1rem,4.1vw,3.6rem)]">A grade for every test.</h2>
      <p className="prose-smp mt-6 max-w-[31rem] text-[17px]">
        How the model held up, the strength at which detections start to drop, and what to harden first.
      </p>
      {report ? (
        <>
          <GradeTiles scores={report.scores} className="mt-8" />
          <div className="beat-step mt-6 flex flex-wrap items-center gap-x-4 gap-y-3" style={step(0.36)}>
            <span className="label">Mapped to</span>
            <FrameworkChips frameworks={report.frameworks} />
          </div>
          <div className="beat-step mt-8 flex flex-wrap items-center gap-4" style={step(0.42)}>
            <Link href="/report" className="btn pointer-events-auto">
              Read the report <Arrow />
            </Link>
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

const AUDIENCE = [
  {
    who: "Operators of maritime monitoring services",
    why: "Know the limits of the detector your watch floor depends on.",
  },
  {
    who: "Teams that build Earth-observation models",
    why: "Test before release, and again after every retrain.",
  },
  {
    who: "Buyers and auditors",
    why: "Ask for evidence of robustness, not a statement of it.",
  },
];

export function ClosingText() {
  return (
    <div className="relative mx-auto w-full max-w-[1100px] text-center">
      <div className="pointer-events-none absolute -inset-x-24 -bottom-16 top-1/3 -z-10 bg-[radial-gradient(ellipse_at_center,rgb(5_7_10/.82)_0%,rgb(5_7_10/.55)_45%,transparent_72%)]" />
      <p className="label">07 · Who it is for</p>
      <ul className="mt-8 grid gap-px border border-line bg-line text-left md:grid-cols-3">
        {AUDIENCE.map((a) => (
          <li key={a.who} className="bg-ink-950/85 p-6 backdrop-blur-sm">
            <p className="title text-lg">{a.who}</p>
            <p className="mt-3 text-sm leading-relaxed text-fg-soft">{a.why}</p>
          </li>
        ))}
      </ul>
      <h2 className="display mx-auto mt-14 max-w-3xl text-[clamp(2.1rem,4.6vw,4rem)]">
        Find the blind spots <span className="text-signal">first.</span>
      </h2>
      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <Link href="/dashboard" className="btn btn-primary pointer-events-auto">
          Open the dashboard <Arrow />
        </Link>
        <Link href="/connect" className="btn pointer-events-auto">
          Connect your model
        </Link>
      </div>
    </div>
  );
}
