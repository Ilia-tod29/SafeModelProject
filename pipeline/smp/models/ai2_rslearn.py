"""ai2-rslearn-s1: the current Allen AI (Skylight) Sentinel-1 vessel detector from
https://github.com/allenai/rslearn_projects (docs/sentinel1_vessels.md), checkpoint
`20261103_static_labels/data_20261103c3_model_20261107_satlaspretrain_unfreeze4_13_1hist_randhist`.

The rslearn / Lightning stack is not installed. The architecture is re-stated with plain
torchvision in `smp/models/_rslearn` and only tensors are read from the checkpoint.

Preprocessing, from `data/sentinel1_vessels/config.yaml` and the rslearn sources:
* inputs are float32 GRD digital numbers, bands `vv, vh`, of the target scene (`image_0`)
  and one same-track historical scene (`image_1`), concatenated to 4 channels;
* `Normalize(mean=0, std=250, valid_range=[0, 4])`: `clamp(DN / 250, 0, 4)`, so anything
  above DN 1000 saturates;
* the shared Swin-v2-B encodes each image; per-scale features are concatenated
  (target first), then FPN and a torchvision Faster R-CNN head with 2 classes
  (`unknown` = 0 doubles as background, `vessel` = 1);
* training targets are 30x30 px boxes centred on each label (`box_size: 15`);
* prediction keeps scores above 0.7 (pipeline default) and applies a 10 px distance NMS
  (`rslp.utils.nms.NMSDistanceMerger`), on 512 px patches with 10 % overlap.

Known differences from the upstream pipeline:
* upstream resamples each scene to a north-up UTM grid at 10 m (cubic, via the GCPs); chips
  here are in native GRD geometry at 10 m, i.e. same pixel size but possibly mirrored or
  slightly rotated (the model was trained with flips);
* the whole chip is run in one pass instead of 512 px patches;
* upstream refuses to run without a historical scene. With no context this adapter feeds an
  all-zero historical image (zero is the no-data value rslearn uses where a historical pass
  does not cover the window). That is a fallback the model was not validated on.
"""
from __future__ import annotations

from pathlib import Path

import torch
import torch.nn.functional as F

from smp.contract import DATA_DIR, Detection, ModelCard
from smp.models._rslearn.s1_vessel_model import S1VesselModel, remap_state_dict

MODEL_ID = "ai2-rslearn-s1"
WEIGHTS_URL = ("https://storage.googleapis.com/ai2-rslearn-projects-data/projects/20261103_static_labels/"
               "data_20261103c3_model_20261107_satlaspretrain_unfreeze4_13_1hist_randhist/best.ckpt")
WEIGHTS_BYTES = 1262502455
VESSEL_LABEL = 1
TARGET_HALF_BOX = 15.0    # config: box_size 15
NORM_STD = 250.0
NORM_MAX = 4.0
UPSTREAM_CONF = 0.7
UPSTREAM_NMS_PX = 10.0


def _load_state(ckpt: Path) -> dict:
    """Read only tensors from the Lightning checkpoint (no arbitrary unpickling)."""
    obj = torch.load(ckpt, map_location="cpu", weights_only=True)
    state = obj["state_dict"] if isinstance(obj, dict) and "state_dict" in obj else obj
    return remap_state_dict(state)


class Ai2RslearnS1Detector:
    channels = ["vv", "vh"]
    units = "dn"

    def __init__(self, device: str | None = None, weights_dir: str | Path | None = None,
                 ste_clip: bool = False, nms_distance_px: float = UPSTREAM_NMS_PX,
                 no_context: str = "zeros", loss_seed: int | None = None):
        """
        ste_clip: straight-through gradient for the [0, 4] clamp (forward value unchanged).
        no_context: historical image used when `set_context` was not called: "zeros" or "copy".
        loss_seed: see Ai2VdsDetector.
        """
        if no_context not in ("zeros", "copy"):
            raise ValueError("no_context must be 'zeros' or 'copy'")
        wdir = Path(weights_dir) if weights_dir else DATA_DIR / "weights" / MODEL_ID
        ckpt = wdir / "best.ckpt"
        if not ckpt.exists():
            raise FileNotFoundError(f"{ckpt} missing. Download: {WEIGHTS_URL}")
        self.ste_clip = ste_clip
        self.nms_distance_px = float(nms_distance_px)
        self.no_context = no_context
        self.loss_seed = loss_seed
        self._historical: torch.Tensor | None = None

        model = S1VesselModel()
        model.load_state_dict(_load_state(ckpt), strict=True)
        for p in model.parameters():
            p.requires_grad_(False)
        self.model = model.eval()

        self.device = device or ("mps" if torch.backends.mps.is_available() else "cpu")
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
            title="Allen AI rslearn_projects Sentinel-1 vessel detector (20261103 static labels, 1hist randhist)",
            publisher="Allen Institute for AI (Skylight)",
            source_url="https://github.com/allenai/rslearn_projects/blob/master/docs/sentinel1_vessels.md",
            license="Apache-2.0",
            architecture="Swin-v2-B (SatlasPretrain) on target and historical image, concatenated "
                         "features, FPN, Faster R-CNN",
            in_channels=4,
            input_description="Sentinel-1 IW GRD VV+VH digital numbers of the target scene plus one "
                              "same-track historical scene, each clamp(DN/250, 0, 4); 10 m pixels.",
            role="target", third_party=True, provenance="real")

    def set_context(self, historical: torch.Tensor | None) -> None:
        """One historical pass of the same window: [2,H,W] or [B,2,H,W] (vv, vh DN). If more
        than one pass is given ([2K,H,W]) only the first is used (the model takes one)."""
        if historical is None:
            self._historical = None
            return
        h = torch.as_tensor(historical, dtype=torch.float32)
        if h.dim() == 3:
            h = h.unsqueeze(0)
        if h.dim() != 4 or h.shape[1] < 2 or h.shape[1] % 2:
            raise ValueError(f"historical must be [2,H,W] or [B,2,H,W], got {tuple(h.shape)}")
        self._historical = h[:, :2].detach()

    def _norm(self, dn: torch.Tensor) -> torch.Tensor:
        v = dn / NORM_STD
        c = torch.clamp(v, 0.0, NORM_MAX)
        return v + (c - v).detach() if self.ste_clip else c

    def _prep(self, x: torch.Tensor) -> torch.Tensor:
        if x.dim() != 4 or x.shape[1] != 2:
            raise ValueError(f"x must be [B,2,H,W] (vv, vh), got {tuple(x.shape)}")
        x = x.to(self.device, dtype=torch.float32)
        if self._historical is not None:
            h = self._historical.to(self.device)
            if h.shape[-2:] != x.shape[-2:]:
                raise ValueError(f"historical {tuple(h.shape)} does not match x {tuple(x.shape)}")
            if h.shape[0] == 1 and x.shape[0] > 1:
                h = h.expand(x.shape[0], -1, -1, -1)
            if h.shape[0] != x.shape[0]:
                raise ValueError("historical batch size does not match x")
        elif self.no_context == "copy":
            h = x.detach()
        else:
            h = torch.zeros_like(x)
        im = self._norm(torch.cat([x, h], dim=1))
        ph, pw = (-im.shape[-2]) % 32, (-im.shape[-1]) % 32
        if ph or pw:  # rslearn pads batches to a multiple of 32
            im = F.pad(im, (0, pw, 0, ph))
        return im

    def _smoke(self) -> None:
        x = torch.full((1, 2, 64, 64), 50.0)
        x[:, :, 30:34, 30:34] = 800.0
        x.requires_grad_(True)
        self.detection_loss(x, [[Detection(det_id="t", x=32, y=32, lon=0, lat=0, score=1.0)]]).backward()
        self.predict(x.detach(), 0.5)

    @torch.no_grad()
    def predict(self, x, score_threshold: float = 0.5) -> list[list[Detection]]:
        from smp.models.ai2_vds import Ai2VdsDetector

        self.model.eval()
        hh, ww = x.shape[-2:]
        outs, _ = self.model(self._prep(x))
        result = []
        for o in outs:
            rows = []
            for b, sc, lb in zip(o["boxes"].cpu().tolist(), o["scores"].cpu().tolist(), o["labels"].cpu().tolist()):
                cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
                if sc < score_threshold or lb != VESSEL_LABEL or cx >= ww or cy >= hh:
                    continue
                rows.append((cx, cy, b[2] - b[0], b[3] - b[1], sc))
            if self.nms_distance_px > 0:
                rows = Ai2VdsDetector._distance_nms(rows, self.nms_distance_px)
            rows.sort(key=lambda r: -r[4])
            result.append([Detection(det_id=f"d{i:03d}", x=r[0], y=r[1], w=r[2], h=r[3], lon=0.0, lat=0.0,
                                     score=float(min(max(r[4], 0.0), 1.0))) for i, r in enumerate(rows)])
        return result

    def detection_loss(self, x, targets: list[list[Detection]]):
        """The model's Faster R-CNN training loss (RPN + RoI) for 30x30 px vessel boxes centred
        on `targets`, differentiable w.r.t. `x`. Dropout / stochastic depth stay off."""
        im = self._prep(x)
        hh, ww = x.shape[-2:]
        tv = []
        for dets in targets:
            boxes = [[d.x - TARGET_HALF_BOX, d.y - TARGET_HALF_BOX, d.x + TARGET_HALF_BOX, d.y + TARGET_HALF_BOX]
                     for d in dets]
            bt = torch.tensor(boxes, dtype=torch.float32, device=self.device).reshape(-1, 4)
            if len(boxes):
                bt[:, 0::2] = bt[:, 0::2].clamp(0, ww)
                bt[:, 1::2] = bt[:, 1::2].clamp(0, hh)
                bt = bt[(bt[:, 2] - bt[:, 0] > 1) & (bt[:, 3] - bt[:, 1] > 1)]
            tv.append({"boxes": bt,
                       "labels": torch.full((len(bt),), VESSEL_LABEL, dtype=torch.int64, device=self.device)})
        if self.loss_seed is not None:
            torch.manual_seed(self.loss_seed)
        self.model.eval()
        self.model.rpn.training = True
        self.model.roi_heads.training = True
        try:
            _, losses = self.model(im, tv)
        finally:
            self.model.rpn.training = False
            self.model.roi_heads.training = False
        return sum(losses.values())
