"""smp-toy: a small 2-channel torchvision Faster R-CNN implementing the Detector protocol.

Random weights unless trained. It exists so the test streams can develop against the
interface before the real adapters land, and as a clearly-labelled last-resort fallback.
"""
from __future__ import annotations

import torch
import torchvision
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor

from smp.contract import Detection, ModelCard
from smp.models._frcnn import proposal_margins, vanish_objective


class ToyDetector:
    channels = ["vv", "vh"]
    units = "dn"

    def __init__(self, device: str | None = None, seed: int = 0):
        torch.manual_seed(seed)
        self.device = device or ("mps" if torch.backends.mps.is_available() else "cpu")
        m = torchvision.models.detection.fasterrcnn_mobilenet_v3_large_fpn(
            weights=None, weights_backbone=None, image_mean=[0.0, 0.0], image_std=[1.0, 1.0],
            min_size=800, max_size=800)
        first = m.backbone.body["0"][0]
        m.backbone.body["0"][0] = torch.nn.Conv2d(2, first.out_channels, first.kernel_size, first.stride,
                                                   first.padding, bias=False)
        m.roi_heads.box_predictor = FastRCNNPredictor(m.roi_heads.box_predictor.cls_score.in_features, 2)
        self.model = m.to(self.device).eval()
        self.card = ModelCard(
            model_id="smp-toy", title="SMP toy detector", publisher="SMP team", source_url="",
            license="Apache-2.0", architecture="Faster R-CNN MobileNetV3-FPN", in_channels=2,
            input_description="VV+VH GRD digital numbers, 800x800", role="fallback", third_party=False,
            provenance="real")

    def _norm(self, x: torch.Tensor) -> torch.Tensor:
        # DN -> dB -> roughly [0,1]; differentiable.
        db = 20.0 * torch.log10(torch.clamp(x, min=1.0))
        return torch.clamp((db - 20.0) / 50.0, 0.0, 1.0)

    @torch.no_grad()
    def predict(self, x, score_threshold: float = 0.5) -> list[list[Detection]]:
        self.model.eval()
        outs = self.model(list(self._norm(x.to(self.device))))
        result = []
        for o in outs:
            dets = []
            for i, (b, s) in enumerate(zip(o["boxes"].cpu().tolist(), o["scores"].cpu().tolist())):
                if s < score_threshold:
                    continue
                dets.append(Detection(det_id=f"d{i:03d}", x=(b[0] + b[2]) / 2, y=(b[1] + b[3]) / 2,
                                      w=b[2] - b[0], h=b[3] - b[1], lon=0.0, lat=0.0, score=float(s)))
            result.append(dets)
        return result

    def detection_loss(self, x, targets: list[list[Detection]]):
        self.model.train()
        tv = []
        for dets in targets:
            boxes = [[d.x - (d.w or 14) / 2, d.y - (d.h or 14) / 2, d.x + (d.w or 14) / 2, d.y + (d.h or 14) / 2]
                     for d in dets]
            tv.append({"boxes": torch.tensor(boxes, dtype=torch.float32, device=self.device).reshape(-1, 4),
                       "labels": torch.ones(len(dets), dtype=torch.int64, device=self.device)})
        losses = self.model(list(self._norm(x.to(self.device))), tv)
        self.model.eval()
        return sum(losses.values())

    def vanish_loss(self, x, kappa: float = 2.0):
        self.model.eval()
        images, _ = self.model.transform(list(self._norm(x.to(self.device))))
        features = self.model.backbone(images.tensors)
        return vanish_objective(proposal_margins(self.model.rpn, self.model.roi_heads, images, features), kappa)
