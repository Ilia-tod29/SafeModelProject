"""`python -m smp model ...` (stream B)."""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import typer

from smp.contract import ARTIFACTS_DIR, DATA_DIR, Detection, Run, Scene, run_path, scene_path, write_model

NAME = "model"
app = typer.Typer(no_args_is_help=True, help="Model adapters: clean baseline runs")


def _chip_geo(scene_id: str, chip_id: str) -> tuple[Optional[Scene], Optional[list[float]], Optional[str]]:
    """(scene, chip bounds [w,s,e,n], historical npy path relative to DATA_DIR) from scene.json,
    falling back to DATA_DIR/chips/index.json for what it can provide."""
    scene, bounds, hist = None, None, None
    # artifacts scene.json first, then stream A's copy next to the chips
    sp = next((p for p in (scene_path(scene_id), DATA_DIR / "chips" / scene_id / "scene.json") if p.exists()), None)
    if sp is not None:
        scene = Scene.model_validate_json(sp.read_text())
        for c in scene.chips:
            if c.chip_id == chip_id:
                bounds = c.bounds_lonlat
        if scene.historical_scene_id:
            hist = f"chips/{scene.historical_scene_id}/{chip_id}.npy"
    idx = DATA_DIR / "chips" / "index.json"
    if idx.exists():
        try:
            entries = json.loads(idx.read_text())
            entries = entries.get("chips", entries) if isinstance(entries, dict) else entries
            for e in entries if isinstance(entries, list) else []:
                if isinstance(e, dict) and e.get("chip_id") == chip_id and e.get("scene_id", scene_id) == scene_id:
                    bounds = bounds or e.get("bounds_lonlat")
                    hist = e.get("historical_npy") or hist
        except (ValueError, AttributeError):
            pass
    return scene, bounds, hist


def _chip_affine(scene_id: str, chip_id: str) -> Optional[dict]:
    """Stream A's per-chip affine fit (DATA_DIR/chips/<scene_id>/geo.json):
    {"lon": [c, per_x, per_y], "lat": [c, per_x, per_y]}. Chips are in radar geometry."""
    try:
        aff = json.loads((DATA_DIR / "chips" / scene_id / "geo.json").read_text())["chips"][chip_id]["affine"]
        return aff if len(aff["lon"]) == 3 and len(aff["lat"]) == 3 else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _georef(dets: list[Detection], bounds: Optional[list[float]], width: int, height: int,
            affine: Optional[dict] = None) -> list[Detection]:
    """Chip pixel -> lon/lat with the affine fit when available; otherwise linear interpolation
    inside the chip's lon/lat bounding box (x east, y south), which is only approximate when
    the chip is in native GRD (radar) geometry."""
    if affine:
        lo, la = affine["lon"], affine["lat"]
        return [d.model_copy(update={"lon": lo[0] + lo[1] * d.x + lo[2] * d.y,
                                     "lat": la[0] + la[1] * d.x + la[2] * d.y}) for d in dets]
    if not bounds:
        return dets
    w, s, e, n = bounds
    return [d.model_copy(update={"lon": w + d.x / width * (e - w), "lat": n - d.y / height * (n - s)}) for d in dets]


@app.command()
def predict(model_id: str, scene_id: str, chip_id: str,
            threshold: float = typer.Option(0.5, help="score threshold"),
            historical: bool = typer.Option(True, help="use the historical pass of the same window if available"),
            device: Optional[str] = typer.Option(None, help="mps | cpu (default: auto)")) -> None:
    """Run a model on one chip and write the `clean` baseline run."""
    import numpy as np
    import torch

    from smp.common import load_chip, render_webp
    from smp.models import load_detector

    t0 = time.time()
    chip = load_chip(scene_id, chip_id)
    scene, bounds, hist_rel = _chip_geo(scene_id, chip_id)
    det = load_detector(model_id, **({"device": device} if device else {}))
    params: dict = {"score_threshold": threshold, "device": det.device, "historical": None}
    if historical and hist_rel and hasattr(det, "set_context") and (DATA_DIR / hist_rel).exists():
        det.set_context(torch.from_numpy(np.load(DATA_DIR / hist_rel).astype(np.float32)))
        params["historical"] = hist_rel
    t1 = time.time()
    dets = det.predict(torch.from_numpy(chip)[None], threshold)[0]
    params["inference_s"] = round(time.time() - t1, 3)
    affine = _chip_affine(scene_id, chip_id)
    dets = _georef(dets, bounds, chip.shape[-1], chip.shape[-2], affine)
    params["georeference"] = "affine" if affine else "bounds" if bounds else None
    if not params["georeference"]:
        typer.echo("warning: no chip bounds found (scene.json / index.json); lon/lat left at 0.0", err=True)

    run_id = f"{model_id}__{chip_id}__clean"
    img_rel = f"runs/{run_id}/clean.webp"
    render_webp(chip, Path(img_rel))
    cmd = f"python -m smp model predict {model_id} {scene_id} {chip_id} --threshold {threshold}"
    if not historical:
        cmd += " --no-historical"
    run = Run(run_id=run_id, kind="clean", name="clean", title="Clean baseline", model_id=model_id,
              scene_id=scene_id, chip_id=chip_id, params=params, detections_clean=dets,
              images={"clean": img_rel}, reproduce=cmd, duration_s=round(time.time() - t0, 3),
              created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
              # The detections are always computed; the run is only "real" if the scene is.
              provenance=scene.provenance if scene else "real")
    write_model(run_path(run_id), run)
    scores = [d.score for d in dets]
    typer.echo(f"{run_id}: {len(dets)} detections"
               + (f", scores {min(scores):.3f}..{max(scores):.3f}" if scores else "")
               + f" -> {run_path(run_id).relative_to(ARTIFACTS_DIR.parent)}")


@app.command()
def card(model_id: str) -> None:
    """Print the ModelCard as JSON (for the manifest)."""
    from smp.models import load_detector

    typer.echo(load_detector(model_id).card.model_dump_json(indent=2))
