"""`python -m smp stress ...` — natural stress tests (stream D)."""
from __future__ import annotations

from typing import Optional

import typer

app = typer.Typer(no_args_is_help=True, help="Natural stress tests: speckle, other-date, gain, resolution")


def _levels(s: Optional[str]) -> Optional[list[float]]:
    return [float(v) for v in s.replace(" ", "").split(",") if v] if s else None


def _load(model_id: str, device: Optional[str]):
    from smp.models import load_detector

    return load_detector(model_id, **({"device": device} if device else {}))


def _summary(run) -> str:
    m = run.metrics
    s = (f"{run.run_id} [{run.provenance}] clean={m.clean_count} retained={m.retained} vanished={m.vanished} "
         f"new={m.new_false} vanish_rate={m.vanish_rate} ({run.duration_s}s)")
    if run.sweep:
        s += "\n  sweep: " + ", ".join(f"{p.strength:g}->{p.vanish_rate:g}/+{p.new_false}" for p in run.sweep)
    return s


@app.command()
def run(model_id: str, scene_id: str = typer.Argument(..., help='scene id, or "synthetic" for a generated chip'),
        chip_id: str = typer.Argument(...),
        test: str = typer.Option("speckle", help="speckle | other-date | gain | resolution"),
        levels: Optional[str] = typer.Option(None, help="comma separated: looks / dB / multilook factors; "
                                                        "write --levels=-3,3 for negative values"),
        headline: Optional[float] = typer.Option(None, help="level used for metrics and images"),
        seed: int = 0, repeats: int = typer.Option(1, help="speckle realisations averaged per sweep point"),
        score_threshold: float = 0.5, match_radius: float = 8.0, device: Optional[str] = None,
        use_history: bool = typer.Option(False, help="give the adapter the historical chip as context "
                                                     "(only adapters with set_context)")) -> None:
    """Run one stress test on one chip and write artifacts/runs/<run_id>/."""
    from smp.stress.runner import run_stress

    try:
        r = run_stress(_load(model_id, device), scene_id, chip_id, test, _levels(levels), headline, seed, repeats,
                       score_threshold, match_radius, use_history=use_history)
    except (ValueError, FileNotFoundError, KeyError) as exc:  # MissingHistoricalChip is a FileNotFoundError
        typer.echo(f"error: {exc}", err=True)
        raise typer.Exit(1)
    typer.echo(_summary(r))


@app.command()
def batch(model_id: str,
          tests: str = typer.Option("speckle,other-date,gain,resolution", help="comma separated"),
          seed: int = 0, repeats: int = 1, score_threshold: float = 0.5, match_radius: float = 8.0,
          device: Optional[str] = None, use_history: bool = False) -> None:
    """Run the stress tests on every chip in DATA_DIR/chips/index.json."""
    from smp.stress.runner import MissingHistoricalChip, load_index, run_stress

    entries = load_index()
    if not entries:
        typer.echo("error: no chips in DATA_DIR/chips/index.json", err=True)
        raise typer.Exit(1)
    det = _load(model_id, device)
    ok = skipped = failed = 0
    for e in entries:
        for t in [t for t in tests.replace(" ", "").split(",") if t]:
            try:
                typer.echo(_summary(run_stress(
                    det, e["scene_id"], e["chip_id"], t, seed=seed, repeats=repeats, score_threshold=score_threshold,
                    match_radius_px=match_radius, use_history=use_history and bool(e.get("historical_npy")))))
                ok += 1
            except MissingHistoricalChip as exc:
                typer.echo(f"skip {e.get('chip_id')} {t}: {exc}")
                skipped += 1
            except Exception as exc:  # keep the batch going, report at the end
                typer.echo(f"FAILED {e.get('chip_id')} {t}: {type(exc).__name__}: {exc}", err=True)
                failed += 1
    typer.echo(f"done: {ok} runs written, {skipped} skipped, {failed} failed")
    if failed:
        raise typer.Exit(1)
