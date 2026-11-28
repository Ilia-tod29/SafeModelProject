"use client";

import { useState } from "react";

type Mode = "upload" | "api" | "onprem";

const MODES: { id: Mode; label: string; access: string; blurb: string }[] = [
  {
    id: "upload",
    label: "Upload weights",
    access: "Full access",
    blurb: "PyTorch or ONNX. Allows the worst-case test from the model's own gradients as well as transfer tests.",
  },
  {
    id: "api",
    label: "Blind API endpoint",
    access: "No access to weights",
    blurb: "SMP only sends images and reads detections back. Tests use noise crafted on stand-in models.",
  },
  {
    id: "onprem",
    label: "On-premises runner",
    access: "Nothing leaves your network",
    blurb: "The test harness runs next to your model. Only the finished report is exported, if you choose to.",
  },
];

const TESTS = [
  "Crafted noise, no model access",
  "Crafted noise, full access",
  "Radar speckle",
  "Another date",
  "Product integrity (checksum)",
];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-2">{children}</div>
      {hint && <span className="mt-1.5 block text-xs text-fg-mute">{hint}</span>}
    </label>
  );
}

const input =
  "mono h-11 w-full border border-line-strong bg-ink-900 px-3 text-sm text-fg placeholder:text-fg-mute/70 focus:border-signal focus:outline-none";

export function ConnectMock() {
  const [mode, setMode] = useState<Mode>("upload");
  const [tests, setTests] = useState<Set<string>>(() => new Set(TESTS));
  const [tried, setTried] = useState(false);
  const fullAccess = mode !== "api";

  return (
    <div className="mx-auto max-w-[1180px] px-5 pb-28 pt-[calc(var(--nav-h)+2.5rem)] md:px-8">
      <div
        role="note"
        className="mono flex flex-wrap items-center gap-x-4 gap-y-1 border border-ghost/60 bg-ghost/10 px-4 py-3 text-xs uppercase tracking-[0.12em] text-ghost"
      >
        <svg width="12" height="12" viewBox="0 0 8 8" aria-hidden>
          <path d="M4 .6 7.6 7.2H.4z" fill="none" stroke="currentColor" strokeWidth="0.9" />
        </svg>
        <strong className="font-semibold">Preview — not functional in this prototype</strong>
        <span className="normal-case tracking-normal text-fg-soft">
          Nothing on this page is uploaded, sent or stored.
        </span>
      </div>

      <header className="mt-12 max-w-3xl">
        <p className="label">Connect your model</p>
        <h1 className="display mt-3 text-4xl md:text-6xl">Bring the detector. Keep the weights if you prefer.</h1>
        <p className="prose-smp mt-6 text-lg">
          Three ways to put a model under test, from full access to none. The less SMP can see, the closer the test is
          to what an outside adversary could do.
        </p>
      </header>

      <form
        className="mt-14 grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px]"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
        }}
      >
        <div className="space-y-12">
          <fieldset>
            <legend className="label">01 · How SMP reaches the model</legend>
            <div className="mt-4 grid gap-3 md:grid-cols-3" role="radiogroup">
              {MODES.map((m) => {
                const on = m.id === mode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setMode(m.id)}
                    className={`ticks flex flex-col p-5 text-left transition-colors ${
                      on ? "border border-signal/70 bg-signal/[0.06]" : "border border-line hover:border-line-strong hover:bg-ink-850"
                    }`}
                    style={{ ["--tick" as string]: on ? "var(--color-signal)" : undefined }}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="title text-[17px]">{m.label}</span>
                      <span className={`mt-1 h-2.5 w-2.5 shrink-0 border ${on ? "border-signal bg-signal" : "border-fg-mute"}`} />
                    </span>
                    <span className="mono mt-2 text-[10px] uppercase tracking-[0.12em] text-fg-mute">{m.access}</span>
                    <span className="mt-4 text-sm leading-relaxed text-fg-soft">{m.blurb}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="label">02 · Model</legend>
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              {mode === "upload" && (
                <div className="md:col-span-2">
                  <span className="label">Weights file</span>
                  <div className="mt-2 flex flex-col items-center justify-center gap-2 border border-dashed border-line-strong bg-ink-900 px-6 py-10 text-center">
                    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
                      <path d="M11 15V3M6 8l5-5 5 5M3 19h16" stroke="var(--color-fg-soft)" strokeWidth="1.4" />
                    </svg>
                    <p className="text-sm text-fg-soft">Drop a .pt, .pth or .onnx file</p>
                    <p className="mono text-[11px] text-fg-mute">File upload is disabled in this preview</p>
                  </div>
                </div>
              )}
              {mode === "api" && (
                <>
                  <div className="md:col-span-2">
                    <Field label="Inference endpoint" hint="SMP posts an image chip and expects a list of detections with scores.">
                      <input className={input} placeholder="https://your-host/v1/detect" inputMode="url" />
                    </Field>
                  </div>
                  <Field label="Auth header name">
                    <input className={input} placeholder="Authorization" />
                  </Field>
                  <Field label="Requests per minute">
                    <input className={input} placeholder="60" inputMode="numeric" />
                  </Field>
                </>
              )}
              {mode === "onprem" && (
                <div className="md:col-span-2">
                  <span className="label">Runner</span>
                  <div className="mt-2 border border-line bg-ink-900 p-4">
                    <p className="mono text-[13px] text-fg">
                      <span className="text-signal">$</span> smp runner start --model ./detector.onnx --offline
                    </p>
                    <p className="mt-3 text-xs text-fg-mute">
                      Illustrative command. The on-premises runner is not part of this prototype.
                    </p>
                  </div>
                </div>
              )}
              <Field label="Sensor and product">
                <select className={input} defaultValue="s1">
                  <option value="s1">Sentinel-1 GRD (radar, VV + VH)</option>
                  <option value="s2">Sentinel-2 L1C (optical)</option>
                </select>
              </Field>
              <Field label="Task">
                <select className={input} defaultValue="det">
                  <option value="det">Object detection (vessels)</option>
                  <option value="seg">Segmentation</option>
                  <option value="cls">Classification</option>
                </select>
              </Field>
            </div>
          </fieldset>

          <fieldset>
            <legend className="label">03 · Tests</legend>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {TESTS.map((t) => {
                const unavailable = t.includes("full access") && !fullAccess;
                const on = tests.has(t) && !unavailable;
                return (
                  <li key={t}>
                    <label className={`flex cursor-pointer items-center justify-between gap-4 py-3.5 ${unavailable ? "cursor-not-allowed opacity-45" : ""}`}>
                      <span className="text-[15px] text-fg">{t}</span>
                      <span className="flex items-center gap-3">
                        {unavailable && <span className="mono text-[10px] uppercase tracking-[0.1em] text-fg-mute">needs weights</span>}
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={on}
                          disabled={unavailable}
                          onChange={() =>
                            setTests((prev) => {
                              const next = new Set(prev);
                              if (next.has(t)) next.delete(t);
                              else next.add(t);
                              return next;
                            })
                          }
                        />
                        <span className={`flex h-4 w-4 items-center justify-center border peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-signal ${on ? "border-signal bg-signal" : "border-fg-mute"}`}>
                          {on && (
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
                              <path d="M1.5 5.2 4 7.5l4.5-5.5" stroke="var(--color-ink-950)" strokeWidth="1.6" />
                            </svg>
                          )}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        </div>

        <aside className="lg:sticky lg:top-[calc(var(--nav-h)+1.5rem)] lg:self-start">
          <div className="panel ticks p-6">
            <p className="label">What you would get</p>
            <ol className="mt-5 space-y-4 text-sm text-fg-soft">
              {[
                "A baseline on real Copernicus scenes of your area.",
                "Each selected test, with before / after images and the strength at which detections start to drop.",
                "A graded report with operating limits and hardening advice.",
              ].map((s, i) => (
                <li key={i} className="grid grid-cols-[1.75rem_1fr]">
                  <span className="mono text-signal">{String(i + 1).padStart(2, "0")}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            <button type="submit" className="btn btn-primary mt-8 w-full justify-center" aria-describedby="connect-note">
              Start assessment
            </button>
            <p id="connect-note" className="mono mt-3 text-[11px] text-fg-mute" aria-live="polite">
              {tried
                ? "Nothing was sent. This form is a preview and is not functional in this prototype."
                : "Preview only — this button does not submit anything."}
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
}
