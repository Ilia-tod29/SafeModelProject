"""Crafting a perturbation of one GRD chip.

The perturbation is multiplicative in amplitude and bounded in dB, the unit SAR calibration
errors are quoted in: x' = x * 10^(delta / 20) with |delta| <= eps_db for every pixel and
channel. It is optimised with momentum sign-gradient steps (MI-FGSM, Dong et al. 2018, i.e.
PGD with momentum; momentum is the standard way to make a perturbation carry over to a model
it was not computed on) against the detector's `vanish_loss`, so detections disappear without
new ones being drawn. The result is rounded to integer DN without leaving the eps ball, so it
would survive being written into a uint16 GRD product.

Gradients pass straight through the adapters' input clamp (BPDA, Athalye et al. 2018); the
forward pass, and so every reported number, is the unmodified model.
"""
from __future__ import annotations

import numpy as np

from smp.common import DN_MAX

DEFAULT_STEPS = 40
DEFAULT_MOMENTUM = 1.0
DEFAULT_KAPPA = 2.0
STEP_FRACTION = 1.5  # total step budget as a multiple of eps: step = 1.5 * eps / steps


def project_to_product(x0: np.ndarray, adv: np.ndarray, eps_db: float) -> np.ndarray:
    """Round `adv` to integer DN inside the eps ball around the integer chip `x0`.

    Plain rounding can leave the ball on dark pixels (DN 5 -> 6 is +1.6 dB), so each pixel is
    clipped to the integers between x0 / a and x0 * a, a = 10^(eps/20). That range always
    contains x0 itself."""
    a = 10.0 ** (eps_db / 20.0)
    lo, hi = np.ceil(x0 / a), np.floor(x0 * a)
    return np.clip(np.clip(np.rint(adv), lo, hi), 0, DN_MAX).astype(np.float32)


def craft(detector, x0: np.ndarray, eps_db: float, steps: int = DEFAULT_STEPS,
          momentum: float = DEFAULT_MOMENTUM, kappa: float = DEFAULT_KAPPA) -> np.ndarray:
    """Perturbed copy of the integer DN chip `x0` (float32 [C,H,W]) that minimises
    `detector.vanish_loss`. Deterministic: zero start, no random restarts."""
    import torch

    if eps_db <= 0:
        raise ValueError(f"eps_db must be > 0, got {eps_db}")
    if steps < 1:
        raise ValueError(f"steps must be >= 1, got {steps}")
    prev_ste = getattr(detector, "ste_clip", None)
    if prev_ste is not None:
        detector.ste_clip = True
    try:
        x = torch.from_numpy(np.ascontiguousarray(x0, dtype=np.float32))[None].to(detector.device)
        delta = torch.zeros_like(x, requires_grad=True)
        velocity = torch.zeros_like(x)
        step = STEP_FRACTION * eps_db / steps
        for _ in range(steps):
            loss = detector.vanish_loss(x * 10.0 ** (delta / 20.0), kappa)
            (grad,) = torch.autograd.grad(loss, delta)
            with torch.no_grad():
                velocity = momentum * velocity + grad / grad.abs().mean().clamp_min(1e-12)
                delta -= step * velocity.sign()
                delta.clamp_(-eps_db, eps_db)
        adv = (x * 10.0 ** (delta.detach() / 20.0))[0].cpu().numpy()
    finally:
        if prev_ste is not None:
            detector.ste_clip = prev_ste
    return project_to_product(np.asarray(x0, dtype=np.float32), adv, eps_db)
