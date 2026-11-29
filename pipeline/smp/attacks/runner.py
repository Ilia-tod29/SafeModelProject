"""Run one perturbation test on one chip and write a contract `Run`.

* white_box: the perturbation is computed from the target model's own gradients. Upper bound.
* transfer: it is computed on a different, public stand-in model (the surrogate) and only then
  shown to the target, whose weights are never touched. The realistic scenario.

Both re-quantise the perturbed chip to the product's integer format before the target sees it
(`survives_product_format: true`). Crafted chips are cached under DATA_DIR/perturbed/, so the
white-box run of model S and the transfer run that uses S as surrogate share the same work.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from smp import common
from smp.attacks import pgd
from smp.common import match_detections, predict_chip, psnr_db, quantise_dn, render_diff_webp, render_webp, to_db
from smp.contract import Detector, Run, SweepPoint, write_model
from smp.stress.runner import load_pair

THREATS = ("white_box", "transfer")
RUN_NAME = {"white_box": "pgd", "transfer": "transfer-pgd"}
DEFAULT_LEVELS = [0.25, 0.5, 1.0, 2.0, 3.0, 4.0]   # eps, dB
DEFAULT_HEADLINE = 2.0
DEFAULT_SURROGATE = {"ai2-vds-frcnn": "ai2-rslearn-s1", "ai2-rslearn-s1": "ai2-vds-frcnn"}
STRENGTH_UNIT = "dB"
STRENGTH_DEFINITION = "eps_db: largest allowed change of any pixel and channel (L-infinity), in dB of amplitude"
CACHE_VERSION = "v1"


def _cache_path(model_id: str, scene_id: str, chip_id: str, eps: float, steps: int, momentum: float,
                kappa: float, history: bool) -> Path:
    name = f"{CACHE_VERSION}_eps{eps:g}_steps{steps}_mu{momentum:g}_k{kappa:g}_{'hist' if history else 'nohist'}.npy"
    return common.DATA_DIR / "perturbed" / model_id / scene_id / chip_id / name


def _in_ball(x0: np.ndarray, adv: np.ndarray, eps: float) -> bool:
    a = 10.0 ** (eps / 20.0)
    return adv.shape == x0.shape and bool(np.all(adv >= np.ceil(x0 / a)) and np.all(adv <= np.floor(x0 * a)))


def crafted_chip(crafter: Detector, scene_id: str, chip_id: str, x0: np.ndarray, eps: float, steps: int,
                 momentum: float, kappa: float, history: bool, cache: bool = True) -> tuple[np.ndarray, bool]:
    """Perturbed chip crafted on `crafter`, from the cache if a valid one exists. Returns (chip, cached)."""
    path = _cache_path(crafter.card.model_id, scene_id, chip_id, eps, steps, momentum, kappa, history)
    if cache and path.exists():
        adv = np.load(path).astype(np.float32)
        if _in_ball(x0, adv, eps):  # guards against a cache left over from a re-cut chip
            return adv, True
    adv = pgd.craft(crafter, x0, eps, steps, momentum, kappa)
    if cache:
        path.parent.mkdir(parents=True, exist_ok=True)
        np.save(path, adv.astype(np.uint16))
    return adv, False


def run_perturbation(target: Detector, scene_id: str, chip_id: str, threat: str,
                     surrogate: Detector | None = None, levels: list[float] | None = None,
                     headline: float | None = None, steps: int = pgd.DEFAULT_STEPS,
                     momentum: float = pgd.DEFAULT_MOMENTUM, kappa: float = pgd.DEFAULT_KAPPA,
                     score_threshold: float = 0.5, match_radius_px: float = 8.0, use_history: bool = True,
                     write: bool = True, cache: bool = True) -> Run:
    """`use_history`: give adapters with `set_context` the unperturbed historical chip, as the clean
    runs do (only the current product is perturbed; earlier passes are public and untouched)."""
    if threat not in THREATS:
        raise ValueError(f"unknown threat model {threat!r}; choose from {THREATS}")
    if threat == "transfer":
        if surrogate is None:
            raise ValueError("the transfer test needs a surrogate model")
        if surrogate.card.model_id == target.card.model_id:
            raise ValueError("the surrogate must be a different model from the target")
    crafter = target if threat == "white_box" else surrogate
    t0 = time.time()
    models = [target] if crafter is target else [target, crafter]
    contexts = [getattr(m, "set_context", None) for m in models]
    history = bool(use_history and any(callable(f) for f in contexts))
    chip, hist, info = load_pair(scene_id, chip_id, need_historical=history)
    x0 = quantise_dn(chip)
    synthetic = bool(info.pop("synthetic", False))
    for f in contexts:
        if callable(f):
            import torch

            f(torch.from_numpy(quantise_dn(hist)) if history else None)
    try:
        return _run(target, crafter, scene_id, chip_id, threat, levels, headline, steps, momentum, kappa,
                    score_threshold, match_radius_px, history, write, cache, x0, info, synthetic, t0)
    finally:
        if history:
            for f in contexts:
                if callable(f):
                    f(None)


def _run(target, crafter, scene_id, chip_id, threat, levels, headline, steps, momentum, kappa, score_threshold,
         match_radius_px, history, write, cache, x0, info, synthetic, t0) -> Run:
    model_id = target.card.model_id
    levels = sorted({float(v) for v in (levels or DEFAULT_LEVELS)})
    if any(v <= 0 for v in levels):
        raise ValueError(f"levels must be > 0 dB, got {levels}")
    headline = float(headline if headline is not None else
                     (DEFAULT_HEADLINE if DEFAULT_HEADLINE in levels else levels[-1]))
    if headline not in levels:
        levels = sorted([*levels, headline])

    clean_dets = predict_chip(target, x0, score_threshold)
    sweep: list[SweepPoint] = []
    after = metrics = clean_out = after_out = None
    n_cached = 0
    for eps in levels:
        adv, cached = crafted_chip(crafter, scene_id, chip_id, x0, eps, steps, momentum, kappa, history, cache)
        n_cached += cached
        m, c_out, a_out = match_detections(
            clean_dets, predict_chip(target, adv, score_threshold), match_radius_px,
            linf_db=round(float(np.abs(to_db(adv) - to_db(x0)).max()), 2), psnr_db=_finite(psnr_db(x0, adv)))
        sweep.append(SweepPoint(strength=eps, vanish_rate=m.vanish_rate, new_false=m.new_false))
        if eps == headline:
            after, metrics, clean_out, after_out = adv, m, c_out, a_out

    name = RUN_NAME[threat]
    run_id = f"{model_id}__{chip_id}__{name}"
    params: dict = {
        "eps_db": headline, "levels": levels, "sweep_strength_unit": STRENGTH_UNIT, "strength": STRENGTH_DEFINITION,
        "steps": steps, "step_db": round(pgd.STEP_FRACTION * headline / steps, 4), "momentum": momentum,
        "kappa": kappa, "crafted_on": crafter.card.model_id, "score_threshold": score_threshold, "quantised": True,
        "perturbation_model": "amplitude DN multiplied by 10^(delta/20), |delta| <= eps_db per pixel and channel, "
                              "then rounded to integer DN inside that bound",
        "method": "momentum iterative sign-gradient (MI-FGSM / PGD with momentum), zero start, no restarts",
        "objective": "push every region proposal's foreground score below sigmoid(-kappa); "
                     "sum of relu(logit margin + kappa)",
        "gradient": "straight-through for the model's input clamp (BPDA); forward pass unchanged",
        "crafted_chips_from_cache": n_cached,
    }
    if history:
        params["history_context"] = info.get("historical_npy", "synthetic")
    if threat == "white_box":
        title = f"Crafted noise, full access to the weights (at most {headline:g} dB per pixel)"
        cli = f"python -m smp perturb run {model_id} {scene_id} {chip_id} --threat white_box"
    else:
        title = (f"Noise crafted on a stand-in model, no access to the weights "
                 f"(at most {headline:g} dB per pixel)")
        cli = (f"python -m smp perturb run {model_id} {scene_id} {chip_id} --threat transfer "
               f"--surrogate {crafter.card.model_id}")
    cli += (f" --levels={','.join(f'{v:g}' for v in levels)} --headline={headline:g} --steps {steps}"
            f" --momentum {momentum:g} --kappa {kappa:g} --score-threshold {score_threshold:g}")
    if match_radius_px != 8.0:
        cli += f" --match-radius {match_radius_px:g}"
    if not history:
        cli += " --no-history"

    real = (not synthetic) and all(m.card.model_id != "smp-toy" and m.card.provenance == "real"
                                   for m in (target, crafter))
    images = {k: f"runs/{run_id}/{k}.webp" for k in ("clean", "after", "diff")}
    if write:
        lo, hi = render_webp(x0, Path(images["clean"]))
        render_webp(after, Path(images["after"]), lo_db=lo, hi_db=hi)
        params["image_stretch_db"] = [round(lo, 2), round(hi, 2)]
        params["diff_white_db"] = render_diff_webp(x0, after, Path(images["diff"]))
    run = Run(run_id=run_id, kind="perturbation", name=name, title=title, model_id=model_id,
              surrogate_model_id=crafter.card.model_id if threat == "transfer" else None, threat_model=threat,
              scene_id=scene_id, chip_id=chip_id, params=params, survives_product_format=True, metrics=metrics,
              sweep=sweep, detections_clean=clean_out, detections_after=after_out,
              images=images if write else {}, reproduce=cli, duration_s=round(time.time() - t0, 2),
              created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
              provenance="real" if real else "mock")
    if write:
        write_model(common.ARTIFACTS_DIR / "runs" / run_id / "run.json", run)
    return run


def _finite(v: float) -> float | None:
    return float(v) if np.isfinite(v) else None
