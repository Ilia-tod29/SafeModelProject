"""SMP file and interface contract. Single source of truth; CONTRACT.md explains it.

Every stream imports from here. Do not change field names without updating
CONTRACT.md, artifacts/_fixtures/ and web/ types in the same commit.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Literal, Optional, Protocol, runtime_checkable

from pydantic import BaseModel, Field

SCHEMA_VERSION = "1"

REPO_ROOT = Path(__file__).resolve().parents[2]
# Heavy inputs (scenes, weights). Shared by all worktrees, never committed.
DATA_DIR = Path(os.environ.get("SMP_DATA_DIR", "/Users/itodorov/code/RedTeamingProject/data"))
# Outputs the web app reads. Small files only (json, webp, html, pdf).
ARTIFACTS_DIR = Path(os.environ.get("SMP_ARTIFACTS_DIR", REPO_ROOT / "artifacts"))

Provenance = Literal["real", "mock"]
RunKind = Literal["clean", "perturbation", "stress"]
ThreatModel = Literal["white_box", "transfer"]
DetectionStatus = Literal["retained", "vanished", "new"]

ATTRIBUTION = "Contains modified Copernicus Sentinel data 2026"


class Base(BaseModel):
    model_config = {"extra": "forbid"}


# ---------- scenes ----------

class Checksum(Base):
    algorithm: Literal["MD5", "BLAKE3"]
    catalogue_value: str            # from the CDSE OData catalogue
    local_value: Optional[str]      # computed on the downloaded product; None if not downloaded from CDSE
    verified: Optional[bool]        # None = not checked


class Chip(Base):
    chip_id: str                    # e.g. "varna-000"
    # Pixel window in the scene raster.
    col_off: int
    row_off: int
    width: int
    height: int
    bounds_lonlat: list[float]      # [west, south, east, north]
    npy: str                        # path relative to DATA_DIR; float32 [C,H,W], channels per `channels`
    quicklook: str                  # path relative to ARTIFACTS_DIR; webp, VV in dB stretched to 8-bit


class Scene(Base):
    schema_version: str = SCHEMA_VERSION
    scene_id: str                   # short slug, e.g. "varna-20261120"
    aoi: Literal["varna", "burgas", "bosphorus"]
    aoi_label: str
    product_name: str               # full Sentinel-1 product name (S1A_IW_GRDH_...)
    platform: str                   # S1A / S1C / S1D
    acquired_at: str                # ISO 8601 UTC
    orbit_direction: Literal["ASCENDING", "DESCENDING"]
    relative_orbit: int
    polarisations: list[str]        # ["VV", "VH"]
    channels: list[str]             # channel order of chip npy, e.g. ["vv", "vh"]
    units: Literal["dn", "sigma0_db"]  # units of chip npy
    footprint: dict                 # GeoJSON geometry, lon/lat
    historical_scene_id: Optional[str] = None  # earlier pass of the same place, if a model needs it
    source: str                     # where the bytes came from, e.g. "CDSE OData"
    checksums: list[Checksum] = []
    quicklook: str                  # relative to ARTIFACTS_DIR
    chips: list[Chip] = []
    attribution: str = ATTRIBUTION
    provenance: Provenance


# ---------- runs ----------

class Detection(Base):
    det_id: str
    x: float                        # chip pixel coords, centre
    y: float
    w: Optional[float] = None       # box size in pixels if the model gives boxes
    h: Optional[float] = None
    lon: float
    lat: float
    score: float                    # 0..1
    status: Optional[DetectionStatus] = None  # set on perturbed/stress outputs relative to clean


class Metrics(Base):
    clean_count: int
    retained: int
    vanished: int
    new_false: int
    vanish_rate: float              # vanished / clean_count (0 if clean_count == 0)
    mean_score_drop: float          # mean (clean - after) over matched detections
    linf_db: Optional[float] = None # max abs change in dB
    psnr_db: Optional[float] = None
    match_radius_px: float = 8.0    # a clean detection is retained if one lies within this radius


class SweepPoint(Base):
    strength: float                 # eps in dB for perturbation, noise level for stress
    vanish_rate: float
    new_false: int


class Run(Base):
    schema_version: str = SCHEMA_VERSION
    run_id: str                     # "<model_id>__<chip_id>__<kind>[-<name>]"
    kind: RunKind
    name: str                       # "clean" | "pgd" | "transfer-pgd" | "speckle" | "other-date" ...
    title: str                      # human readable, shown in UI
    model_id: str
    surrogate_model_id: Optional[str] = None  # for threat_model == "transfer"
    threat_model: Optional[ThreatModel] = None
    scene_id: str
    chip_id: str
    params: dict = {}               # eps, steps, quantised, noise level...
    survives_product_format: Optional[bool] = None  # perturbation re-quantised to product dtype before inference
    metrics: Optional[Metrics] = None           # None for kind == "clean"
    sweep: list[SweepPoint] = []
    detections_clean: list[Detection] = []
    detections_after: list[Detection] = []      # empty for kind == "clean"
    images: dict[str, str] = {}     # keys: clean, after, diff -> webp paths relative to ARTIFACTS_DIR
    atlas_techniques: list[str] = []  # filled by the report stream only, verified IDs
    reproduce: str = ""             # CLI command that regenerates this run
    duration_s: float = 0.0
    created_at: str                 # ISO 8601 UTC
    provenance: Provenance


class ModelCard(Base):
    model_id: str                   # "ai2-vds-frcnn" | "ai2-rslearn-s1" | "smp-toy"
    title: str
    publisher: str
    source_url: str
    license: str
    architecture: str
    in_channels: int
    input_description: str
    role: Literal["target", "surrogate", "fallback"]
    third_party: bool
    provenance: Provenance


class Manifest(Base):
    schema_version: str = SCHEMA_VERSION
    generated_at: str
    scenes: list[str]               # scene_ids -> artifacts/scenes/<id>/scene.json
    models: list[ModelCard]
    runs: list[str]                 # run_ids -> artifacts/runs/<id>/run.json
    headline_run_id: Optional[str] = None   # the realistic-scenario run the report leads with
    report: Optional[str] = None    # "report/report.json"


# ---------- python interface between streams B, C, D ----------

@runtime_checkable
class Detector(Protocol):
    """Adapter every model implements (stream B) and every test consumes (C, D).

    `x` is always a float32 torch tensor [B, C, H, W] in the *chip units*
    declared by `units`/`channels`. All model-specific normalisation lives
    inside the adapter and must be differentiable, so gradients flow to `x`.
    """

    card: ModelCard
    channels: list[str]
    units: str                      # "dn" or "sigma0_db"
    device: str                     # "mps" | "cpu"

    def predict(self, x, score_threshold: float = 0.5) -> list[list[Detection]]:
        """No-grad inference. One list per batch item; lon/lat left 0.0 (caller georeferences)."""
        ...

    def detection_loss(self, x, targets: list[list[Detection]]):
        """Differentiable scalar tensor: the model's own detection loss for `targets`
        (normally the clean detections). Higher = detections further from targets."""
        ...

    def vanish_loss(self, x, kappa: float = 2.0):
        """Differentiable scalar: how strongly the model still reports objects anywhere in `x`.
        Zero once no region proposal is above foreground probability sigmoid(-kappa). The
        perturbation stream minimises it so detections vanish without new ones appearing."""
        ...


def scene_path(scene_id: str) -> Path:
    return ARTIFACTS_DIR / "scenes" / scene_id / "scene.json"


def run_path(run_id: str) -> Path:
    return ARTIFACTS_DIR / "runs" / run_id / "run.json"


def write_model(path: Path, model: BaseModel) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(model.model_dump_json(indent=2))
