"""Model registry. Stream B adds the real adapters here."""
from __future__ import annotations

from smp.contract import Detector
from smp.models.cards import ALL_CARDS, MODEL_CARDS  # noqa: F401  (MODEL_CARDS: read by the manifest builder)

MODEL_IDS = ("ai2-vds-frcnn", "ai2-rslearn-s1", "smp-toy")


def load_detector(model_id: str, **kwargs) -> Detector:
    if model_id == "smp-toy":
        from smp.models.toy import ToyDetector

        return ToyDetector(**kwargs)
    if model_id == "ai2-vds-frcnn":
        from smp.models.ai2_vds import Ai2VdsDetector

        return Ai2VdsDetector(**kwargs)
    if model_id == "ai2-rslearn-s1":
        from smp.models.ai2_rslearn import Ai2RslearnS1Detector

        return Ai2RslearnS1Detector(**kwargs)
    raise KeyError(f"unknown model_id {model_id!r}")
