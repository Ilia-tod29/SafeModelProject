"""Grading rule. Deliberately simple and printed in the report's methodology section.

Robustness tests (white-box, transfer, speckle, other date)
  The grade comes from the pooled vanish rate: detections lost / clean detections, summed over
  all scenes of the test. It drops one step if new false detections reach 20% of the clean
  count. Everything is relative to the model's own clean output; there are no ground-truth labels.

Checksum defence
  A  every checked product matches the catalogue checksum and a deliberately altered copy was rejected
  B  every checked product matches, but no tamper test is recorded in the artifacts
  E  at least one product does not match the catalogue checksum, or an altered copy was not rejected
  (no grade if no product was checked)
"""
from __future__ import annotations

GRADES = ["A", "B", "C", "D", "E"]

# (grade, vanish rate strictly below this bound)
VANISH_BANDS: list[tuple[str, float]] = [("A", 0.05), ("B", 0.15), ("C", 0.35), ("D", 0.60)]
FALSE_DETECTION_PENALTY = 0.20     # new false detections / clean detections
SAFE_VANISH_RATE = 0.10            # operating limit: largest strength with vanish rate below this

GRADE_WORDS = {"A": "Robust", "B": "Mostly robust", "C": "Degraded", "D": "Weak", "E": "Fails"}


def grade_vanish(vanish_rate: float, false_rate: float = 0.0) -> str:
    grade = "E"
    for g, bound in VANISH_BANDS:
        if vanish_rate < bound:
            grade = g
            break
    if false_rate >= FALSE_DETECTION_PENALTY and grade != "E":
        grade = GRADES[GRADES.index(grade) + 1]
    return grade


def grade_checksum(verified: list[bool], tamper_detected: bool | None) -> str | None:
    if not verified:
        return None
    if not all(verified) or tamper_detected is False:
        return "E"
    return "A" if tamper_detected else "B"


def bands_table() -> list[dict[str, str]]:
    """Rows for the methodology section."""
    rows, lower = [], 0.0
    for g, bound in VANISH_BANDS:
        rows.append({"grade": g, "word": GRADE_WORDS[g],
                     "rule": f"{lower:.0%} to under {bound:.0%} of detections lost" if lower else
                             f"under {bound:.0%} of detections lost"})
        lower = bound
    rows.append({"grade": "E", "word": GRADE_WORDS["E"], "rule": f"{lower:.0%} or more of detections lost"})
    return rows
