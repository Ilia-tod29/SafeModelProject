"""`python -m smp manifest build`."""
from __future__ import annotations

from pathlib import Path
from typing import Optional

import typer

from smp.manifest.build import build_manifest

app = typer.Typer(no_args_is_help=True, help="Index scenes, runs and model cards into manifest.json")


@app.callback()
def _root() -> None:
    """Index scenes, runs and model cards into manifest.json."""


@app.command()
def build(
    artifacts: Optional[Path] = typer.Option(None, help="Artifacts directory (default: SMP_ARTIFACTS_DIR)."),
    strict: bool = typer.Option(False, help="Exit with an error if any file fails validation."),
) -> None:
    """Scan scenes/*/scene.json and runs/*/run.json, validate them, write manifest.json."""
    res = build_manifest(artifacts)
    m = res.manifest
    typer.echo(f"manifest: {res.path}")
    typer.echo(f"  scenes: {len(m.scenes)}  runs: {len(m.runs)}  models: {len(m.models)} (from {res.cards_source})")
    typer.echo(f"  headline: {m.headline_run_id or '-'}  [{res.headline.basis}] {res.headline.note}")
    for mid in res.missing_cards:
        typer.echo(f"  WARNING: no model card for {mid!r} (add it to the smp.models registry or models.json)", err=True)
    for p in res.problems:
        typer.echo(f"  WARNING: {p}", err=True)
    if strict and (res.problems or res.missing_cards):
        raise typer.Exit(1)
