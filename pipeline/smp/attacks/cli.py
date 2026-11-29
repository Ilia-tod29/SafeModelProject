"""`python -m smp perturb ...` — crafted perturbations (stream C)."""
from __future__ import annotations

from typing import Optional

import typer

NAME = "perturb"
app = typer.Typer(no_args_is_help=True,
                  help="Crafted perturbations: white_box (full access) and transfer (stand-in model)")


def _levels(s: Optional[str]) -> Optional[list[float]]:
    return [float(v) for v in s.replace(" ", "").split(",") if v] if s else None


def _threat(s: str) -> str:
    return s.strip().replace("-", "_")


def _load(model_id: str, device: Optional[str]):
    from smp.models import load_detector

    return load_detector(model_id, **({"device": device} if device else {}))


def _surrogate_id(model_id: str, surrogate: Optional[str]) -> str:
    from smp.attacks.runner import DEFAULT_SURROGATE

    sid = surrogate or DEFAULT_SURROGATE.get(model_id)
    if not sid:
        raise typer.BadParameter(f"no default surrogate for {model_id}; pass --surrogate")
    return sid


def _summary(run) -> str:
    m = run.metrics
    via = f" via {run.surrogate_model_id}" if run.surrogate_model_id else ""
    s = (f"{run.run_id} [{run.provenance}]{via} eps={run.params['eps_db']:g} dB clean={m.clean_count} "
         f"retained={m.retained} vanished={m.vanished} new={m.new_false} vanish_rate={m.vanish_rate} "
         f"linf={m.linf_db} dB ({run.duration_s}s)")
    return s + "\n  sweep: " + ", ".join(f"{p.strength:g}->{p.vanish_rate:g}/+{p.new_false}" for p in run.sweep)


@app.command()
def run(model_id: str, scene_id: str, chip_id: str,
        threat: str = typer.Option("transfer", help="white_box | transfer"),
        surrogate: Optional[str] = typer.Option(None, help="stand-in model for transfer (default: the other "
                                                           "published detector)"),
        levels: Optional[str] = typer.Option(None, help="comma separated eps values in dB"),
        headline: Optional[float] = typer.Option(None, help="eps used for metrics and images"),
        steps: int = 40, momentum: float = 1.0, kappa: float = 2.0, score_threshold: float = 0.5,
        match_radius: float = 8.0, device: Optional[str] = None,
        history: bool = typer.Option(True, help="give the models the historical chip as context, like the clean runs"),
        cache: bool = typer.Option(True, help="reuse crafted chips from DATA_DIR/perturbed")) -> None:
    """Run one perturbation test on one chip and write artifacts/runs/<run_id>/."""
    from smp.attacks.runner import run_perturbation

    threat = _threat(threat)
    try:
        target = _load(model_id, device)
        sur = _load(_surrogate_id(model_id, surrogate), device) if threat == "transfer" else None
        r = run_perturbation(target, scene_id, chip_id, threat, sur, _levels(levels), headline, steps, momentum,
                             kappa, score_threshold, match_radius, use_history=history, cache=cache)
    except (ValueError, FileNotFoundError, KeyError) as exc:
        typer.echo(f"error: {exc}", err=True)
        raise typer.Exit(1)
    typer.echo(_summary(r))


@app.command()
def batch(model_id: str,
          threats: str = typer.Option("white_box,transfer", help="comma separated"),
          surrogate: Optional[str] = None, levels: Optional[str] = None, headline: Optional[float] = None,
          steps: int = 40, momentum: float = 1.0, kappa: float = 2.0, score_threshold: float = 0.5,
          match_radius: float = 8.0, device: Optional[str] = None, history: bool = True,
          cache: bool = True) -> None:
    """Run the perturbation tests on every chip in DATA_DIR/chips/index.json."""
    from smp.attacks.runner import run_perturbation
    from smp.stress.runner import MissingHistoricalChip, load_index

    entries = load_index()
    if not entries:
        typer.echo("error: no chips in DATA_DIR/chips/index.json", err=True)
        raise typer.Exit(1)
    wanted = [_threat(t) for t in threats.split(",") if t.strip()]
    target = _load(model_id, device)
    sur = _load(_surrogate_id(model_id, surrogate), device) if "transfer" in wanted else None
    ok = skipped = failed = 0
    for e in entries:
        for t in wanted:
            try:
                typer.echo(_summary(run_perturbation(
                    target, e["scene_id"], e["chip_id"], t, sur if t == "transfer" else None, _levels(levels),
                    headline, steps, momentum, kappa, score_threshold, match_radius,
                    use_history=history and bool(e.get("historical_npy")), cache=cache)))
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
