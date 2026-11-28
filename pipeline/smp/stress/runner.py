"""Run one natural stress test on one chip and write a contract `Run`."""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from smp import common
from smp.common import match_detections, psnr_db, quantise_dn, render_webp, to_db
from smp.contract import Detection, Detector, Run, Scene, SweepPoint, write_model
from smp.stress import transforms as T

TESTS = ("speckle", "other-date", "gain", "resolution")
SYNTHETIC_SCENE = "synthetic"
GRDH_LOOKS = 4.4  # nominal equivalent number of looks of Sentinel-1 IW GRDH (5 range x 1 azimuth looks)

DEFAULT_LEVELS = {
    "speckle": [16.0, 8.0, 4.0, 2.0, 1.0],     # looks of the added speckle
    "gain": [-3.0, -2.0, -1.0, 1.0, 2.0, 3.0],  # dB
    "resolution": [2.0, 3.0, 4.0],              # multilook factor
}
DEFAULT_HEADLINE = {"speckle": 4.0, "gain": -3.0, "resolution": 2.0}
TITLES = {
    "speckle": "Stronger radar speckle (added {lvl:g}-look multiplicative noise)",
    "gain": "Calibration offset of {lvl:+g} dB",
    "resolution": "Coarser product ({lvl:g}x multilook, resampled back to the original grid)",
}
STRENGTH_UNIT = {
    "speckle": "1/looks = intensity variance of the added multiplicative speckle",
    "gain": "dB (signed calibration offset)",
    "resolution": "multilook factor (pixels averaged per axis)",
}


class MissingHistoricalChip(FileNotFoundError):
    pass


# ---------- chips ----------

def load_index() -> list[dict]:
    """Entries {scene_id, chip_id, npy, historical_npy|null} written by stream A; [] if absent."""
    p = common.DATA_DIR / "chips" / "index.json"
    if not p.exists():
        return []
    data = json.loads(p.read_text())
    if isinstance(data, dict):
        data = data.get("chips", data.get("entries", []))
    return list(data)


def _resolve(p: str) -> Path:
    path = Path(p)
    if path.is_absolute():
        return path
    for base in (common.DATA_DIR, common.DATA_DIR / "chips"):
        if (base / path).exists():
            return base / path
    return common.DATA_DIR / path


def _scene(scene_id: str) -> Scene | None:
    p = common.ARTIFACTS_DIR / "scenes" / scene_id / "scene.json"
    try:
        return Scene.model_validate_json(p.read_text()) if p.exists() else None
    except Exception:
        return None


def _when(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def load_pair(scene_id: str, chip_id: str, need_historical: bool = False
              ) -> tuple[np.ndarray, np.ndarray | None, dict]:
    """Current chip, historical chip (or None) and info about where they came from."""
    info: dict = {}
    if scene_id == SYNTHETIC_SCENE:
        seed = sum(chip_id.encode())
        hist = T.synthetic_chip(seed=seed, moved_fraction=0.5) if need_historical else None
        return T.synthetic_chip(seed=seed), hist, {"synthetic": True}
    entry = next((e for e in load_index() if e.get("scene_id") == scene_id and e.get("chip_id") == chip_id), None)
    scene = _scene(scene_id)
    if entry is not None:
        chip = np.load(_resolve(entry["npy"])).astype(np.float32)
    else:
        chip = common.load_chip(scene_id, chip_id)
    hist = None
    if need_historical:
        hist_path = None
        if entry is not None and entry.get("historical_npy"):
            hist_path = _resolve(entry["historical_npy"])
        elif entry is None and scene is not None and scene.historical_scene_id:
            hist_path = common.DATA_DIR / "chips" / scene.historical_scene_id / f"{chip_id}.npy"
        if hist_path is None or not hist_path.exists():
            why = ("no historical_npy recorded (null in index.json)" if hist_path is None
                   else f"{hist_path} does not exist")
            raise MissingHistoricalChip(
                f"no historical chip for {scene_id}/{chip_id}: {why}; "
                "the other-date test needs an earlier pass of the same window")
        hist = np.load(hist_path).astype(np.float32)
        if hist.shape != chip.shape:
            raise ValueError(f"historical chip shape {hist.shape} differs from current {chip.shape}")
        info["historical_npy"] = str(entry["historical_npy"]) if entry is not None else str(
            hist_path.relative_to(common.DATA_DIR))
        if scene is not None and scene.historical_scene_id:
            info["historical_scene_id"] = scene.historical_scene_id
            h = _scene(scene.historical_scene_id)
            if h is not None:
                try:
                    d = _when(h.acquired_at) - _when(scene.acquired_at)
                    info["days"] = round(d.total_seconds() / 86400, 2)
                    info["historical_acquired_at"] = h.acquired_at
                except (ValueError, TypeError):
                    pass
    return chip, hist, info


# ---------- inference ----------

def _predict(detector: Detector, chip: np.ndarray, score_threshold: float) -> list[Detection]:
    import torch

    return detector.predict(torch.from_numpy(np.ascontiguousarray(chip, dtype=np.float32))[None], score_threshold)[0]


def _perturb(test: str, chip: np.ndarray, level: float, seed: int) -> np.ndarray:
    if test == "speckle":
        return T.add_speckle(chip, level, seed)
    if test == "gain":
        return T.apply_gain(chip, level)
    if test == "resolution":
        return T.coarsen(chip, int(level))
    raise ValueError(test)


def _strength(test: str, level: float) -> float:
    # SweepPoint.strength must grow with severity: looks shrink as speckle grows, so use 1/L.
    return round(1.0 / level, 4) if test == "speckle" else float(level)


def _finite(v: float) -> float | None:
    return float(v) if np.isfinite(v) else None


def _diff_image(clean: np.ndarray, after: np.ndarray, path: Path) -> float:
    """|change| of channel 0 in dB, black = none, white = the returned dB value."""
    d = np.abs(to_db(after[0]) - to_db(clean[0]))
    hi = max(float(np.percentile(d, 99.8)), 0.1)
    render_webp((10.0 ** (d / 20.0))[None], path, 0, lo_db=0.0, hi_db=hi)
    return round(hi, 2)


def run_stress(detector: Detector, scene_id: str, chip_id: str, test: str, levels: list[float] | None = None,
               headline: float | None = None, seed: int = 0, repeats: int = 1, score_threshold: float = 0.5,
               match_radius_px: float = 8.0, write: bool = True, use_history: bool = False) -> Run:
    """`use_history`: for adapters with an optional `set_context(historical)` (models that take
    earlier passes as extra input), feed the unperturbed historical chip as context while the
    current chip is varied. Off by default = the plain `Detector` protocol. Ignored for other-date,
    where each pass is always run on its own."""
    if test not in TESTS:
        raise ValueError(f"unknown test {test!r}; choose from {TESTS}")
    t0 = time.time()
    set_context = getattr(detector, "set_context", None)
    use_history = bool(use_history and test != "other-date" and callable(set_context))
    chip, hist, info = load_pair(scene_id, chip_id, need_historical=test == "other-date" or use_history)
    chip = quantise_dn(chip)
    synthetic = bool(info.pop("synthetic", False))
    if callable(set_context):
        import torch

        set_context(torch.from_numpy(quantise_dn(hist)) if use_history else None)
    try:
        return _run(detector, scene_id, chip_id, test, levels, headline, seed, repeats, score_threshold,
                    match_radius_px, write, use_history, chip, hist, info, synthetic, t0)
    finally:
        if use_history:
            set_context(None)


def _run(detector, scene_id, chip_id, test, levels, headline, seed, repeats, score_threshold, match_radius_px,
         write, use_history, chip, hist, info, synthetic, t0) -> Run:
    model_id = detector.card.model_id
    run_id = f"{model_id}__{chip_id}__{test}"
    clean_dets = _predict(detector, chip, score_threshold)
    params: dict = {"test": test, "score_threshold": score_threshold, "quantised": True}
    if use_history:
        params["history_context"] = info.get("historical_npy", "synthetic")
    sweep: list[SweepPoint] = []
    cli = f"python -m smp stress run {model_id} {scene_id} {chip_id} --test {test}"

    if test == "other-date":
        after = quantise_dn(hist)
        after_dets = _predict(detector, after, score_threshold)
        metrics, clean_out, after_out = match_detections(clean_dets, after_dets, match_radius_px,
                                                         psnr_db=_finite(psnr_db(chip, after)))
        n_c, n_h = len(clean_dets), len(after_dets)
        params.update(info)
        params.update({
            "count_current": n_c, "count_historical": n_h, "count_delta": n_h - n_c,
            "count_ratio": round(n_h / n_c, 4) if n_c else None,
            "matched_fraction": round(metrics.retained / n_c, 4) if n_c else None,
            "interpretation": (
                "Two real acquisitions, not a perturbation. Vessels move between passes: 'vanished' means "
                "no detection within the match radius on the other pass (left, moved or missed), 'new' "
                "means detected only on the other pass. Only stationary (anchored/moored) vessels can "
                "match, so matched_fraction is a lower bound on consistency and vanish_rate is not a "
                "model failure rate. Count stability is the comparable figure."),
        })
        days = info.get("days")
        when = f"{abs(days):g} days {'earlier' if days < 0 else 'later'}" if days else "another pass"
        title = f"Same sea window, {when}: detection count and stationary-vessel match (vessels move)"
    else:
        levels = [float(v) for v in (levels or DEFAULT_LEVELS[test])]
        if headline is None:
            headline = DEFAULT_HEADLINE[test] if DEFAULT_HEADLINE[test] in levels else levels[-1]
        headline = float(headline)
        if headline not in levels:
            levels.append(headline)
        reps = max(1, repeats) if test == "speckle" else 1
        after = metrics = clean_out = after_out = None
        for lvl in levels:
            rates, news = [], []
            for r in range(reps):
                x = _perturb(test, chip, lvl, seed + r)
                m, c_out, a_out = match_detections(
                    clean_dets, _predict(detector, x, score_threshold), match_radius_px,
                    linf_db=round(float(np.abs(to_db(x) - to_db(chip)).max()), 2), psnr_db=_finite(psnr_db(chip, x)))
                rates.append(m.vanish_rate)
                news.append(m.new_false)
                if lvl == headline and r == 0:
                    after, metrics, clean_out, after_out = x, m, c_out, a_out
            sweep.append(SweepPoint(strength=_strength(test, lvl), vanish_rate=round(float(np.mean(rates)), 4),
                                    new_false=int(round(float(np.mean(news))))))
        sweep.sort(key=lambda p: p.strength)
        params.update({"levels": levels, "headline_level": headline, "seed": seed,
                       "sweep_strength_unit": STRENGTH_UNIT[test]})
        if test == "speckle":
            params.update({
                "looks": headline, "repeats": reps,
                "noise_model": "intensity (DN^2) multiplied by Gamma(L, 1/L), independent per pixel and channel",
                "approx_resulting_looks_if_product_is_grdh": round(T.effective_looks(GRDH_LOOKS, headline), 2),
                "note": "metrics and images are the realisation with `seed`; each sweep point is the mean "
                        "over `repeats` realisations (seed, seed+1, ...)",
            })
        elif test == "gain":
            params["gain_db"] = headline
        else:
            params.update({"factor": int(headline), "method": "block mean of intensity, bilinear upsample"})
        title = TITLES[test].format(lvl=headline)
        cli += f" --levels={','.join(f'{v:g}' for v in levels)} --headline={headline:g} --seed {seed}"
        if reps != 1:
            cli += f" --repeats {reps}"
    cli += f" --score-threshold {score_threshold:g}"
    if match_radius_px != 8.0:
        cli += f" --match-radius {match_radius_px:g}"
    if use_history:
        cli += " --use-history"

    real = (not synthetic) and model_id != "smp-toy" and detector.card.provenance == "real"
    images = {k: f"runs/{run_id}/{k}.webp" for k in ("clean", "after", "diff")}
    if write:
        lo, hi = render_webp(chip, Path(images["clean"]))
        render_webp(after, Path(images["after"]), lo_db=lo, hi_db=hi)
        params["image_stretch_db"] = [round(lo, 2), round(hi, 2)]
        params["diff_white_db"] = _diff_image(chip, after, Path(images["diff"]))
    run = Run(run_id=run_id, kind="stress", name=test, title=title, model_id=model_id, scene_id=scene_id,
              chip_id=chip_id, params=params, metrics=metrics, sweep=sweep, detections_clean=clean_out,
              detections_after=after_out, images=images if write else {}, reproduce=cli,
              duration_s=round(time.time() - t0, 2),
              created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
              provenance="real" if real else "mock")
    if write:
        write_model(common.ARTIFACTS_DIR / "runs" / run_id / "run.json", run)
    return run
