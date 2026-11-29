"use client";

import Link from "next/link";
import type { Audience, Recommendation, Report, SmpData } from "@/lib/types";
import { dataUrl, useSmpData } from "@/lib/data";
import { chipOf, fates, fmtDate, newDetections, pct, runOf, sceneOf, testLabel } from "@/lib/derive";
import { ChipFigure, type Mark, StatusLegend } from "../Detections";
import { Gate, GradeScale, gradeColor, Reveal, SimBadge } from "../ui";

export function ReportView() {
  const state = useSmpData();
  return (
    <Gate state={state}>
      {(data) =>
        data.report ? (
          <Doc data={data} report={data.report} />
        ) : (
          <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col justify-center px-6">
            <p className="label">Assurance report</p>
            <h1 className="title mt-3 text-3xl">No report has been built yet.</h1>
            <p className="prose-smp mt-4">
              The report appears here once <code className="mono text-fg">python -m smp report build</code> has written{" "}
              <code className="mono text-fg">report/report.json</code>. Individual runs are already on the{" "}
              <Link className="link" href="/dashboard">
                dashboard
              </Link>
              .
            </p>
          </div>
        )
      }
    </Gate>
  );
}

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-line py-14 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
      <Reveal>
        <p className="mono text-[11px] text-signal">{n}</p>
        <h2 className="title mt-2 text-xl">{title}</h2>
      </Reveal>
      <Reveal delay={80}>{children}</Reveal>
    </section>
  );
}

const AUDIENCES: { key: Audience; label: string; role: string }[] = [
  { key: "operator", label: "Model operator", role: "Runs the model in service: input checks, operating limits, procedures." },
  { key: "developer", label: "Model developer", role: "Trains and releases the model." },
  { key: "assessor", label: "Assessment team", role: "Gaps in this assessment, to close before relying on its figures." },
];

/** Recommendations grouped by audience and numbered in display order. Entries without a known audience
 *  (plain strings from reports built before audiences existed) go last, without a heading. */
function recommendationGroups(recs: Report["recommendations"]) {
  const audienceOf = (r: Recommendation | string) =>
    typeof r === "string" ? undefined : AUDIENCES.find((a) => a.key === r.audience);
  let n = 0;
  return [...AUDIENCES, undefined]
    .map((audience) => ({
      audience,
      items: recs
        .filter((r) => audienceOf(r) === audience)
        .map((r) => ({ n: ++n, text: typeof r === "string" ? r : r.text })),
    }))
    .filter((g) => g.items.length > 0);
}

function Doc({ data, report }: { data: SmpData; report: Report }) {
  const lead = runOf(data, report.headline.run_id);
  const leadScene = lead ? sceneOf(data, lead.scene_id) : undefined;
  const leadChip = lead ? chipOf(data, lead) : undefined;
  const target = data.manifest.models.find((m) => m.model_id === lead?.model_id) ?? data.manifest.models.find((m) => m.role === "target");
  const marks: Mark[] = lead
    ? [
        ...fates(lead).map((f) => ({ det: f.after ?? f.det, status: f.status })),
        ...newDetections(lead).map((det) => ({ det, status: "new" as const })),
      ]
    : [];
  const ck = report.defense?.checksum;
  const ckScene = ck ? sceneOf(data, ck.scene_id) : undefined;
  const sum = ckScene?.checksums[0];
  const mock = report.provenance === "mock";

  return (
    <article className="mx-auto max-w-[1180px] px-5 pb-28 pt-[calc(var(--nav-h)+3rem)] md:px-8">
      {/* cover */}
      <header className="pb-16">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="label flex items-center gap-3">
            <span className="h-2 w-2 bg-signal" />
            Assurance report
          </p>
          <div className="flex items-center gap-3">
            <SimBadge provenance={report.provenance} />
            {data.hasReportPdf && (
              <a className="btn no-print" href={dataUrl("report/report.pdf")} download>
                Download PDF
                <svg className="arrow" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                  <path d="M6 1v8M2.5 6 6 9.5 9.5 6M1.5 11h9" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </a>
            )}
          </div>
        </div>
        <h1 className="display mt-10 max-w-5xl text-[clamp(2rem,4.6vw,4.25rem)]">{report.headline.sentence}</h1>
        <dl className="mono mt-12 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-line pt-6 text-xs md:grid-cols-4">
          <div>
            <dt className="label">Model under test</dt>
            <dd className="mt-2 text-fg">{target?.title ?? lead?.model_id ?? "–"}</dd>
          </div>
          <div>
            <dt className="label">Data</dt>
            <dd className="mt-2 text-fg">
              Sentinel-1 GRD · {data.scenes.length} scene{data.scenes.length === 1 ? "" : "s"}
            </dd>
          </div>
          <div>
            <dt className="label">Runs behind this report</dt>
            <dd className="mt-2 text-fg">{new Set(report.scores.flatMap((s) => s.run_ids)).size}</dd>
          </div>
          <div>
            <dt className="label">Issued</dt>
            <dd className="mt-2 text-fg">{fmtDate(report.generated_at, true)}</dd>
          </div>
        </dl>
        {mock && (
          <p className="mt-6 max-w-2xl border-l-2 border-ghost pl-4 text-sm text-fg-soft">
            This report is rendered from mock fixtures. Its numbers and sentences are placeholders for layout and do
            not describe a real model.
          </p>
        )}
      </header>

      <Section n="01" title="Grades">
        <ul className="border-b border-line">
          {report.scores.map((s) => (
            <li key={s.test} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-6 border-t border-line py-5 md:grid-cols-[5.5rem_minmax(0,1fr)_auto]">
              <span className="display text-6xl leading-none" style={{ color: gradeColor(s.grade) }}>
                {s.grade}
              </span>
              <div>
                <p className="title text-lg">{testLabel(s.test)}</p>
                <p className="mt-1 text-sm text-fg-soft">{s.summary}</p>
                {s.run_ids.length > 0 && (
                  <p className="mono no-print mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px]">
                    {s.run_ids.map((id) => {
                      const r = runOf(data, id);
                      return (
                        <Link key={id} href={`/dashboard?run=${encodeURIComponent(id)}`} className="link text-fg-mute hover:text-fg">
                          {r ? `${r.chip_id} · ${pct(r.metrics?.vanish_rate)}` : id}
                        </Link>
                      );
                    })}
                  </p>
                )}
              </div>
              <div className="col-start-2 mt-3 md:col-start-3 md:mt-0">
                <GradeScale grade={s.grade} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-fg-mute">A is most robust, E is least. Each grade links to the runs it is based on.</p>
      </Section>

      {lead && lead.images.after && (
        <Section n="02" title="Headline evidence">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
            <ChipFigure
              src={dataUrl(lead.images.after)}
              alt={`Radar image of ${leadScene?.aoi_label ?? lead.chip_id} after the test, with detection markers`}
              width={leadChip?.width}
              height={leadChip?.height}
              marks={marks}
              provenance={lead.provenance}
              caption={`${leadScene?.aoi_label ?? lead.chip_id} · ${fmtDate(leadScene?.acquired_at)} · after the test`}
            />
            <div>
              <p className="title text-xl">{lead.title}</p>
              {lead.metrics && (
                <dl className="mt-6 grid grid-cols-2 gap-6">
                  <div>
                    <dt className="label">Vanish rate</dt>
                    <dd className="display mono mt-2 text-5xl text-lost">{pct(lead.metrics.vanish_rate)}</dd>
                  </div>
                  <div>
                    <dt className="label">Detections</dt>
                    <dd className="display mono mt-2 whitespace-nowrap text-4xl leading-[3rem]">
                      {lead.metrics.clean_count}
                      <span className="text-fg-mute"> → </span>
                      {lead.metrics.retained}
                    </dd>
                  </div>
                </dl>
              )}
              <div className="mt-8">
                <StatusLegend />
              </div>
              <Link href={`/dashboard?run=${encodeURIComponent(lead.run_id)}`} className="btn no-print mt-8">
                Open this run
                <span className="arrow">→</span>
              </Link>
            </div>
          </div>
        </Section>
      )}

      {report.operating_limits.length > 0 && (
        <Section n="03" title="Operating limits">
          <ul className="grid gap-4 sm:grid-cols-2">
            {report.operating_limits.map((l) => (
              <li key={l.test} className="panel ticks p-6">
                <p className="label">{testLabel(l.test)}</p>
                <p className="mt-4 text-sm text-fg-soft">Safe up to</p>
                <p className="display mono mt-1 text-5xl text-signal">
                  {+l.safe_up_to.toFixed(2)}
                  <span className="ml-2 text-xl text-fg-soft">{l.unit}</span>
                </p>
                <p className="mt-4 text-sm text-fg-soft">{l.note}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {ck && (
        <Section n="04" title="Integrity defence">
          <div className="panel ticks p-6" style={{ ["--tick" as string]: ck.tamper_detected ? "var(--color-signal)" : undefined }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="title text-lg">
                {ck.verified && ck.tamper_detected
                  ? "The product matches the catalogue checksum. A deliberately altered copy was caught."
                  : ck.tamper_detected
                    ? "A modified product was caught before inference."
                    : ck.verified
                      ? "The product matches the catalogue checksum."
                      : "The checksum was not verified for this scene."}
              </p>
              <SimBadge provenance={ckScene?.provenance ?? report.provenance} />
            </div>
            <dl className="mono mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-xs">
              <dt className="text-fg-mute">Scene</dt>
              <dd className="break-all text-fg">{ckScene?.product_name ?? ck.scene_id}</dd>
              {sum && (
                <>
                  <dt className="text-fg-mute">Catalogue {sum.algorithm}</dt>
                  <dd className="break-all text-fg">{sum.catalogue_value}</dd>
                  <dt className="text-fg-mute">Local {sum.algorithm}</dt>
                  <dd className="break-all text-fg">{sum.local_value ?? "not computed"}</dd>
                </>
              )}
              <dt className="text-fg-mute">Clean copy verified</dt>
              <dd className={ck.verified ? "text-signal" : "text-fg"}>{ck.verified == null ? "not checked" : ck.verified ? "yes" : "no"}</dd>
              <dt className="text-fg-mute">Tampered copy detected</dt>
              <dd className={ck.tamper_detected ? "text-signal" : "text-fg"}>
                {ck.tamper_detected == null ? "not tested" : ck.tamper_detected ? "yes" : "no"}
              </dd>
            </dl>
          </div>
        </Section>
      )}

      {report.frameworks.length > 0 && (
        <Section n="05" title="Framework mapping">
          <ul className="border-b border-line">
            {report.frameworks.map((f) => (
              <li key={f.framework} className="grid gap-x-8 gap-y-2 border-t border-line py-5 sm:grid-cols-[170px_minmax(0,1fr)]">
                <p className="mono text-xs uppercase tracking-[0.1em] text-fg">{f.framework}</p>
                <div className="space-y-3 text-sm text-fg-soft">
                  {f.sentence && <p>{f.sentence}</p>}
                  {f.items?.map((it) => (
                    <p key={it.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="mono border border-line-strong px-1.5 py-0.5 text-[11px] text-fg">{it.id}</span>
                      <span>{it.name}</span>
                      {it.url && (
                        <span className="mono break-all text-[11px] text-fg-mute">{it.url.replace(/^https?:\/\//, "")}</span>
                      )}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {report.recommendations.length > 0 && (
        <Section n="06" title="Recommendations">
          <div className="space-y-12">
            {recommendationGroups(report.recommendations).map(({ audience, items }) => (
              <div key={audience?.key ?? "other"}>
                {audience && (
                  <div className="mb-5">
                    <p className="label">{audience.label}</p>
                    <p className="mt-1 text-sm text-fg-mute">{audience.role}</p>
                  </div>
                )}
                <ol className="space-y-5">
                  {items.map(({ n, text }) => (
                    <li key={n} className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-baseline">
                      <span className="mono text-sm text-signal">{String(n).padStart(2, "0")}</span>
                      <span className="title text-xl font-normal leading-snug md:text-2xl">{text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Section>
      )}

      <footer className="mono border-t border-line pt-6 text-[11px] text-fg-mute">
        {report.attribution ?? "Contains modified Copernicus Sentinel data 2026"} · schema {report.schema_version}
      </footer>
    </article>
  );
}
