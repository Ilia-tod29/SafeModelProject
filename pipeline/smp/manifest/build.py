"""Scan an artifacts tree, validate it against the contract and write `manifest.json`.

Everything is derived from the files on disk, so the same code serves the fixtures and
the real results.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from pydantic import ValidationError

from smp import contract as c

REPORT_REL = "report/report.json"


def artifacts_dir(path: Optional[Path | str] = None) -> Path:
    """Resolved at call time (not import time) so tests and the CLI can redirect it."""
    if path is not None:
        return Path(path)
    return Path(os.environ.get("SMP_ARTIFACTS_DIR", c.ARTIFACTS_DIR))


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


@dataclass
class Tree:
    """Validated content of an artifacts directory."""

    root: Path
    scenes: dict[str, c.Scene] = field(default_factory=dict)
    runs: dict[str, c.Run] = field(default_factory=dict)
    problems: list[str] = field(default_factory=list)   # files skipped because they did not validate


def load_tree(root: Optional[Path | str] = None) -> Tree:
    tree = Tree(root=artifacts_dir(root))
    for kind, model, store, key in (("scenes", c.Scene, tree.scenes, "scene_id"),
                                    ("runs", c.Run, tree.runs, "run_id")):
        fname = "scene.json" if kind == "scenes" else "run.json"
        for path in sorted((tree.root / kind).glob(f"*/{fname}")):
            try:
                obj = model.model_validate_json(path.read_text())
            except (ValidationError, ValueError) as exc:
                tree.problems.append(f"{path.relative_to(tree.root)}: does not match the contract ({_short(exc)})")
                continue
            ident = getattr(obj, key)
            if ident != path.parent.name:
                tree.problems.append(f"{path.relative_to(tree.root)}: {key} {ident!r} differs from its folder name")
                continue
            store[ident] = obj
    for run in tree.runs.values():
        if run.scene_id not in tree.scenes:
            tree.problems.append(f"runs/{run.run_id}/run.json: scene {run.scene_id!r} has no scene.json")
    return tree


def _short(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        errs = exc.errors()
        first = errs[0]
        where = ".".join(str(p) for p in first["loc"])
        more = f", +{len(errs) - 1} more" if len(errs) > 1 else ""
        return f"{where}: {first['msg']}{more}"
    return str(exc).splitlines()[0][:160]


# ---------- model cards ----------

def collect_model_cards(tree: Tree) -> tuple[list[c.ModelCard], str, list[str]]:
    """Cards for every model referenced by a run. Returns (cards, source, missing_model_ids).

    Order of preference: the `smp.models` registry (only if it exposes cards without loading
    weights), `<artifacts>/models.json`, then the cards of an existing `manifest.json`.
    """
    wanted: list[str] = []
    for run in tree.runs.values():
        for mid in (run.model_id, run.surrogate_model_id):
            if mid and mid not in wanted:
                wanted.append(mid)

    found: dict[str, c.ModelCard] = {}
    sources: list[str] = []
    for name, loader in (("smp.models registry", _cards_from_registry),
                         ("models.json", _cards_from_models_json),
                         ("previous manifest.json", _cards_from_manifest)):
        new = [card for card in loader(tree.root) if card.model_id not in found]
        if new:
            sources.append(name)
            for card in new:
                found[card.model_id] = card
        if wanted and all(mid in found for mid in wanted):
            break
    cards = [found[mid] for mid in wanted if mid in found]
    missing = [mid for mid in wanted if mid not in found]
    return cards, " + ".join(sources) if sources else "none", missing


def _coerce_cards(raw) -> list[c.ModelCard]:
    if isinstance(raw, dict):
        raw = raw.get("models", list(raw.values()))
    cards = []
    for item in raw or []:
        try:
            cards.append(item if isinstance(item, c.ModelCard) else c.ModelCard.model_validate(item))
        except ValidationError:
            continue
    return cards


def _cards_from_registry(_root: Path) -> list[c.ModelCard]:
    try:
        import smp.models as registry
    except Exception:  # registry may need torch or weights that are not present
        return []
    for attr in ("MODEL_CARDS", "CARDS", "model_cards", "list_cards"):
        obj = getattr(registry, attr, None)
        if obj is None:
            continue
        try:
            return _coerce_cards(obj() if callable(obj) else obj)
        except Exception:
            return []
    return []


def _cards_from_models_json(root: Path) -> list[c.ModelCard]:
    path = root / "models.json"
    if not path.exists():
        return []
    try:
        return _coerce_cards(json.loads(path.read_text()))
    except ValueError:
        return []


def _cards_from_manifest(root: Path) -> list[c.ModelCard]:
    path = root / "manifest.json"
    if not path.exists():
        return []
    try:
        return _coerce_cards(json.loads(path.read_text()).get("models", []))
    except (ValueError, AttributeError):
        return []


# ---------- headline ----------

@dataclass
class Headline:
    run_id: Optional[str]
    basis: str      # "transfer" | "white_box" | "speckle" | "none"
    note: str       # how it was chosen, in plain words


def _rank(run: c.Run) -> tuple:
    m = run.metrics
    return (-m.vanish_rate, -m.clean_count, run.run_id)


def pick_headline(runs: list[c.Run] | dict[str, c.Run]) -> Headline:
    """The realistic-scenario run the report leads with.

    Rule: among transfer runs whose perturbation was re-quantised to the product format
    (`survives_product_format` is true) and that have at least one clean detection, take the
    highest vanish rate (ties: more clean detections, then run_id). If there is none, fall
    back to the white-box run with the highest vanish rate and say so.
    """
    items = list(runs.values()) if isinstance(runs, dict) else list(runs)
    scored = [r for r in items if r.kind == "perturbation" and r.metrics and r.metrics.clean_count > 0]
    transfer = [r for r in scored if r.threat_model == "transfer" and r.survives_product_format is True]
    if transfer:
        best = sorted(transfer, key=_rank)[0]
        return Headline(best.run_id, "transfer",
                        "Transfer run that survives the product format with the highest vanish rate.")
    white = [r for r in scored if r.threat_model == "white_box"]
    if white:
        best = sorted(white, key=_rank)[0]
        return Headline(best.run_id, "white_box",
                        "No transfer run that survives the product format was found; fell back to the "
                        "white-box run with the highest vanish rate (an upper bound, not the realistic scenario).")
    speckle = [r for r in items if r.kind == "stress" and r.name == "speckle" and r.metrics
               and r.metrics.clean_count > 0 and r.metrics.vanished > 0]
    if speckle:
        best = sorted(speckle, key=_rank)[0]
        return Headline(best.run_id, "speckle",
                        "No perturbation run was found; leading with the natural stress test (stronger radar "
                        "speckle) that lost the largest share of detections. This is not an adversarial result.")
    return Headline(None, "none", "No perturbation run with clean detections was found.")


# ---------- manifest ----------

@dataclass
class ManifestResult:
    manifest: c.Manifest
    path: Path
    headline: Headline
    cards_source: str
    missing_cards: list[str]
    problems: list[str]


def _run_order(run: c.Run) -> tuple:
    kind = {"clean": 0, "perturbation": 1, "stress": 2}[run.kind]
    threat = {"white_box": 0, "transfer": 1}.get(run.threat_model or "", 2)
    return (run.model_id, run.scene_id, run.chip_id, kind, threat, run.name)


def build_manifest(root: Optional[Path | str] = None, write: bool = True) -> ManifestResult:
    tree = load_tree(root)
    cards, source, missing = collect_model_cards(tree)
    headline = pick_headline(tree.runs)
    scene_ids = sorted(tree.scenes, key=lambda s: tree.scenes[s].acquired_at)
    run_ids = [r.run_id for r in sorted(tree.runs.values(), key=_run_order)]
    manifest = c.Manifest(
        generated_at=now_iso(), scenes=scene_ids, models=cards, runs=run_ids,
        headline_run_id=headline.run_id,
        report=REPORT_REL if (tree.root / REPORT_REL).exists() else None,
    )
    path = tree.root / "manifest.json"
    if write:
        c.write_model(path, manifest)
    return ManifestResult(manifest, path, headline, source, missing, tree.problems)
