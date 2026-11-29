"use client";

import Link from "next/link";
import { Reveal } from "@/components/ui";
import type { ThreatModel } from "@/lib/types";
import type { StoryModel } from "./model";

/*
 * What SMP is for: the product the prototype is the first slice of.
 * Plain sections after the scroll story. Every item says whether it exists today, so the page can talk about
 * the product without overstating the prototype. Source of truth for the plan: OVERVIEW.md and FUTURE.md.
 */

type Status = "built" | "partial" | "preview" | "next" | "planned";

const STATUS: Record<Status, { label: string; cls: string }> = {
  built: { label: "In the prototype", cls: "border-signal/60 bg-signal/[0.07] text-signal" },
  partial: { label: "Partly built", cls: "border-signal-dim/70 text-signal-dim" },
  preview: { label: "Mock-up", cls: "border-ghost/60 bg-ghost/10 text-ghost" },
  next: { label: "Next module", cls: "border-dashed border-fg-soft/60 text-fg" },
  planned: { label: "Planned", cls: "border-dashed border-line-strong text-fg-mute" },
};

function Chip({ status, label }: { status: Status; label?: string }) {
  const s = STATUS[status];
  return (
    <span
      className={`mono inline-flex shrink-0 items-center border px-2 py-1 text-[10px] font-medium uppercase leading-none tracking-[0.12em] ${s.cls}`}
    >
      {label ?? s.label}
    </span>
  );
}

function Arrow() {
  return (
    <svg className="arrow" width="14" height="10" viewBox="0 0 14 10" fill="none" aria-hidden>
      <path d="M0 5h12M8.5 1.5 12 5 8.5 8.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Section({
  id,
  n,
  kicker,
  title,
  lead,
  children,
}: {
  id?: string;
  n: string;
  kicker: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-[var(--nav-h)] border-t border-line">
      <div className="mx-auto max-w-[1280px] px-5 py-20 md:px-8 lg:py-28">
        <Reveal className="max-w-3xl">
          <p className="label flex items-center gap-3">
            <span className="text-signal">{n}</span>
            <span>{kicker}</span>
          </p>
          <h2 className="display mt-5 text-[clamp(2rem,3.8vw,3.4rem)]">{title}</h2>
          {lead && <p className="prose-smp mt-6 text-[17px]">{lead}</p>}
        </Reveal>
        <Reveal delay={120} className="mt-12">
          {children}
        </Reveal>
      </div>
    </section>
  );
}

// ------------------------------------------------------------ who uses it, for what

const USES = [
  {
    who: "Teams that build Earth-observation AI",
    use: "Test before every release and after every retrain. Hand buyers a third-party report instead of a claim.",
    ask: "Will it still see the ships after the next retrain?",
  },
  {
    who: "Maritime and border surveillance",
    use: "Agencies such as Frontex, EMSA and SatCen act on automated detections. Know when the detector stops seeing, and tell a failing model from interference.",
    ask: "Is this a quiet sea, or a blind model?",
  },
  {
    who: "Ministries of defence and NATO",
    use: "Acceptance-test procured AI on your own imagery, on your premises, without internet.",
    ask: "Does the model we are buying hold up?",
  },
  {
    who: "Insurers and financial firms",
    use: "Satellite analytics drive claims and investment decisions. Know how far the model behind them can be trusted.",
    ask: "How far can we trust this number?",
  },
  {
    who: "Space operators preparing for the EU Space Act",
    use: "Evidence towards the robustness and cybersecurity requirements of the EU AI Act, NIS2 and the EU Space Act proposal.",
    ask: "What do we show the regulator?",
  },
  {
    who: "Auditors and procurement",
    use: "Ask for evidence of robustness, not a statement of it, in one format that puts competing models side by side.",
    ask: "Which of the two models should we buy?",
  },
];

function Uses() {
  return (
    <ul className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
      {USES.map((u) => (
        <li key={u.who} className="flex flex-col bg-ink-950 p-6">
          <p className="mono text-[12px] text-signal">&ldquo;{u.ask}&rdquo;</p>
          <p className="title mt-4 text-lg">{u.who}</p>
          <p className="mt-3 text-sm leading-relaxed text-fg-soft">{u.use}</p>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------ how an assessment works

/** Status of the crafted-noise step: built once both threat models have runs, in progress with one. */
function craftedStatus(model: StoryModel): { s: Status; label: string } {
  const has = (threat: ThreatModel) => model.data.runs.some((r) => r.kind === "perturbation" && r.threat_model === threat);
  const n = Number(has("transfer")) + Number(has("white_box"));
  if (n === 2) return { s: "built", label: "Crafted: built" };
  return n ? { s: "partial", label: "Crafted: in progress" } : { s: "next", label: "Crafted: next" };
}

const steps = (model: StoryModel): { n: string; title: string; body: string; status: { s: Status; label?: string }[] }[] => [
  {
    n: "01",
    title: "Connect",
    body: "Upload the weights, expose a blind API, or run SMP inside your network. You describe the input (mission, bands, units, chip size) and what the model returns.",
    status: [{ s: "preview" }],
  },
  {
    n: "02",
    title: "Baseline",
    body: "Your model on the untouched Copernicus product. Every later test is compared with this run, so no labels are needed.",
    status: [{ s: "built" }],
  },
  {
    n: "03",
    title: "Stress and attack",
    body: "The natural variation of the sensor first. Then noise crafted to make the model miss: without access to it, and with full access as the upper bound.",
    status: [
      { s: "built", label: "Natural: built" },
      craftedStatus(model),
    ],
  },
  {
    n: "04",
    title: "Report and re-test",
    body: "Grades, operating limits, before-and-after evidence and hardening advice, mapped to EU frameworks. Repeated for every new version of the model.",
    status: [
      { s: "built", label: "Report: built" },
      { s: "planned", label: "Re-test: planned" },
    ],
  },
];

const ACCESS = [
  {
    mode: "Upload weights",
    sees: "The full model (PyTorch or ONNX)",
    tests: "Every test, including the full-access upper bound.",
  },
  {
    mode: "Blind API",
    sees: "Images in, detections out",
    tests: "Natural stress and noise crafted on a stand-in model: the view of an outside adversary.",
  },
  {
    mode: "On-premises",
    sees: "Nothing leaves your network",
    tests: "Every test. Only the finished report is exported, if you choose to.",
  },
];

function HowItWorks({ model }: { model: StoryModel }) {
  return (
    <>
      <ol className="grid gap-px border border-line bg-line md:grid-cols-2 lg:grid-cols-4">
        {steps(model).map((s) => (
          <li key={s.n} className="flex flex-col bg-ink-950 p-6">
            <p className="mono text-[11px] text-signal">{s.n}</p>
            <p className="title mt-3 text-xl">{s.title}</p>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-fg-soft">{s.body}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {s.status.map((x) => (
                <Chip key={x.label ?? x.s} status={x.s} label={x.label} />
              ))}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-14 flex flex-wrap items-baseline justify-between gap-4">
        <p className="label">Three ways in · the less SMP sees, the closer the test is to a real adversary</p>
        <Link href="/connect" className="link mono text-[12px] text-fg-soft">
          See the connect mock-up
        </Link>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line-strong">
              <th className="label py-3 pr-6 font-normal">Mode</th>
              <th className="label py-3 pr-6 font-normal">What SMP sees</th>
              <th className="label py-3 font-normal">Tests possible</th>
            </tr>
          </thead>
          <tbody>
            {ACCESS.map((a) => (
              <tr key={a.mode} className="border-b border-line align-top">
                <td className="title py-4 pr-6 text-[15px]">{a.mode}</td>
                <td className="py-4 pr-6 text-fg-soft">{a.sees}</td>
                <td className="py-4 text-fg-soft">{a.tests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------ test catalogue

function Catalogue({ model }: { model: StoryModel }) {
  const stressRuns = model.data.runs.filter((r) => r.kind === "stress").length;
  const models = model.data.manifest.models.length;
  // crafted-noise rows follow the data: built once runs of that threat model exist
  const craftedRow = (threat: ThreatModel): { status: Status; note?: string } => {
    const n = model.data.runs.filter((r) => r.kind === "perturbation" && r.threat_model === threat).length;
    return n ? { status: "built", note: `${n} run${n === 1 ? "" : "s"} on real Sentinel-1 data` } : { status: "next" };
  };
  const transfer = craftedRow("transfer");
  const whiteBox = craftedRow("white_box");
  const rows: { test: string; asks: string; status: Status; note?: string }[] = [
    {
      test: "Natural stress: speckle, calibration gain, coarser resolution",
      asks: "Does the model hold as image quality varies from pass to pass?",
      status: "built",
      note: `${models} published models, ${stressRuns} runs on real Sentinel-1 data`,
    },
    {
      test: "Another date",
      asks: "Are detection counts stable over the same place on another pass?",
      status: "built",
      note: "Informational only: vessels move between passes",
    },
    {
      test: "Product integrity",
      asks: "Was the product altered between the Copernicus catalogue and the model?",
      status: "partial",
      note: "Verified against the catalogue for one product so far",
    },
    {
      test: "Crafted noise, no access to the model",
      asks: "Can an outsider make it miss, using only public models and imagery?",
      status: transfer.status,
      note: transfer.note ?? "Written back into the product format, so it would survive delivery",
    },
    {
      test: "Crafted noise, full access",
      asks: "What is the worst case if the weights leak?",
      status: whiteBox.status,
      note: whiteBox.note,
    },
    {
      test: "Re-test at every retrain",
      asks: "Is the new version weaker than the one before?",
      status: "planned",
    },
    {
      test: "Poisoning, backdoors, physical patterns, model extraction",
      asks: "Can the model be corrupted in training, or copied through its API?",
      status: "planned",
    },
    {
      test: "Defence layer",
      asks: "Can a miss be caught by a second source: Sentinel-2, or the history of the place?",
      status: "planned",
    },
  ];
  return (
    <>
      <div className="mb-5 flex flex-wrap gap-2">
        {(["built", "partial", "next", "planned"] as Status[]).map((s) => (
          <Chip key={s} status={s} />
        ))}
      </div>
      <ul className="border-t border-line-strong">
        {rows.map((r) => (
          <li key={r.test} className="grid gap-x-8 gap-y-2 border-b border-line py-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_11rem]">
            <p className="title text-[16px]">{r.test}</p>
            <div>
              <p className="text-sm text-fg-soft">{r.asks}</p>
              {r.note && <p className="mono mt-1.5 text-[11px] text-fg-mute">{r.note}</p>}
            </div>
            <div className="md:justify-self-end">
              <Chip status={r.status} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

// ------------------------------------------------------------ coverage of ESA data

const TASKS: { task: string; examples: string; measure: string; status: Status }[] = [
  { task: "Object detection", examples: "Vessels, aircraft, wind turbines, platforms", measure: "Objects that vanish or appear", status: "built" },
  { task: "Segmentation", examples: "Floods, oil spills, burned areas", measure: "Mask overlap (IoU), area change in km²", status: "next" },
  { task: "Classification", examples: "Land cover, crop types", measure: "Share of labels that flip, confidence drop", status: "planned" },
  { task: "Change detection", examples: "Damage, construction, deforestation", measure: "Missed and false changes", status: "planned" },
  { task: "Regression", examples: "Biomass, yield, soil moisture, gas concentration", measure: "Shift of the output in physical units", status: "planned" },
  { task: "Foundation models", examples: "Prithvi, SatlasPretrain, Clay", measure: "Shift of the embedding and its effect on the task", status: "planned" },
];

const SENSORS: { group: string; missions: string; stress: string; status: Status; label?: string }[] = [
  { group: "SAR (radar)", missions: "Sentinel-1 · Biomass · ROSE-L*", stress: "Speckle, gain, resolution; incidence angle, radio interference", status: "built", label: "Sentinel-1: in use" },
  { group: "Multispectral optical", missions: "Sentinel-2 · Sentinel-3 OLCI", stress: "Clouds and shadows, haze, sun angle, band misregistration, season", status: "next", label: "Sentinel-2: next" },
  { group: "Hyperspectral", missions: "FLEX · CHIME*", stress: "Noisy or missing bands, atmospheric-correction errors", status: "planned" },
  { group: "Thermal", missions: "Sentinel-3 SLSTR · LSTM*", stress: "Clouds, overpass time, emissivity errors", status: "planned" },
  { group: "Atmospheric composition", missions: "Sentinel-5P · Sentinel-4 · Sentinel-5 · CO2M*", stress: "Cloud cover, retrieval noise, surface reflectance", status: "planned" },
  { group: "Altimetry", missions: "Sentinel-3 SRAL · Sentinel-6 · CryoSat-2 · CRISTAL*", stress: "Waveform noise, mixed ice and water, orbit errors", status: "planned" },
  { group: "Passive microwave", missions: "SMOS · CIMR*", stress: "Radio interference, coarse resolution, land near the coast", status: "planned" },
  { group: "Lidar and cloud radar", missions: "EarthCARE · Aeolus archive", stress: "Solar background noise, attenuation in dense cloud", status: "planned" },
];

function Coverage() {
  return (
    <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div>
        <p className="label">Tasks · each brings its own measure</p>
        <ul className="mt-4 border-t border-line-strong">
          {TASKS.map((t) => (
            <li key={t.task} className="border-b border-line py-4">
              <div className="flex items-baseline justify-between gap-4">
                <span className="title text-[16px]">{t.task}</span>
                <Chip status={t.status} />
              </div>
              <p className="mt-1.5 text-sm text-fg-soft">{t.measure}</p>
              <p className="mono mt-1 text-[11px] text-fg-mute">{t.examples}</p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="label">Sensors · each brings its own natural stress tests</p>
        <ul className="mt-4 border-t border-line-strong">
          {SENSORS.map((s) => (
            <li key={s.group} className="border-b border-line py-4">
              <div className="flex items-baseline justify-between gap-4">
                <span className="title text-[16px]">{s.group}</span>
                <Chip status={s.status} label={s.label} />
              </div>
              <p className="mono mt-1.5 text-[11px] text-fg">{s.missions}</p>
              <p className="mt-1 text-sm text-fg-soft">{s.stress}</p>
            </li>
          ))}
        </ul>
        <p className="mono mt-4 text-[11px] text-fg-mute">
          * Copernicus expansion mission, not yet launched. Stress tests are prepared before launch, so a model can be
          graded on the first data.
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ roadmap

const ROADMAP = [
  {
    when: "Year 1",
    items: [
      "Crafted-noise tests on a wider sample: more chips, sites and stand-in models",
      "Checksum verified against the catalogue for every product",
      "Second task on Sentinel-1: floods and oil spills",
      "Sentinel-2 and a public robustness benchmark of popular models",
      "First pilot with an EO company, on their premises, without internet",
    ],
  },
  {
    when: "Years 2–3",
    items: [
      "The rest of Copernicus: Sentinel-3, -4, -5, -5P, -6",
      "Earth Explorers: SMOS, CryoSat-2, EarthCARE, Biomass, FLEX",
      "New threats: poisoning, backdoors, model extraction",
      "Defence layer: cross-checks between sensors and with the history of the place",
    ],
  },
  {
    when: "With each new mission",
    items: ["Copernicus expansion missions: CO2M, CRISTAL, CHIME, CIMR, LSTM, ROSE-L", "Stress tests ready before the first data"],
  },
  {
    when: "Years 4–5",
    items: [
      "Continuous control: every new model version re-tested and compared automatically",
      "Partnerships with ESA Φ-lab and INSAIT",
      "AI-specific techniques contributed to ESA's SPACE-SHIELD",
    ],
  },
];

function Roadmap() {
  return (
    <>
      <ol className="grid gap-px border border-line bg-line md:grid-cols-2 lg:grid-cols-4">
        {ROADMAP.map((r, i) => (
          <li key={r.when} className="bg-ink-950 p-6">
            <p className="flex items-center gap-3">
              <span className={`h-2 w-2 ${i === 0 ? "bg-signal" : "border border-fg-mute"}`} />
              <span className="title text-lg">{r.when}</span>
            </p>
            <ul className="mt-4 space-y-2.5">
              {r.items.map((it) => (
                <li key={it} className="flex gap-2.5 text-sm leading-relaxed text-fg-soft">
                  <span className="mt-[0.6em] h-px w-2.5 shrink-0 bg-fg-mute" />
                  {it}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="mono mt-4 text-[11px] text-fg-mute">
        Each step starts only when its condition is met, for example a published or customer model for a new sensor.
        The years are a plan, not a commitment.
      </p>
    </>
  );
}

// ------------------------------------------------------------ principles

const PRINCIPLES = [
  {
    title: "Copies, never live systems",
    body: "Open data and published models in the prototype; your own imagery in the product. Tests always run on copies of images.",
  },
  {
    title: "Real or simulated, always labelled",
    body: "Every result records where it came from. Anything simulated carries a visible badge.",
  },
  {
    title: "If the model holds, we say so",
    body: "The report states the limit and the evidence, not a scary headline. In the prototype one model lost detections to heavier speckle and the other lost none; both are shown as measured.",
  },
  {
    title: "Your model stays yours",
    body: "Planned for the product: isolation, encryption, an audit log and deletion after the test, plus customer vetting, because a red-teaming tool is dual-use.",
  },
];

function Principles() {
  return (
    <ul className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
      {PRINCIPLES.map((p) => (
        <li key={p.title} className="bg-ink-950 p-6">
          <p className="title text-[17px]">{p.title}</p>
          <p className="mt-3 text-sm leading-relaxed text-fg-soft">{p.body}</p>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------ page part

export function ProductSections({ model }: { model: StoryModel }) {
  return (
    <div className="relative z-10 bg-ink-950">
      <Section
        id="product"
        n="08"
        kicker="Who it is for"
        title={
          <>
            For the people who act on <span className="text-signal">what the model sees.</span>
          </>
        }
        lead="Anyone who depends on an AI model reading satellite imagery needs to know when it stops seeing. SMP answers that for the people who build these models, buy them, operate them and regulate them."
      >
        <Uses />
      </Section>

      <Section
        n="09"
        kicker="How an assessment works"
        title="Connect. Test. Report. Re-test."
        lead="The same four steps for every model, whether SMP gets the weights, only an API, or runs inside your network."
      >
        <HowItWorks model={model} />
      </Section>

      <Section
        n="10"
        kicker="The test catalogue"
        title="What SMP will test, and what runs today."
        lead="Every test uses one measure: the model on the changed image against the same model on the original. Natural variation and deliberate attack land on one scale, so a report can tell ordinary fragility from interference."
      >
        <Catalogue model={model} />
      </Section>

      <Section
        n="11"
        kicker="Coverage"
        title={
          <>
            Beyond ships: <span className="text-signal">the whole ESA fleet.</span>
          </>
        }
        lead="A new task works on every sensor, and a new sensor works for every task, so the effort grows as sensors plus tasks, not sensors times tasks. A sensor is added once a published or customer model exists for its data."
      >
        <Coverage />
      </Section>

      <Section n="12" kicker="Roadmap" title="From the prototype to continuous control.">
        <Roadmap />
      </Section>

      <Section n="13" kicker="Principles" title="How SMP treats your model and your results.">
        <Principles />
      </Section>

      <section className="border-t border-line">
        <Reveal className="mx-auto max-w-[1280px] px-5 py-24 text-center md:px-8 lg:py-32">
          <h2 className="display mx-auto max-w-3xl text-[clamp(2.1rem,4.6vw,4rem)]">
            Find the blind spots <span className="text-signal">first.</span>
          </h2>
          <p className="prose-smp mx-auto mt-6 max-w-xl text-[17px]">
            Look at what the prototype found on real Sentinel-1 data, or see how connecting a model will work.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/connect" className="btn btn-primary">
              Connect your model <Arrow />
            </Link>
            <Link href="/dashboard" className="btn">
              Explore the prototype results
            </Link>
            <Link href="/report" className="btn">
              Read the sample report
            </Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
