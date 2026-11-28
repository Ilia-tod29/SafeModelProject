"""Model cards, importable without torch or weights (the manifest builder reads these)."""
from __future__ import annotations

from smp.contract import ModelCard

VDS_CARD = ModelCard(
    model_id="ai2-vds-frcnn",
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

RSLEARN_CARD = ModelCard(
    model_id="ai2-rslearn-s1",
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

TOY_CARD = ModelCard(
    model_id="smp-toy", title="SMP toy detector (random weights, untrained; interface tests only)",
    publisher="SMP team", source_url="",
    license="Apache-2.0", architecture="Faster R-CNN MobileNetV3-FPN", in_channels=2,
    input_description="VV+VH GRD digital numbers, 800x800", role="fallback", third_party=False,
    provenance="real")

# Adapters verified to run and produce sensible detections on real Sentinel-1 chips. The toy
# model is deliberately left out: it is untrained and its outputs mean nothing.
MODEL_CARDS: list[ModelCard] = [VDS_CARD, RSLEARN_CARD]
ALL_CARDS: dict[str, ModelCard] = {c.model_id: c for c in (VDS_CARD, RSLEARN_CARD, TOY_CARD)}
