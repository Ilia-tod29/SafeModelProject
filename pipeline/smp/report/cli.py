"""`python -m smp report build`."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import typer

from smp.manifest.build import REPORT_REL, artifacts_dir
from smp.report.build import Report, build_report
from smp.report.pdf import html_to_pdf
from smp.report.render import render_html

app = typer.Typer(no_args_is_help=True, help="Build the assurance report from the artifacts")


@app.callback()
def _root() -> None:
    """Build the assurance report from the artifacts."""


@dataclass
class Written:
    report: Report
    json_path: Path
    html_path: Path
    pdf_path: Optional[Path]
    pdf_how: str
    annotated_runs: int


def annotate_runs(root: Path, run_atlas: dict[str, list[str]]) -> int:
    """Write the verified ATLAS ids into each run.json (`atlas_techniques` is owned by this stream)."""
    changed = 0
    for run_id, ids in run_atlas.items():
        path = root / "runs" / run_id / "run.json"
        raw = json.loads(path.read_text())
        if raw.get("atlas_techniques", []) != ids:
            raw["atlas_techniques"] = ids
            path.write_text(json.dumps(raw, indent=2))
            changed += 1
    return changed


def write_report(root: Optional[Path | str] = None, model_id: Optional[str] = None, pdf: bool = True,
                 annotate: bool = True) -> Written:
    root = artifacts_dir(root)
    report = build_report(root, model_id=model_id)
    out = root / "report"
    out.mkdir(parents=True, exist_ok=True)
    json_path, html_path, pdf_path = out / "report.json", out / "report.html", out / "report.pdf"
    json_path.write_text(json.dumps(report.data, indent=2, ensure_ascii=False))
    html_path.write_text(render_html(report), encoding="utf-8")
    ok, how = html_to_pdf(html_path, pdf_path) if pdf else (False, "skipped (--no-pdf)")
    changed = annotate_runs(root, report.run_atlas) if annotate else 0
    # Keep an existing manifest pointing at the report.
    manifest = root / "manifest.json"
    if manifest.exists():
        raw = json.loads(manifest.read_text())
        if raw.get("report") != REPORT_REL:
            raw["report"] = REPORT_REL
            manifest.write_text(json.dumps(raw, indent=2))
    return Written(report, json_path, html_path, pdf_path if ok else None, how, changed)


@app.command()
def build(
    artifacts: Optional[Path] = typer.Option(None, help="Artifacts directory (default: SMP_ARTIFACTS_DIR)."),
    model: Optional[str] = typer.Option(None, help="Model to report on (default: the model of the headline run)."),
    pdf: bool = typer.Option(True, help="Also write report.pdf with a headless browser."),
    annotate_runs_: bool = typer.Option(True, "--annotate-runs/--no-annotate-runs",
                                        help="Write verified ATLAS ids into each run.json."),
) -> None:
    """Write report/report.json, report.html and report.pdf."""
    w = write_report(artifacts, model_id=model, pdf=pdf, annotate=annotate_runs_)
    d = w.report.data
    typer.echo(f"provenance: {d['provenance']}" + ("  (SIMULATED DATA banner applied)" if d["provenance"] != "real" else ""))
    typer.echo(f"headline:   {d['headline']['sentence']}")
    for s in d["scores"]:
        typer.echo(f"  {s['grade']}  {s['test']:<11} {s['summary']}")
    typer.echo(f"json: {w.json_path}")
    typer.echo(f"html: {w.html_path}")
    typer.echo(f"pdf:  {w.pdf_path} ({w.pdf_how})" if w.pdf_path else f"pdf:  not written: {w.pdf_how}")
    if w.annotated_runs:
        typer.echo(f"atlas ids written into {w.annotated_runs} run.json file(s)")
    for p in w.report.context["problems"]:
        typer.echo(f"WARNING: {p}", err=True)
