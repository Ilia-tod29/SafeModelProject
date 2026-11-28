"""Model registry. Stream B adds the real adapters here."""
from __future__ import annotations

from smp.contract import Detector


def load_detector(model_id: str, **kwargs) -> Detector:
    if model_id == "smp-toy":
        from smp.models.toy import ToyDetector

        return ToyDetector(**kwargs)
    raise KeyError(f"unknown model_id {model_id!r}")
