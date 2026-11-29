"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { ModelCard, Run, Scene, SmpData } from "@/lib/types";
import { dataUrl, useSmpData } from "@/lib/data";
import {
  chipOf,
  fmtDate,
  fmtParam,
  GROUPS,
  groupOf,
  headlineRun,
  humanise,
  num,
  pct,
  strengthAxisLabel,
  strengthUnit,
} from "@/lib/derive";
import { StatusLegend } from "../Detections";
import { CopyButton, Gate, SimBadge } from "../ui";
import { CompareSlider } from "./CompareSlider";
import { SweepChart } from "./SweepChart";

export function Dashboard() {
  const state = useSmpData();
  return <Gate state={state}>{(data) => <Console data={data} />}</Gate>;
}

/** Report test id this run contributes to (used to find its operating limit). */
const testOf = (run: Run) => (run.kind === "perturbation" ? run.threat_model ?? "" : run.name.replace(/-/g, "_"));

function Console({ data }: { data: SmpData }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Earlier passes of a place are inputs (model history, other-date base) with no runs of their own:
  // list only the scenes the tests ran on, or every scene while there are no runs yet.
  const scenes = useMemo(() => {
    const tested = data.scenes.filter((s) => data.runs.some((r) => r.scene_id === s.scene_id));
    return tested.length ? tested : data.scenes;
  }, [data]);

  const lead = headlineRun(data);
  const wantedRun = data.runs.find((r) => r.run_id === params.get("run"));
  const sceneId = wantedRun?.scene_id ?? params.get("scene") ?? lead?.scene_id ?? scenes[0]?.scene_id;
  const scene = scenes.find((s) => s.scene_id === sceneId) ?? scenes[0];
  const sceneRuns = useMemo(() => data.runs.filter((r) => r.scene_id === scene?.scene_id), [data, scene]);
  const run =
    (wantedRun && wantedRun.scene_id === scene?.scene_id ? wantedRun : undefined) ??
    (lead && lead.scene_id === scene?.scene_id ? lead : undefined) ??
    sceneRuns.find((r) => r.kind !== "clean") ??
    sceneRuns[0];

  const go = (next: { scene?: string; run?: string }) => {
    const q = new URLSearchParams();
    if (next.run) q.set("run", next.run);
    else if (next.scene) q.set("scene", next.scene);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const mockCount = data.runs.filter((r) => r.provenance === "mock").length;

  return (
    <div className="mx-auto max-w-[1480px] overflow-x-clip px-5 pb-24 pt-[calc(var(--nav-h)+2.5rem)] md:px-8">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
        <div>
          <p className="label">Robustness console</p>
          <h1 className="display mt-3 text-4xl md:text-5xl">Test runs</h1>
        </div>
        <dl className="mono flex flex-wrap gap-x-8 gap-y-2 text-[11px] text-fg-soft">
          <div>
            <dt className="label">Scenes</dt>
            <dd className="mt-1 text-fg">{scenes.length}</dd>
          </div>
          <div>
            <dt className="label">Models</dt>
            <dd className="mt-1 text-fg">{data.manifest.models.length}</dd>
          </div>
          <div>
            <dt className="label">Runs</dt>
            <dd className="mt-1 text-fg">{data.runs.length}</dd>
          </div>
          <div>
            <dt className="label">Results built</dt>
            <dd className="mt-1 text-fg">{fmtDate(data.manifest.generated_at, true)}</dd>
          </div>
          {mockCount > 0 && (
            <div className="self-end">
              <SimBadge provenance="mock" />
            </div>
          )}
        </dl>
      </header>

      <div className="mt-8 grid grid-cols-1 gap-8 [&>*]:min-w-0 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="space-y-10">
          <section aria-labelledby="scenes-h">
            <h2 id="scenes-h" className="label">
              Area of interest
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
              {scenes.map((s) => (
                <li key={s.scene_id}>
                  <SceneButton scene={s} active={s.scene_id === scene?.scene_id} onClick={() => go({ scene: s.scene_id })} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="runs-h">
            <h2 id="runs-h" className="label">
              Runs on this scene
            </h2>
            <div className="mt-3 space-y-5">
              {GROUPS.map((g) => {
                const runs = sceneRuns.filter((r) => groupOf(r) === g.id);
                if (!runs.length) return null;
                return (
                  <div key={g.id}>
                    <p className="mono text-[11px] text-fg-soft">{g.label}</p>
                    <ul className="mt-2 space-y-1.5">
                      {runs.map((r) => (
                        <li key={r.run_id}>
                          <RunButton
                            run={r}
                            active={r.run_id === run?.run_id}
                            headline={r.run_id === lead?.run_id}
                            onClick={() => go({ run: r.run_id })}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {!sceneRuns.length && <p className="text-sm text-fg-mute">No runs for this scene yet.</p>}
            </div>
          </section>
        </aside>

        <div className="min-w-0">
          {run && scene ? (
            <RunView key={run.run_id} data={data} run={run} scene={scene} />
          ) : (
            <p className="prose-smp">No runs in the manifest yet.</p>
          )}
        </div>
      </div>

      <section className="mt-20 border-t border-line pt-10" aria-labelledby="models-h">
        <h2 id="models-h" className="label">
          Models under test
        </h2>
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.manifest.models.map((m) => (
            <li key={m.model_id}>
              <ModelCardView model={m} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SceneButton({ scene, active, onClick }: { scene: Scene; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex w-full items-center gap-3 border p-2 text-left transition-colors ${
        active ? "border-signal/70 bg-signal/[0.06]" : "border-line hover:border-line-strong hover:bg-ink-850"
      }`}
    >
      <span className="relative h-14 w-14 shrink-0 overflow-hidden border border-line bg-ink-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={dataUrl(scene.chips[0]?.quicklook ?? scene.quicklook)}
          alt=""
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
        />
      </span>
      <span className="min-w-0">
        <span className="title block truncate text-sm">{scene.aoi_label}</span>
        <span className="mono mt-1 block truncate text-[10px] text-fg-mute">
          {scene.platform} · {fmtDate(scene.acquired_at)} · orbit {scene.relative_orbit}
        </span>
        {scene.provenance === "mock" && <SimBadge provenance="mock" className="mt-1.5" />}
      </span>
    </button>
  );
}

function RunButton({ run, active, headline, onClick }: { run: Run; active: boolean; headline: boolean; onClick: () => void }) {
  const rate = run.metrics?.vanish_rate;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative flex w-full items-center justify-between gap-3 border px-3 py-2.5 text-left transition-colors ${
        active ? "border-signal/70 bg-signal/[0.06]" : "border-line hover:border-line-strong hover:bg-ink-850"
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[13px] leading-snug text-fg">{run.title}</span>
        <span className="mono mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-fg-mute">
          {run.chip_id} · {run.model_id}
          {headline && <span className="border border-fg-mute px-1 py-px uppercase tracking-[0.1em] text-fg-soft">Headline</span>}
        </span>
      </span>
      <span className="shrink-0 text-right">
        {rate != null ? (
          <>
            <span className="mono block text-sm text-fg">{pct(rate)}</span>
            <span className="mt-1 block h-[3px] w-12 bg-ink-600">
              <span className="block h-full bg-lost" style={{ width: `${Math.min(1, rate) * 100}%` }} />
            </span>
          </>
        ) : (
          <span className="mono text-[11px] text-fg-mute">{run.detections_clean.length} det.</span>
        )}
      </span>
    </button>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="border-l border-line pl-4">
      <p className="label">{label}</p>
      <p className="mono mt-2 text-2xl leading-none" style={{ color: tone }}>
        {value}
      </p>
      {sub && <p className="mt-1.5 text-[11px] text-fg-mute">{sub}</p>}
    </div>
  );
}

function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="group flex items-center gap-2.5"
    >
      <span className={`relative h-4 w-8 border transition-colors ${on ? "border-signal bg-signal/20" : "border-line-strong"}`}>
        <span
          className={`absolute top-[2px] h-2.5 w-2.5 transition-all duration-300 ease-[var(--ease-out-expo)] ${
            on ? "left-[17px] bg-signal" : "left-[2px] bg-fg-mute"
          }`}
        />
      </span>
      <span className="mono text-[11px] uppercase tracking-[0.1em] text-fg-soft group-hover:text-fg">{children}</span>
    </button>
  );
}

function RunView({ data, run, scene }: { data: SmpData; run: Run; scene: Scene }) {
  const [showDiff, setShowDiff] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const chip = chipOf(data, run);
  const group = GROUPS.find((g) => g.id === groupOf(run));
  const m = run.metrics;
  // The report grades one model, so its operating limits belong to that model's runs only.
  const graded = data.report?.scores.some((s) => s.run_ids.includes(run.run_id)) ?? false;
  const limit = graded ? data.report?.operating_limits.find((l) => l.test === testOf(run)) : undefined;
  const paramEntries = Object.entries(run.params ?? {});
  const current = typeof run.params?.eps_db === "number" ? (run.params.eps_db as number) : undefined;
  const isTest = run.kind !== "clean";

  return (
    <article className="rise">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="label flex flex-wrap items-center gap-3">
            <span className="text-signal">{group?.label}</span>
            <span>{scene.aoi_label}</span>
            <span>{run.chip_id}</span>
          </p>
          <h2 className="title mt-3 text-2xl md:text-[2rem]">{run.title}</h2>
          <p className="prose-smp mt-2 max-w-2xl text-sm">{group?.blurb}</p>
        </div>
        <SimBadge provenance={run.provenance} />
      </header>

      <div className="mt-8 grid gap-10 grid-cols-1 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <StatusLegend show={isTest ? ["retained", "vanished", "new"] : ["clean"]} />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {isTest && run.images.diff && (
                <Toggle on={showDiff} onChange={setShowDiff}>
                  Difference
                </Toggle>
              )}
              <Toggle on={showOverlay} onChange={setShowOverlay}>
                Detections
              </Toggle>
            </div>
          </div>
          <CompareSlider run={run} chip={chip} showDiff={showDiff} showOverlay={showOverlay} />
          {showDiff && (
            <p className="mt-2 text-xs text-fg-mute">
              The difference image is amplified and tinted for display. At true scale the change is hard to see.
            </p>
          )}
        </div>

        <div className="space-y-10">
          {m ? (
            <section aria-label="Metrics">
              <div className="flex items-end justify-between gap-6 border-b border-line pb-6">
                <div>
                  <p className="label">Vanish rate</p>
                  <p className="display mono mt-2 text-6xl text-lost md:text-7xl">{pct(m.vanish_rate, 1)}</p>
                </div>
                <p className="max-w-[15rem] text-right text-sm text-fg-soft">
                  <span className="mono text-fg">{m.vanished}</span> of <span className="mono text-fg">{m.clean_count}</span>{" "}
                  vessels the model found on the clean image are no longer detected.
                </p>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-4">
                <Tile label="Retained" value={m.retained} tone="var(--color-signal)" />
                <Tile label="Vanished" value={m.vanished} tone="var(--color-lost)" />
                <Tile label="New false" value={m.new_false} tone="var(--color-ghost)" />
                <Tile label="Score drop" value={num(m.mean_score_drop, 2)} sub="mean, matched" />
                <Tile label="Max change" value={m.linf_db != null ? `${num(m.linf_db, 1)}` : "–"} sub="dB, L∞" />
                <Tile label="PSNR" value={m.psnr_db != null ? num(m.psnr_db, 1) : "–"} sub="dB" />
                <Tile label="Match radius" value={num(m.match_radius_px, 0)} sub="pixels" />
                <Tile label="Runtime" value={num(run.duration_s, 1)} sub="seconds" />
              </div>
            </section>
          ) : (
            <section aria-label="Baseline" className="border-b border-line pb-6">
              <p className="label">Vessels detected</p>
              <p className="display mono mt-2 text-6xl text-signal md:text-7xl">{run.detections_clean.length}</p>
              <p className="mt-3 text-sm text-fg-soft">
                Baseline on the untouched product. Every test on this scene is measured against these detections.
              </p>
            </section>
          )}

          {run.sweep.length > 0 && (
            <SweepChart
              sweep={run.sweep}
              xLabel={strengthAxisLabel(run)}
              unit={strengthUnit(run)}
              limit={limit}
              current={current}
            />
          )}
        </div>
      </div>

      <div className="mt-12 grid gap-10 border-t border-line pt-8 grid-cols-1 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <section aria-label="Reproduce">
          <p className="label">Reproduce</p>
          <div className="mt-3 flex items-center gap-3 border border-line bg-ink-900 py-2 pl-4 pr-2">
            <span className="mono select-none text-signal" aria-hidden>
              $
            </span>
            <code className="mono min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[13px] text-fg">
              {run.reproduce || "–"}
            </code>
            {run.reproduce && <CopyButton text={run.reproduce} />}
          </div>
          <p className="mono mt-3 break-all text-[10px] text-fg-mute">
            {run.run_id} · {fmtDate(run.created_at, true)}
          </p>
        </section>

        <section aria-label="Parameters">
          <p className="label">Parameters</p>
          <dl className="mono mt-3 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-xs">
            <dt className="text-fg-mute">Target model</dt>
            <dd className="text-fg">{run.model_id}</dd>
            {run.surrogate_model_id && (
              <>
                <dt className="text-fg-mute">Stand-in model</dt>
                <dd className="text-fg">{run.surrogate_model_id}</dd>
              </>
            )}
            {run.threat_model && (
              <>
                <dt className="text-fg-mute">Access</dt>
                <dd className="text-fg">{run.threat_model === "transfer" ? "none (transfer)" : "full (white-box)"}</dd>
              </>
            )}
            {paramEntries.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-fg-mute">{humanise(k)}</dt>
                <dd className="text-fg">{fmtParam(v)}</dd>
              </div>
            ))}
            {run.survives_product_format != null && (
              <>
                <dt className="text-fg-mute">Survives product format</dt>
                <dd className={run.survives_product_format ? "text-signal" : "text-fg"}>
                  {run.survives_product_format ? "yes — re-quantised before inference" : "no"}
                </dd>
              </>
            )}
            <dt className="text-fg-mute">Product</dt>
            <dd className="break-all text-fg">{scene.product_name}</dd>
          </dl>
          {run.atlas_techniques.length > 0 && (
            <p className="mono mt-4 flex flex-wrap gap-2 text-[10px]">
              {run.atlas_techniques.map((t) => (
                <span key={t} className="border border-line-strong px-1.5 py-1 text-fg-soft">
                  {t}
                </span>
              ))}
            </p>
          )}
        </section>
      </div>

      {data.report && (
        <p className="mt-10 text-sm text-fg-soft">
          These runs feed the{" "}
          <Link href="/report" className="link">
            assurance report
          </Link>
          .
        </p>
      )}
    </article>
  );
}

function ModelCardView({ model }: { model: ModelCard }) {
  const role = { target: "Target", surrogate: "Stand-in (surrogate)", fallback: "Fallback" }[model.role] ?? model.role;
  return (
    <div className="panel ticks h-full p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="label" style={{ color: model.role === "target" ? "var(--color-signal)" : undefined }}>
          {role}
        </p>
        <SimBadge provenance={model.provenance} />
      </div>
      <h3 className="title mt-3 text-lg">{model.title}</h3>
      <p className="mt-1 text-sm text-fg-soft">
        {model.publisher}
        {model.third_party ? " · third-party, unmodified" : ""}
      </p>
      <dl className="mono mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[11px]">
        <dt className="text-fg-mute">id</dt>
        <dd className="text-fg">{model.model_id}</dd>
        <dt className="text-fg-mute">architecture</dt>
        <dd className="text-fg">{model.architecture}</dd>
        <dt className="text-fg-mute">input</dt>
        <dd className="text-fg">
          {model.in_channels} ch · {model.input_description}
        </dd>
        <dt className="text-fg-mute">licence</dt>
        <dd className="text-fg">{model.license}</dd>
        <dt className="text-fg-mute">source</dt>
        <dd className="break-all text-fg-soft">{model.source_url.replace(/^https?:\/\//, "")}</dd>
      </dl>
    </div>
  );
}
