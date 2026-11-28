"""ai2-vds-frcnn: the Sentinel-1 vessel detector published in the archived Allen AI repo
https://github.com/allenai/vessel-detection-sentinels (Apache-2.0), checkpoint
`data/model_artifacts/sentinel-1/frcnn_cmp2/3dff445/best.pth`.

Only the model definition is vendored (`smp/models/_vds`). Preprocessing is reimplemented
here from the upstream code, differentiably:

* upstream `src/data/image.py::prepare_scenes` warps each GRD measurement tiff to Web
  Mercator (gdalwarp bilinear, zoom 13, ~9.55 m Mercator pixels), then does
  `np.clip(im, 0, 255).astype(np.uint8)`; the model sees `uint8 / 255`
  (`src/inference/pipeline.py::apply_model`). So the normalisation is simply
  `clamp(DN, 0, 255) / 255`: anything brighter than DN 255 saturates.
* channel order is `vh, vv` for the current image, followed by `vh, vv` of each historical
  overlap (cfg.json `Channels`, `GroupChannels: 2`, `AggregateOp: max`).
* training targets are 40x40 px boxes centred on each labelled point
  (`src/data/dataset.py::detect_preprocess`, task "point"), label 0 (+1 inside the model).
* a detection's position is the centre of its box; upstream then drops any detection that
  has a higher-scoring one within `nms_thresh` pixels (10 in the README examples) and uses
  a confidence threshold of 0.9 in its examples.

Known differences from the upstream pipeline (stated, not hidden):
* chips are in native GRD geometry at 10 m; upstream feeds Web-Mercator-resampled pixels
  (ground size ~9.55 m * cos(latitude), north-up). `scale` resamples the chip bilinearly
  before the model (and maps coordinates back) to approximate the pixel size; orientation
  is not corrected (the model was trained with horizontal and vertical flips).
* no uint8 truncation of fractional values (not differentiable; chips are integer DN).
* historical overlaps are not re-aligned by the upstream dot-product search; the caller is
  expected to pass the same geographic window.
"""
from __future__ import annotations

import json
from pathlib import Path

import torch
import torch.nn.functional as F

from smp.contract import DATA_DIR, Detection, ModelCard
from smp.models._vds.frcnn_cmp2 import FasterRCNNModel

MODEL_ID = "ai2-vds-frcnn"
WEIGHTS_URL = ("https://media.githubusercontent.com/media/allenai/vessel-detection-sentinels/main/"
               "data/model_artifacts/sentinel-1/frcnn_cmp2/3dff445/best.pth")
WEIGHTS_SHA256 = "b2b906c1dff8311a50147237a4989766afcc7d1adff34f5ac05afb03dbef6084"  # git-lfs oid
# Upstream bug kept for weight compatibility: len('["vessel"]') == 10 "classes" (+ background).
NUM_CLASSES = 10
VESSEL_LABEL = 1          # upstream label 0, +1 inside the model
TARGET_HALF_BOX = 20.0    # upstream point task: boxes are centre +/- 20 px
UPSTREAM_CONF = 0.9       # confidence threshold in the upstream README examples
UPSTREAM_NMS_PX = 10.0    # distance NMS threshold in the upstream README examples


def _pick_device(device: str | None) -> str:
    if device:
        return device
    return "mps" if torch.backends.mps.is_available() else "cpu"


class Ai2VdsDetector:
    channels = ["vv", "vh"]
    units = "dn"

    def __init__(self, device: str | None = None, weights_dir: str | Path | None = None,
                 scale: float = 1.0, ste_clip: bool = False, nms_distance_px: float = UPSTREAM_NMS_PX,
                 vessel_class_only: bool = False, loss_seed: int | None = None):
        """
        scale: bilinear resampling factor applied to the chip before the model (1.0 = none).
        ste_clip: if True the DN clamp to [0,255] keeps its forward value but passes gradients
            straight through (BPDA). Default False = the true gradient, which is exactly zero
            on saturated pixels (most ship pixels).
        nms_distance_px: upstream distance NMS on detection centres; 0 disables it.
        vessel_class_only: upstream keeps boxes of all 10 head outputs; True keeps label 1 only.
        loss_seed: if set, `torch.manual_seed(loss_seed)` is called before each
            `detection_loss` so torchvision's random proposal sampling is repeatable
            (side effect: resets the global torch RNG).
        """
        wdir = Path(weights_dir) if weights_dir else DATA_DIR / "weights" / MODEL_ID
        ckpt = wdir / "best.pth"
        if not ckpt.exists():
            raise FileNotFoundError(f"{ckpt} missing. Download (git-lfs media URL): {WEIGHTS_URL}")
        cfg = json.loads((wdir / "cfg.json").read_text()) if (wdir / "cfg.json").exists() else {}
        opts = cfg.get("Options", {})
        self.cfg = cfg
        self.scale = float(scale)
        self.ste_clip = ste_clip
        self.nms_distance_px = float(nms_distance_px)
        self.vessel_class_only = vessel_class_only
        self.loss_seed = loss_seed
        self._historical: torch.Tensor | None = None

        model = FasterRCNNModel(num_classes=NUM_CLASSES, image_size=opts.get("ImageSize", 800),
                                aggregate_op=opts.get("AggregateOp", "max"),
                                group_channels=opts.get("GroupChannels", 2))
        state = torch.load(ckpt, map_location="cpu", weights_only=True)
        model.load_state_dict(state, strict=True)
        for p in model.parameters():
            p.requires_grad_(False)
        self.model = model.eval()

        self.device = _pick_device(device)
        if self.device != "cpu":
            try:
                self.model.to(self.device)
                self._smoke()
            except Exception as exc:  # unsupported op on this backend -> CPU
                print(f"[{MODEL_ID}] {self.device} failed ({type(exc).__name__}: {exc}); using cpu")
                self.device = "cpu"
                self.model.to("cpu")

        self.card = ModelCard(
            model_id=MODEL_ID,
            title="Allen AI vessel-detection-sentinels Sentinel-1 detector (frcnn_cmp2 / 3dff445)",
            publisher="Allen Institute for AI (Skylight)",
            source_url="https://github.com/allenai/vessel-detection-sentinels",
            license="Apache-2.0",
            architecture="Faster R-CNN with a small custom conv encoder + FPN, shared across "
                         "current and historical images (max-aggregated)",
            in_channels=6,
            input_description="Sentinel-1 IW GRD VH+VV digital numbers clipped to 0..255 and divided "
                              "by 255, plus up to two historical passes of the same window (VH+VV "
                              "each); zero history features when none is given. 800x800 windows.",
            role="target", third_party=True, provenance="real")

    # ---------- context ----------

    def set_context(self, historical: torch.Tensor | None) -> None:
        """Historical passes of the same window, in chip units and chip channel order.

        Accepts [2,H,W] (one pass), [2K,H,W] (K passes: vv,vh,vv,vh,...), or the same with a
        leading batch dimension. None clears it. With no context the model gets only the two
        current channels, for which upstream substitutes all-zero history *features* (this is
        the upstream "no historical overlaps" inference mode, not zero-valued images)."""
        if historical is None:
            self._historical = None
            return
        h = torch.as_tensor(historical, dtype=torch.float32)
        if h.dim() == 3:
            h = h.unsqueeze(0)
        if h.dim() != 4 or h.shape[1] % 2 != 0 or h.shape[1] == 0:
            raise ValueError(f"historical must be [2K,H,W] or [B,2K,H,W], got {tuple(h.shape)}")
        self._historical = h.detach()

    # ---------- preprocessing ----------

    def _to_unit(self, dn: torch.Tensor) -> torch.Tensor:
        clipped = torch.clamp(dn, 0.0, 255.0)
        if self.ste_clip:
            clipped = dn + (clipped - dn).detach()
        return clipped / 255.0

    @staticmethod
    def _vv_vh_to_vh_vv(t: torch.Tensor) -> torch.Tensor:
        idx = [i ^ 1 for i in range(t.shape[1])]  # swap within each (vv, vh) pair
        return t[:, idx]

    def _prep(self, x: torch.Tensor) -> torch.Tensor:
        if x.dim() != 4 or x.shape[1] != 2:
            raise ValueError(f"x must be [B,2,H,W] (vv, vh), got {tuple(x.shape)}")
        x = x.to(self.device, dtype=torch.float32)
        parts = [self._vv_vh_to_vh_vv(x)]
        if self._historical is not None:
            h = self._historical.to(self.device)
            if h.shape[-2:] != x.shape[-2:]:
                raise ValueError(f"historical {tuple(h.shape)} does not match x {tuple(x.shape)}")
            if h.shape[0] == 1 and x.shape[0] > 1:
                h = h.expand(x.shape[0], -1, -1, -1)
            if h.shape[0] != x.shape[0]:
                raise ValueError("historical batch size does not match x")
            parts.append(self._vv_vh_to_vh_vv(h))
        im = self._to_unit(torch.cat(parts, dim=1))
        if self.scale != 1.0:
            im = F.interpolate(im, scale_factor=self.scale, mode="bilinear", align_corners=False)
        return im

    # ---------- inference ----------

    def _smoke(self) -> None:
        x = torch.full((1, 2, 64, 64), 50.0)
        x[:, :, 30:34, 30:34] = 200.0
        x.requires_grad_(True)
        t = [[Detection(det_id="t", x=32, y=32, lon=0, lat=0, score=1.0)]]
        self.detection_loss(x, t).backward()
        self.predict(x.detach(), 0.5)

    @staticmethod
    def _distance_nms(rows: list[tuple], radius: float) -> list[tuple]:
        """Upstream `nms`: drop a detection if a higher-scoring kept one is within `radius` px."""
        kept: list[tuple] = []
        for r in sorted(rows, key=lambda r: -r[4]):
            if all((r[0] - k[0]) ** 2 + (r[1] - k[1]) ** 2 > radius * radius for k in kept):
                kept.append(r)
        return kept

    @torch.no_grad()
    def predict(self, x, score_threshold: float = 0.5) -> list[list[Detection]]:
        self.model.eval()
        im = self._prep(x)
        outs, _ = self.model.features_and_heads(list(im))
        s = self.scale
        result = []
        for o in outs:
            boxes, scores, labels = o["boxes"].cpu().tolist(), o["scores"].cpu().tolist(), o["labels"].cpu().tolist()
            rows = []
            for b, sc, lb in zip(boxes, scores, labels):
                if sc < score_threshold or (self.vessel_class_only and lb != VESSEL_LABEL):
                    continue
                rows.append(((b[0] + b[2]) / 2 / s, (b[1] + b[3]) / 2 / s, (b[2] - b[0]) / s, (b[3] - b[1]) / s, sc))
            if self.nms_distance_px > 0:
                rows = self._distance_nms(rows, self.nms_distance_px)
            rows.sort(key=lambda r: -r[4])
            result.append([Detection(det_id=f"d{i:03d}", x=r[0], y=r[1], w=r[2], h=r[3], lon=0.0, lat=0.0,
                                     score=float(min(max(r[4], 0.0), 1.0))) for i, r in enumerate(rows)])
        return result

    def detection_loss(self, x, targets: list[list[Detection]]):
        """Upstream training loss (sum of RPN objectness/box and RoI classifier/box losses)
        for 40x40 px boxes centred on `targets`, differentiable w.r.t. `x`.

        The encoder stays in eval mode (BatchNorm uses its running statistics); only the RPN
        and RoI heads are switched to their loss-computing mode. torchvision samples proposals
        randomly, so the value is stochastic unless `loss_seed` is set."""
        im = self._prep(x)
        hh, ww = im.shape[-2:]
        tv = []
        for dets in targets:
            boxes = [[d.x * self.scale - TARGET_HALF_BOX, d.y * self.scale - TARGET_HALF_BOX,
                      d.x * self.scale + TARGET_HALF_BOX, d.y * self.scale + TARGET_HALF_BOX] for d in dets]
            bt = torch.tensor(boxes, dtype=torch.float32, device=self.device).reshape(-1, 4)
            if len(boxes):
                bt[:, 0::2] = bt[:, 0::2].clamp(0, ww)
                bt[:, 1::2] = bt[:, 1::2].clamp(0, hh)
                bt = bt[(bt[:, 2] - bt[:, 0] > 1) & (bt[:, 3] - bt[:, 1] > 1)]
            tv.append({"boxes": bt,
                       "labels": torch.full((len(bt),), VESSEL_LABEL, dtype=torch.int64, device=self.device)})
        if self.loss_seed is not None:
            torch.manual_seed(self.loss_seed)
        frcnn = self.model.faster_rcnn
        self.model.eval()
        frcnn.rpn.training = True
        frcnn.roi_heads.training = True
        try:
            _, losses = self.model.features_and_heads(list(im), tv)
        finally:
            frcnn.rpn.training = False
            frcnn.roi_heads.training = False
        return sum(losses.values())
