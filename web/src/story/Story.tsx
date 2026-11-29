"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { dataUrl, useSmpData } from "@/lib/data";
import { fates, fmtDate, newDetections, pct } from "@/lib/derive";
import { ChipFigure, type Mark, StatusLegend } from "@/components/Detections";
import { Gate, Reveal } from "@/components/ui";
import {
  BaselineText,
  ClosingText,
  DefenceText,
  ExposureText,
  HeroText,
  ReportText,
  StressText,
  TestText,
} from "./Beats";
import { SceneLabels } from "./SceneLabels";
import { smoothstep } from "./geo";
import { ProductSections } from "./Product";
import { GlobeStill, RegionStill } from "./Stills";
import { BEATS, type StoryModel, buildStory, story } from "./model";

const Scene3D = dynamic(() => import("./Scene3D"), { ssr: false });

type Mode = "3d" | "static";

function detectMode(): Mode {
  const q = new URLSearchParams(window.location.search);
  if (q.has("static")) return "static";
  const force = q.has("3d");
  if (!force && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "static";
  if (!force && window.innerWidth < 900) return "static";
  try {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) return "static";
  } catch {
    return "static";
  }
  return "3d";
}

export function Story() {
  const state = useSmpData();
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    const pick = () => setMode(detectMode());
    pick();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", pick);
    return () => mq.removeEventListener("change", pick);
  }, []);
  return (
    <Gate state={state}>
      {(data) => (mode ? <Loaded key={mode} data={data} mode={mode} onFail={() => setMode("static")} /> : null)}
    </Gate>
  );
}

function Loaded({ data, mode, onFail }: { data: Parameters<typeof buildStory>[0]; mode: Mode; onFail: () => void }) {
  const model = useMemo(() => buildStory(data), [data]);
  return mode === "3d" ? <Story3D model={model} onFail={onFail} /> : <StoryStatic model={model} />;
}

// ---------------------------------------------------------------- scroll-driven 3D story

const LABELS = ["Intro", "Exposure", "Baseline", "Test", "Scale", "Defence", "Report", "Beyond"];

function Story3D({ model, onFail }: { model: StoryModel; onFail: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLOListElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 0.9, anchors: true });
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    const sections = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-beat]") ?? []);
    story.p.fill(0);
    story.t = 0;
    let active = -1;
    const sync = () => {
      let t = 0;
      for (let i = 0; i < story.p.length; i++) t += story.p[i];
      story.t = t;
      // the section rail belongs to the story; hide it once the product sections cover the scene
      if (rail.current) {
        const o = 1 - smoothstep(7.35, 7.55, t);
        rail.current.style.opacity = String(o);
        rail.current.style.visibility = o < 0.01 ? "hidden" : "";
      }
      const now = Math.min(BEATS.length - 1, Math.floor(t + 0.06));
      if (now !== active && rail.current) {
        active = now;
        Array.from(rail.current.children).forEach((el, i) => ((el as HTMLElement).dataset.on = String(i === now)));
      }
    };
    const apply = (el: HTMLElement, i: number, p: number) => {
      story.p[i] = p;
      el.style.setProperty("--p", p.toFixed(4));
      const on = (i === 0 || p > 0.004) && (i === sections.length - 1 || p < 0.996);
      const panel = el.firstElementChild as HTMLElement | null;
      if (panel) panel.dataset.active = String(on);
      sync();
    };
    const triggers = sections.map((el, i) =>
      ScrollTrigger.create({
        trigger: el,
        start: "top top",
        end: "bottom top",
        onUpdate: (self) => apply(el, i, self.progress),
        onRefresh: (self) => apply(el, i, self.progress),
      }),
    );
    ScrollTrigger.refresh();
    sync();

    return () => {
      triggers.forEach((t) => t.kill());
      gsap.ticker.remove(raf);
      lenis.destroy();
    };
  }, []);

  const jump = (i: number) => {
    const el = root.current?.querySelectorAll<HTMLElement>("[data-beat]")[i];
    if (!el) return;
    // land where the beat's content has settled
    const y = el.offsetTop + (i === 0 ? 0 : el.offsetHeight * (i === BEATS.length - 1 ? 0.3 : 0.5));
    window.scrollTo({ top: y, behavior: "smooth" });
  };

  const texts = [
    <HeroText key="a" model={model} />,
    <ExposureText key="b" model={model} />,
    <BaselineText key="c" model={model} />,
    <TestText key="d" model={model} live />,
    <StressText key="e" model={model} />,
    <DefenceText key="f" model={model} />,
    <ReportText key="g" model={model} />,
    <ClosingText key="h" />,
  ];

  return (
    <div ref={root} className="relative">
      <div
        className="fixed inset-0 z-0 transition-opacity duration-[1400ms] ease-out"
        style={{ opacity: ready ? 1 : 0 }}
        aria-hidden
      >
        <WebGLBoundary onFail={onFail}>
          <Scene3D model={model} onReady={() => setReady(true)} />
        </WebGLBoundary>
        {/* keeps the text column legible over the scene */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(5_7_10/.86)_0%,rgb(5_7_10/.55)_30%,transparent_58%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-ink-950/80 to-transparent" />
        <SceneLabels model={model} />
      </div>

      {BEATS.map((b, i) => {
        const last = i === BEATS.length - 1;
        return (
          <section key={b.id} data-beat={b.id} className="relative z-10" style={{ height: `${b.vh}vh` }} aria-label={LABELS[i]}>
            <div className={`beat-fixed fixed inset-0 flex overflow-hidden ${last ? "items-start" : "items-center"}`} data-active={i === 0}>
              <div
                className={`beat-panel mx-auto w-full max-w-[1480px] px-5 md:px-8 lg:px-14 ${last ? "pt-[calc(var(--nav-h)+7vh)]" : "pt-[var(--nav-h)]"}`}
                data-first={i === 0}
                data-last={last}
                style={
                  i === 0
                    ? ({ ["--out-at" as string]: 0.5 } as React.CSSProperties)
                    : last
                      ? ({ ["--in-at" as string]: 0.12 } as React.CSSProperties)
                      : undefined
                }
              >
                {texts[i]}
              </div>
            </div>
          </section>
        );
      })}

      <ProductSections model={model} />

      <ol
        ref={rail}
        className="no-print fixed right-5 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-end gap-2.5 transition-opacity duration-300 lg:flex"
        aria-label="Story sections"
      >
        {LABELS.map((l, i) => (
          <li key={l} data-on={i === 0} className="group/rail">
            <button type="button" onClick={() => jump(i)} className="flex items-center justify-end gap-3 py-0.5" aria-label={`Go to ${l}`}>
              <span className="mono text-[10px] uppercase tracking-[0.14em] text-fg-mute opacity-0 transition-opacity group-hover/rail:opacity-100 group-data-[on=true]/rail:text-fg group-data-[on=true]/rail:opacity-100">
                {l}
              </span>
              <span className="h-px w-4 bg-fg-mute transition-all duration-500 group-data-[on=true]/rail:w-8 group-data-[on=true]/rail:bg-signal" />
            </button>
          </li>
        ))}
      </ol>

      <div
        className="pointer-events-none fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 transition-opacity duration-700"
        style={{ opacity: ready ? 1 : 0 }}
        aria-hidden
      >
        <ScrollHint />
      </div>
    </div>
  );
}

function ScrollHint() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tick = () => {
      if (ref.current) ref.current.style.opacity = String(Math.max(0, 1 - story.t * 5));
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);
  return (
    <div ref={ref} className="flex flex-col items-center gap-2">
      <span className="label">Scroll</span>
      <span className="relative h-9 w-px overflow-hidden bg-line-strong">
        <span className="absolute inset-0 bg-signal [animation:scan_1.8s_var(--ease-out-expo)_infinite]" />
      </span>
    </div>
  );
}

import { Component } from "react";

/** If the WebGL scene throws (context lost, driver blocklist…), fall back to the still story. */
class WebGLBoundary extends Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// ---------------------------------------------------------------- still story (no WebGL / reduced motion / small screens)

function Row({ text, figure, flip = false }: { text: React.ReactNode; figure?: React.ReactNode; flip?: boolean }) {
  return (
    <section className="border-t border-line">
      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-5 py-20 md:px-8 lg:grid-cols-2 lg:gap-16 lg:py-28">
        <Reveal className={flip ? "lg:order-2" : ""}>{text}</Reveal>
        {figure && <Reveal delay={120}>{figure}</Reveal>}
      </div>
    </section>
  );
}

function StoryStatic({ model }: { model: StoryModel }) {
  const { run, scene, chip } = model;
  const clean: Mark[] = run ? run.detections_clean.map((det) => ({ det, status: "clean" as const })) : [];
  const after: Mark[] = run
    ? [
        ...fates(run).map((f) => ({ det: f.after ?? f.det, status: f.status })),
        ...newDetections(run).map((det) => ({ det, status: "new" as const })),
      ]
    : [];
  const where = `${scene?.aoi_label ?? run?.chip_id ?? ""} · ${fmtDate(scene?.acquired_at)}`;
  const size = { width: chip?.width, height: chip?.height };

  return (
    <div className="overflow-x-clip" style={{ ["--p" as string]: 1 } as React.CSSProperties}>
      <section className="relative overflow-hidden">
        <div className="mx-auto grid min-h-dvh max-w-[1280px] items-center gap-8 px-5 pb-16 pt-[calc(var(--nav-h)+2.5rem)] md:px-8 lg:grid-cols-[1.15fr_1fr]">
          <HeroText model={model} />
          <GlobeStill model={model} className="mx-auto w-full max-w-[560px] rise" />
        </div>
      </section>

      <Row text={<ExposureText model={model} />} figure={<RegionStill model={model} className="ticks w-full border border-line" />} />

      {run && (
        <Row
          flip
          text={<BaselineText model={model} />}
          figure={
            <ChipFigure
              src={dataUrl(run.images.clean ?? chip?.quicklook ?? "")}
              alt={`Sentinel-1 radar image, ${where}, with detected vessels marked`}
              {...size}
              marks={clean}
              showScores
              provenance={run.provenance}
              caption={`${where} · clean product`}
            />
          }
        />
      )}

      {run && (
        <Row
          text={<TestText model={model} live={false} />}
          figure={
            <div>
              <ChipFigure
                src={dataUrl(run.images.after ?? run.images.clean ?? "")}
                alt={`The same radar image after the test: ${model.vanishCount} of ${model.cleanCount} vessels are no longer detected`}
                {...size}
                marks={after}
                provenance={run.provenance}
                caption={`${where} · after the test`}
              />
              <div className="mt-4">
                <StatusLegend />
              </div>
            </div>
          }
        />
      )}

      <Row
        flip
        text={<StressText model={model} />}
        figure={
          model.stress.length > 0 ? (
            <div className="grid grid-cols-2 gap-4">
              {model.stress.map((r) => (
                <ChipFigure
                  key={r.run_id}
                  src={dataUrl(r.images.after ?? r.images.clean ?? "")}
                  alt={`${r.title}: ${pct(r.metrics?.vanish_rate)} of detections lost`}
                  {...size}
                  marks={[
                    ...fates(r).map((f) => ({ det: f.after ?? f.det, status: f.status })),
                    ...newDetections(r).map((det) => ({ det, status: "new" as const })),
                  ]}
                  provenance={r.provenance}
                  caption={r.title}
                />
              ))}
            </div>
          ) : undefined
        }
      />

      <Row text={<DefenceText model={model} />} />
      <Row flip text={<ReportText model={model} />} />

      <section className="border-t border-line px-5 py-24 md:px-8">
        <Reveal>
          <ClosingText />
        </Reveal>
      </section>

      <ProductSections model={model} />
    </div>
  );
}
