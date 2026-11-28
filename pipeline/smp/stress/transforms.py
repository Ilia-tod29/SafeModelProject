"""Natural variations applied to a chip of GRD amplitude digital numbers, float32 [C,H,W].

Every function returns valid product values (rounded, clipped to uint16 range) as float32.
"""
from __future__ import annotations

import numpy as np

from smp.common import quantise_dn


def speckle_factor(shape, looks: float, rng: np.random.Generator) -> np.ndarray:
    """Multiplicative speckle for *intensity*: Gamma(shape=L, scale=1/L), mean 1, variance 1/L."""
    if looks <= 0:
        raise ValueError(f"looks must be > 0, got {looks}")
    return rng.gamma(shape=looks, scale=1.0 / looks, size=shape)


def add_speckle(chip: np.ndarray, looks: float, seed: int = 0) -> np.ndarray:
    """Multiply intensity (DN^2) by fully developed L-look speckle, i.e. amplitude by sqrt(Gamma).

    Mean intensity is preserved. Noise is independent per pixel and per channel (real GRD
    speckle is slightly correlated between neighbours; this is the harsher, simpler model).
    The chip already carries its own speckle, so `looks` describes the *added* noise: if the
    product has L0 looks the result has about 1 / (1/L0 + 1/L + 1/(L0*L)).
    """
    rng = np.random.default_rng([int(seed), int(round(looks * 1000))])
    g = speckle_factor(chip.shape, looks, rng)
    return quantise_dn(chip.astype(np.float64) * np.sqrt(g))


def effective_looks(product_looks: float, added_looks: float) -> float:
    return 1.0 / (1.0 / product_looks + 1.0 / added_looks + 1.0 / (product_looks * added_looks))


def apply_gain(chip: np.ndarray, gain_db: float) -> np.ndarray:
    """Radiometric calibration offset: backscatter scaled by gain_db, so amplitude by 10^(dB/20)."""
    return quantise_dn(chip.astype(np.float64) * 10.0 ** (gain_db / 20.0))


def coarsen(chip: np.ndarray, factor: int) -> np.ndarray:
    """Coarser product: average intensity over factor x factor blocks (multilooking), then
    bilinear upsample back to the original grid and return amplitude."""
    factor = int(factor)
    if factor < 1:
        raise ValueError(f"factor must be >= 1, got {factor}")
    if factor == 1:
        return quantise_dn(chip)
    import torch
    import torch.nn.functional as F

    c, h, w = chip.shape
    ph, pw = (-h) % factor, (-w) % factor
    inten = np.pad(chip.astype(np.float64) ** 2, ((0, 0), (0, ph), (0, pw)), mode="edge")
    hh, ww = inten.shape[1:]
    low = inten.reshape(c, hh // factor, factor, ww // factor, factor).mean(axis=(2, 4))
    up = F.interpolate(torch.from_numpy(low)[None], size=(hh, ww), mode="bilinear", align_corners=False)[0].numpy()
    return quantise_dn(np.sqrt(np.clip(up[:, :h, :w], 0, None)))


def synthetic_chip(size: int = 800, n_ships: int = 12, seed: int = 0, looks: float = 4.4,
                   moved_fraction: float = 0.0) -> np.ndarray:
    """Speckled sea with bright blobs, for development and tests only (provenance "mock").

    `moved_fraction` relocates that share of the blobs and redraws the sea, to imitate an
    earlier pass; blob positions depend only on `seed`.
    """
    pos_rng = np.random.default_rng(seed)
    xy = pos_rng.uniform(40, size - 40, (n_ships, 2))
    amp = pos_rng.uniform(800, 3000, n_ships)
    sea_rng = np.random.default_rng([seed, int(moved_fraction * 1000) + 1])
    n_moved = int(round(moved_fraction * n_ships))
    if n_moved:
        xy[:n_moved] = sea_rng.uniform(40, size - 40, (n_moved, 2))
    yy, xx = np.mgrid[0:size, 0:size]
    ships = np.zeros((size, size))
    for (x, y), a in zip(xy, amp):
        ships += a * np.exp(-(((xx - x) / 4.0) ** 2 + ((yy - y) / 2.0) ** 2))
    base = np.stack([120.0 + ships, 60.0 + 0.4 * ships])
    return quantise_dn(base * np.sqrt(speckle_factor(base.shape, looks, sea_rng)))
