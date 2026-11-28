"""MITRE ATLAS mapping used by the report. Every id and name below was read from the
official ATLAS data file, not written from memory.

Source      https://github.com/mitre-atlas/atlas-data  dist/v6/ATLAS-2026.11.yaml
            (the target of the `dist/ATLAS-latest.yaml` symlink on the retrieval date)
Release     ATLAS 2026.11 (release date 2026-11-27, data format 6.2.0)
Retrieved   2026-11-28
SHA-256     e35c866d6a8758643a81c0bb78b83516d96d60eb4f0a7044379ea9e4d500d3ce

Notes for whoever updates this file
- `dist/ATLAS.yaml` in the same repository is marked deprecated ("no longer being updated",
  last version 5.6.0) and was NOT used as the source.
- Names changed between releases. In 2026.11 the technique AML.T0005 is called
  "Replicate AI Model Behavior" (older material calls it "Create Proxy AI Model"). It is
  deliberately NOT mapped: our surrogate is a published model used as-is, nobody trained or
  adapted a model to imitate the target. AML.T0002.001 describes what was actually done.
- The natural stress tests (speckle, another date) are not adversary behaviour and map to no
  ATLAS technique.
- URLs follow the link pattern used inside the data file itself (`/techniques/<id>`,
  `/mitigations/<id>`). atlas.mitre.org is a single-page app, so individual pages cannot be
  checked with a plain HTTP request; the ids were checked against the data file instead.
"""
from __future__ import annotations

from dataclasses import dataclass

ATLAS_VERSION = "2026.11"
ATLAS_RELEASE_DATE = "2026-11-27"
ATLAS_FORMAT_VERSION = "6.2.0"
ATLAS_RETRIEVED = "2026-11-28"
ATLAS_SOURCE_URL = "https://github.com/mitre-atlas/atlas-data/blob/main/dist/v6/ATLAS-2026.11.yaml"
ATLAS_SOURCE_SHA256 = "e35c866d6a8758643a81c0bb78b83516d96d60eb4f0a7044379ea9e4d500d3ce"
ATLAS_SITE = "https://atlas.mitre.org"


@dataclass(frozen=True)
class AtlasItem:
    id: str
    name: str           # exactly as in the data file; sub-techniques are shown as "Parent: Name"
    kind: str           # "technique" | "mitigation"
    tactic: str         # tactic(s) the data file links the technique to; "" for mitigations
    relevance: str      # why it applies to this assessment (our words, not ATLAS text)

    @property
    def url(self) -> str:
        section = "mitigations" if self.kind == "mitigation" else "techniques"
        return f"{ATLAS_SITE}/{section}/{self.id}"


def _t(id_: str, name: str, tactic: str, relevance: str) -> AtlasItem:
    return AtlasItem(id_, name, "technique", tactic, relevance)


def _m(id_: str, name: str, relevance: str) -> AtlasItem:
    return AtlasItem(id_, name, "mitigation", "", relevance)


VERIFIED: dict[str, AtlasItem] = {i.id: i for i in (
    _t("AML.T0015", "Evade AI Model", "Initial Access / Defense Evasion / Impact",
       "The effect measured: vessels the detector reported on the clean image are no longer reported."),
    _t("AML.T0043", "Craft Adversarial Data", "AI Attack Adaptation",
       "The perturbation is an optimised, magnitude-bounded change to the image."),
    _t("AML.T0043.000", "Craft Adversarial Data: White-Box Optimization", "AI Attack Adaptation",
       "Perturbation optimised directly on the evaluated model using its gradients."),
    _t("AML.T0043.002", "Craft Adversarial Data: Black-Box Transfer", "AI Attack Adaptation",
       "Perturbation optimised on a different (surrogate) model and applied to the evaluated model."),
    _t("AML.T0044", "Full AI Model Access", "AI Model Access",
       "The white-box test assumes complete knowledge of architecture and weights."),
    _t("AML.T0002.001", "Acquire Public AI Artifacts: Models", "Resource Development",
       "Both the evaluated model and the surrogate are openly published weights."),
    _m("AML.M0014", "Verify AI Artifacts",
       "Closest ATLAS mitigation to the checksum defence: compare cryptographic hashes with values from "
       "the authenticated publisher before use. ATLAS words it for models and datasets; here it is "
       "applied to the Sentinel-1 product fed to the model."),
    _m("AML.M0003", "Predictive AI Model Hardening",
       "Adversarial training and re-test, recommended where perturbation tests show losses."),
    _m("AML.M0015", "Predictive AI Adversarial Input Detection",
       "Screening inputs before inference, recommended where perturbation tests show losses."),
    _m("AML.M0009", "Predictive AI Multi-Sensor Fusion",
       "Cross-checking detections against an independent source (future work)."),
    _m("AML.M0008", "Validate AI Model",
       "What this assessment is: evaluation with adversarial test cases, to be repeated after model updates."),
)}

# Test type -> technique ids (order = order shown in the report).
TEST_TECHNIQUES: dict[str, list[str]] = {
    "white_box": ["AML.T0044", "AML.T0043.000", "AML.T0043", "AML.T0015"],
    "transfer": ["AML.T0002.001", "AML.T0043.002", "AML.T0043", "AML.T0015"],
    "speckle": [],       # natural variation, not an adversary technique
    "other_date": [],    # natural variation, not an adversary technique
    "checksum": [],      # a defence; see TEST_MITIGATIONS
}

# Test type -> mitigation ids the test gives evidence for.
TEST_MITIGATIONS: dict[str, list[str]] = {
    "checksum": ["AML.M0014"],
}

# Mitigations referenced by recommendations and by the assessment as a whole.
RECOMMENDATION_MITIGATIONS = ["AML.M0003", "AML.M0015", "AML.M0009", "AML.M0008"]

assert all(i in VERIFIED for ids in (*TEST_TECHNIQUES.values(), *TEST_MITIGATIONS.values(),
                                     RECOMMENDATION_MITIGATIONS) for i in ids)


def item(atlas_id: str) -> AtlasItem:
    return VERIFIED[atlas_id]


def techniques_for(test: str) -> list[str]:
    return list(TEST_TECHNIQUES.get(test, []))
