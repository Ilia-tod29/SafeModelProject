"""Helpers shared by the test streams (perturbation, stress). Owned by the coordinator."""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

from smp.contract import ARTIFACTS_DIR, DATA_DIR, Detection, Metrics

DN_MAX = 65535.0  # Sentinel-1 GRD is uint16


def to_db(dn):
    """Uncalibrated dB of GRD digital numbers: 20*log10(DN). Works on numpy arrays and torch tensors."""
    if isinstance(dn, np.ndarray):
        return 20.0 * np.log10(np.clip(dn, 1.0, None))
    import torch

    return 20.0 * torch.log10(torch.clamp(dn, min=1.0))


def quantise_dn(dn: np.ndarray) -> np.ndarray:
    """Round and clip to the product dtype range, back as float32. A perturbation that
    still works after this survives being written into a GRD product."""
    return np.clip(np.rint(dn), 0, DN_MAX).astype(np.float32)


def load_chip(scene_id: str, chip_id: str) -> np.ndarray:
    """float32 [C,H,W] in the scene's declared units."""
    return np.load(DATA_DIR / "chips" / scene_id / f"{chip_id}.npy").astype(np.float32)


def render_webp(chip: np.ndarray, path: Path, channel: int = 0, lo_db: float | None = None,
                hi_db: float | None = None) -> tuple[float, float]:
    """Write one channel as an 8-bit dB-stretched webp under ARTIFACTS_DIR. Returns the stretch
    used so 'after' images can reuse the 'clean' stretch."""
    db = to_db(chip[channel])
    lo = float(np.percentile(db, 2)) if lo_db is None else lo_db
    hi = float(np.percentile(db, 99.8)) if hi_db is None else hi_db
    img = np.clip((db - lo) / max(hi - lo, 1e-6), 0, 1) * 255
    full = ARTIFACTS_DIR / path
    full.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(img.astype(np.uint8)).save(full, "WEBP", quality=85)
    return lo, hi


def predict_chip(detector, chip: np.ndarray, score_threshold: float) -> list[Detection]:
    """Run a Detector on one float32 [C,H,W] chip."""
    import torch

    return detector.predict(torch.from_numpy(np.ascontiguousarray(chip, dtype=np.float32))[None], score_threshold)[0]


def render_diff_webp(clean: np.ndarray, after: np.ndarray, path: Path) -> float:
    """|change| of channel 0 in dB as a webp: black = none, white = the returned dB value."""
    d = np.abs(to_db(after[0]) - to_db(clean[0]))
    hi = max(float(np.percentile(d, 99.8)), 0.1)
    render_webp((10.0 ** (d / 20.0))[None], path, 0, lo_db=0.0, hi_db=hi)
    return round(hi, 2)


def match_detections(clean: list[Detection], after: list[Detection], radius_px: float = 8.0,
                     linf_db: float | None = None, psnr_db: float | None = None
                     ) -> tuple[Metrics, list[Detection], list[Detection]]:
    """Greedy nearest matching. Returns metrics, `clean` copies with status retained/vanished,
    and `after` copies with status retained/new."""
    used: set[int] = set()
    clean_out, drops = [], []
    for c in clean:
        best, best_d = None, radius_px
        for j, a in enumerate(after):
            if j in used:
                continue
            d = float(np.hypot(a.x - c.x, a.y - c.y))
            if d <= best_d:
                best, best_d = j, d
        if best is None:
            clean_out.append(c.model_copy(update={"status": "vanished"}))
            drops.append(c.score)
        else:
            used.add(best)
            clean_out.append(c.model_copy(update={"status": "retained"}))
            drops.append(c.score - after[best].score)
    after_out = [a.model_copy(update={"status": "retained" if j in used else "new"}) for j, a in enumerate(after)]
    n = len(clean)
    vanished = sum(1 for c in clean_out if c.status == "vanished")
    metrics = Metrics(clean_count=n, retained=n - vanished, vanished=vanished, new_false=len(after) - len(used),
                      vanish_rate=round(vanished / n, 4) if n else 0.0,
                      mean_score_drop=round(float(np.mean(drops)), 4) if drops else 0.0,
                      linf_db=linf_db, psnr_db=psnr_db, match_radius_px=radius_px)
    return metrics, clean_out, after_out


def psnr_db(clean: np.ndarray, after: np.ndarray) -> float:
    a, b = to_db(clean), to_db(after)
    mse = float(np.mean((a - b) ** 2))
    peak = float(a.max() - a.min())
    return float("inf") if mse == 0 else round(20 * np.log10(peak) - 10 * np.log10(mse), 2)
