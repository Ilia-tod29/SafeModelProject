"""Pieces shared by the torchvision Faster R-CNN adapters (used by the attack stream)."""
from __future__ import annotations

import torch


def proposal_margins(rpn, roi_heads, images, features) -> torch.Tensor:
    """Foreground-vs-background logit margin of every region proposal, as at inference:
    `logsumexp(foreground logits) - background logit`. Above 0 the proposal's foreground
    probability is above one half.

    Differentiable w.r.t. `features`; the proposal boxes are not (torchvision detaches them).
    `rpn` and `roi_heads` must not be in training mode, so the proposals are the inference ones."""
    proposals, _ = rpn(images, features)
    box_features = roi_heads.box_head(roi_heads.box_roi_pool(features, proposals, images.image_sizes))
    logits, _ = roi_heads.box_predictor(box_features)
    return torch.logsumexp(logits[:, 1:], dim=-1) - logits[:, 0]


def vanish_objective(margins: torch.Tensor, kappa: float) -> torch.Tensor:
    """Sum of `relu(margin + kappa)` over all proposals: zero once every proposal's foreground
    probability is below sigmoid(-kappa) (about 0.12 for kappa 2). Pushing it down removes
    detections without pushing background towards new ones."""
    return torch.relu(margins + kappa).sum()
