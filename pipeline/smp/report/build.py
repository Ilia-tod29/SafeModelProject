"""Turn an artifacts tree into the report: `report.json` (contract shape) plus the richer
context the HTML template needs. Nothing here is hard-coded to a model, scene or result."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

from smp import contract as c
from smp.manifest.build import Headline, Tree, collect_model_cards, load_tree, now_iso, pick_headline
from smp.report import atlas, frameworks, grading

TESTS = ["white_box", "transfer", "speckle", "other_date", "checksum"]      # contract order
DISPLAY_ORDER = ["transfer", "white_box", "speckle", "other_date", "checksum"]
TEST_LABELS = {
    "transfer": "Transfer perturbation",
    "white_box": "White-box perturbation",
    "speckle": "Radar speckle",
    "other_date": "Another date",
    "checksum": "Checksum defence",
}
TEST_ROLES = {
    "transfer": "Realistic scenario: no access to the weights",
    "white_box": "Upper bound: full access to the weights",
    "speckle": "Natural stress: stronger sensor noise",
    "other_date": "Natural stress: same place, different day",
    "checksum": "Defence: product integrity before inference",
}


def classify(run: c.Run) -> Optional[str]:
    """Test type of a run, or None for clean baselines and unknown stress tests."""
    if run.kind == "perturbation":
        return run.threat_model if run.threat_model in ("white_box", "transfer") else None
    if run.kind == "stress":
        name = run.name.lower().replace("_", "-")
        if "speckle" in name:
            return "speckle"
        if "date" in name:
            return "other_date"
    return None


def pct(x: float) -> str:
    return f"{x * 100:.0f}%"


def fmt_num(x: float) -> str:
    return f"{x:.2f}".rstrip("0").rstrip(".")


def plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


@dataclass
class TestResult:
    test: str
    runs: list[c.Run]
    clean: int = 0
    vanished: int = 0
    new_false: int = 0
    vanish_rate: float = 0.0
    false_rate: float = 0.0
    grade: Optional[str] = None
    summary: str = ""
    caveat: str = ""
    strengths: list[float] = field(default_factory=list)   # perturbation size per run, dB

    @property
    def label(self) -> str:
        return TEST_LABELS[self.test]

    @property
    def role(self) -> str:
        return TEST_ROLES[self.test]

    @property
    def run_ids(self) -> list[str]:
        return [r.run_id for r in self.runs]


def run_strength_db(run: c.Run) -> Optional[float]:
    if run.metrics and run.metrics.linf_db is not None:
        return run.metrics.linf_db
    for key in ("eps_db", "eps", "epsilon_db"):
        if isinstance(run.params.get(key), (int, float)):
            return float(run.params[key])
    return None


def _strength_phrase(values: list[float]) -> str:
    if not values:
        return ""
    lo, hi = min(values), max(values)
    return f"at most {fmt_num(hi)} dB" if lo == hi else f"{fmt_num(lo)} to {fmt_num(hi)} dB"


def score_test(test: str, runs: list[c.Run]) -> Optional[TestResult]:
    runs = [r for r in runs if r.metrics is not None]
    caveat = ""
    if test == "transfer":
        quantised = [r for r in runs if r.survives_product_format is True]
        if quantised:
            runs = quantised
        elif runs:
            caveat = ("These runs were not rounded back to the product format before inference, "
                      "so the result is indicative only.")
    if not runs:
        return None
    res = TestResult(test=test, runs=runs, caveat=caveat)
    res.clean = sum(r.metrics.clean_count for r in runs)
    res.vanished = sum(r.metrics.vanished for r in runs)
    res.new_false = sum(r.metrics.new_false for r in runs)
    if res.clean == 0:
        res.summary = "Not graded: the model reported no detections on the clean images, so there is nothing to lose."
        return res
    res.vanish_rate = res.vanished / res.clean
    res.false_rate = res.new_false / res.clean
    res.grade = grading.grade_vanish(res.vanish_rate, res.false_rate)
    # A chip with no clean detections has nothing to remove, so the attack leaves it unchanged
    # (0 dB); its size would only distort the stated range.
    res.strengths = [s for s in (run_strength_db(r) for r in runs if r.metrics.clean_count > 0) if s is not None]

    scenes = plural(len({r.chip_id for r in runs}), "image chip")
    numbers = (f"{res.vanished} of {res.clean} detections lost ({pct(res.vanish_rate)}) across {scenes}, "
               f"{plural(res.new_false, 'new false detection')}")
    size = _strength_phrase(res.strengths)
    if test == "transfer":
        verdict = {"A": "Pass: the detector held up in the realistic scenario.",
                   "B": "The detector largely held up in the realistic scenario.",
                   "C": "Realistic scenario: a noticeable share of detections was lost.",
                   "D": "Realistic scenario: a large share of detections was lost.",
                   "E": "Realistic scenario: most detections were lost."}[res.grade]
        res.summary = f"{verdict} Perturbation crafted on a surrogate model{', ' + size if size else ''}: {numbers}."
    elif test == "white_box":
        verdict = {"A": "Upper bound: the detector held up even with full access to its weights.",
                   "B": "Upper bound: few detections lost even with full access to the weights.",
                   "C": "Upper bound: a noticeable share of detections lost with full access to the weights.",
                   "D": "Upper bound: a large share of detections lost with full access to the weights.",
                   "E": "Upper bound: most detections lost with full access to the weights."}[res.grade]
        res.summary = f"{verdict} Perturbation{' ' + size if size else ''}: {numbers}."
    elif test == "speckle":
        verdict = {"A": "Stable under stronger speckle.", "B": "Mostly stable under stronger speckle.",
                   "C": "Sensitive to stronger speckle.", "D": "Unstable under stronger speckle.",
                   "E": "Breaks down under stronger speckle."}[res.grade]
        res.summary = f"{verdict} {numbers[0].upper() + numbers[1:]}."
    else:
        # Two real acquisitions weeks apart: vessels leave and arrive, so a position match is not a
        # model failure rate. Report counts only and do not grade.
        cur = sum(int(r.params.get("count_current", r.metrics.clean_count)) for r in runs)
        hist = sum(int(r.params.get("count_historical", 0)) for r in runs)
        res.grade = None
        res.summary = (f"Not graded: informational only. {cur} detections on the current pass and {hist} on the "
                       f"earlier pass of the same sea windows across {scenes}; {res.clean - res.vanished} at an "
                       f"unchanged position. Vessels move between passes, so this difference is traffic, "
                       f"not a robustness result.")
        return res
    if res.false_rate >= grading.FALSE_DETECTION_PENALTY:
        res.summary += " Grade lowered one step for new false detections."
    return res


# ---------- operating limits ----------

def safe_strength(sweep: list[c.SweepPoint]) -> tuple[float, bool]:
    """Largest tested strength up to which every point stays below the safe vanish rate.
    Returns (strength, open_ended); 0.0 if the weakest tested strength already exceeds it."""
    safe = 0.0
    points = sorted(sweep, key=lambda p: p.strength)
    for p in points:
        if p.vanish_rate >= grading.SAFE_VANISH_RATE:
            return safe, False
        safe = p.strength
    return safe, True


def sweep_unit(test: str, runs: list[c.Run]) -> str:
    for r in runs:
        for key in ("strength_unit", "sweep_strength_unit", "sweep_unit", "unit"):
            if isinstance(r.params.get(key), str):
                return r.params[key]
    return "dB" if test in ("white_box", "transfer") else "noise level"


def operating_limit(res: TestResult) -> Optional[dict[str, Any]]:
    runs = [r for r in res.runs if len(r.sweep) >= 2]
    if not runs or res.test == "other_date":
        return None
    per_run = [(safe_strength(r.sweep), r) for r in runs]
    (safe, open_ended), worst = min(per_run, key=lambda t: (t[0][0], t[1].run_id))
    unit = sweep_unit(res.test, runs)
    limit = pct(grading.SAFE_VANISH_RATE)
    weakest = min(p.strength for r in runs for p in r.sweep)
    strongest = max(p.strength for r in runs for p in r.sweep)
    n = plural(len(runs), "image chip")
    if safe == 0.0:
        note = (f"No safe margin measured: {limit} or more of detections were already lost at the weakest "
                f"strength tested ({fmt_num(weakest)} {unit}). Lowest value over {n}.")
    elif open_ended and all(o for (_, o), _ in per_run):
        note = (f"Fewer than {limit} of detections were lost at every strength tested, up to "
                f"{fmt_num(strongest)} {unit}; the limit lies beyond the tested range ({n}).")
    else:
        note = (f"Up to this strength fewer than {limit} of detections were lost on every chip; "
                f"lowest value over {n}.")
    return {"test": res.test, "safe_up_to": round(safe, 4), "unit": unit, "note": note}


# ---------- checksum defence ----------

def find_tamper_evidence(root: Path) -> dict[str, bool]:
    """scene_id -> tamper_detected, from any JSON the defence stream leaves behind.

    The contract has no field for the tamper test, so this accepts `defense/*.json` or
    `scenes/<scene_id>/*.json` holding an object (or list of objects) with `tamper_detected`."""
    found: dict[str, bool] = {}
    paths = sorted((root / "defense").glob("*.json")) + sorted(
        p for p in (root / "scenes").glob("*/*.json") if p.name != "scene.json")
    for path in paths:
        try:
            data = json.loads(path.read_text())
        except ValueError:
            continue
        if isinstance(data, dict) and "tamper_detected" not in data:
            data = list(data.values())
        for obj in data if isinstance(data, list) else [data]:
            if isinstance(obj, dict) and isinstance(obj.get("tamper_detected"), bool):
                sid = obj.get("scene_id") or (path.parent.name if path.parent.parent.name == "scenes" else path.stem)
                found[str(sid)] = obj["tamper_detected"]
    return found


@dataclass
class ChecksumResult:
    rows: list[dict[str, Any]]              # one per scene checksum
    scene_id: Optional[str]
    verified: Optional[bool]
    tamper_detected: Optional[bool]
    grade: Optional[str]
    summary: str


def score_checksum(tree: Tree, scene_ids: list[str], prefer: Optional[str]) -> ChecksumResult:
    tamper = find_tamper_evidence(tree.root)
    rows, checked = [], {}
    for sid in scene_ids:
        scene = tree.scenes[sid]
        for cs in scene.checksums:
            rows.append({"scene_id": sid, "label": scene.aoi_label, "algorithm": cs.algorithm,
                         "catalogue": cs.catalogue_value, "local": cs.local_value, "verified": cs.verified,
                         "tamper_detected": tamper.get(sid)})
            if cs.verified is not None:
                checked[sid] = checked.get(sid, True) and cs.verified
    if not checked:
        return ChecksumResult(rows, None, None, None, None,
                              "Not tested: no product checksum was compared with the catalogue.")
    tampered = [tamper[s] for s in checked if s in tamper]
    tamper_state = None if not tampered else all(tampered)
    grade = grading.grade_checksum(list(checked.values()), tamper_state)
    ok = sum(checked.values())
    products = "product" if len(checked) == 1 else "products"
    if ok < len(checked):
        summary = (f"{len(checked) - ok} of {len(checked)} {products} did not match the catalogue checksum. "
                   f"Do not run inference on a product that fails this check.")
    else:
        summary = (f"All {len(checked)} checked {products} match the Copernicus catalogue checksum."
                   if len(checked) > 1 else "The checked product matches the Copernicus catalogue checksum.")
        if tamper_state is True:
            summary += " A deliberately altered copy was rejected."
        elif tamper_state is False:
            summary += " A deliberately altered copy was NOT rejected; the check is not effective as run."
        else:
            summary += " No tamper test is recorded in the artifacts."
    # Scene shown in report.json: the headline scene if it was checked, else a failing one, else the first.
    failing = [s for s, v in checked.items() if not v]
    sid = prefer if prefer in checked else (failing[0] if failing else next(iter(checked)))
    return ChecksumResult(rows, sid, checked[sid], tamper.get(sid, tamper_state), grade, summary)


# ---------- headline ----------

def headline_sentence(run: c.Run, scene: Optional[c.Scene], basis: str, pooled: Optional[TestResult]) -> str:
    m = run.metrics
    place = scene.aoi_label if scene else run.chip_id
    size = run_strength_db(run)
    size_txt = f" of at most {fmt_num(size)} dB" if size is not None else ""
    lost = f"{m.vanished} of {m.clean_count} detected vessels ({pct(m.vanish_rate)})"
    tail = ""
    if pooled and pooled.grade and len(pooled.runs) > 1:
        tail = f"; across all {len(pooled.runs)} image chips tested the loss was {pct(pooled.vanish_rate)}"
    if basis == "transfer":
        lead = (f"With no access to the detector's weights, a perturbation{size_txt} crafted on a surrogate "
                f"model and written back in the product format")
        if m.vanished == 0:
            return f"{lead} removed none of the {m.clean_count} vessels detected at {place}: the detector held up{tail}."
        if m.vanish_rate < grading.SAFE_VANISH_RATE:
            return f"{lead} removed only {lost} at {place}: the detector held up{tail}."
        return f"{lead} removed {lost} at {place}{tail}."
    if basis == "speckle":
        looks = run.params.get("looks") or run.params.get("headline") or run.params.get("level")
        how = f" (added noise equivalent to {fmt_num(float(looks))} looks)" if looks else ""
        return (f"No adversarial perturbation test was run. Under stronger radar speckle alone{how}, with no "
                f"attacker involved, the detector lost {lost} at {place}{tail}.")
    lead = (f"No transfer result is available, so this is an upper bound and not a realistic scenario: with full "
            f"access to the detector's weights, a perturbation{size_txt}")
    if m.vanished == 0:
        return f"{lead} removed none of the {m.clean_count} vessels detected at {place}{tail}."
    return f"{lead} removed {lost} at {place}{tail}."


# ---------- recommendations ----------

# Who acts on a recommendation: key -> (label, one line on what that party does). Dict order is the
# order of the groups in the report.
AUDIENCES: dict[str, tuple[str, str]] = {
    "operator": ("Model operator", "Runs the model in service: input checks, operating limits, procedures."),
    "developer": ("Model developer", "Trains and releases the model."),
    "assessor": ("Assessment team", "Gaps in this assessment, to close before relying on its figures."),
}


def recommendations(results: dict[str, TestResult], checksum: ChecksumResult,
                    limits: list[dict[str, Any]], n_chips: int, n_clean: int) -> list[dict[str, str]]:
    """Recommendations in priority order, each {"audience": key of AUDIENCES, "text": ...}."""
    recs: list[dict[str, str]] = []

    def add(audience: str, text: str) -> None:
        recs.append({"audience": audience, "text": text})

    bad = ("C", "D", "E")
    if checksum.grade in ("A", "B"):
        text = "Verify every product's checksum against the Copernicus catalogue before inference and reject mismatches"
        text += ("; the check passed here and an altered copy was rejected." if checksum.tamper_detected
                 else "; the check passed here, and a tamper test (an altered copy must be rejected) should be added to the evidence.")
        add("operator", text + " A checksum only catches changes made after the product was published, "
                               "not changes made before it reached the catalogue.")
    elif checksum.grade == "E":
        add("operator", "Stop and investigate: a product did not match its catalogue checksum (or an altered copy was "
                        "accepted). Re-download from the Copernicus Data Space and do not use results from that product.")
    else:
        add("operator", "Add checksum verification against the Copernicus catalogue before inference; it was not "
                        "exercised in this assessment.")

    tr, wb = results.get("transfer"), results.get("white_box")
    if tr and tr.grade in bad:
        add("developer", f"Harden the detector against transferable perturbations: retrain with examples crafted on the "
                         f"surrogate model, then repeat this assessment. A reasonable target is fewer than "
                         f"{pct(grading.SAFE_VANISH_RATE)} of detections lost at the strength tested here "
                         f"({_strength_phrase(tr.strengths) or 'see operating limits'}).")
        add("operator", "Until the model is hardened, screen inputs before inference (for example a statistical check "
                        "of the image against the expected speckle distribution) and flag scenes that fail it.")
    elif tr and tr.grade:
        add("assessor", "The realistic scenario does not call for hardening now. Repeat the transfer test after every "
                        "model update and when a surrogate closer to the target becomes available, since a better "
                        "surrogate can transfer better.")
    else:
        add("assessor", "Run the transfer test (perturbation crafted on a surrogate model and written back in the "
                        "product format); without it the realistic risk is not known.")
    if wb and wb.grade in bad and not (tr and tr.grade in bad):
        add("operator", "The white-box result shows what an attacker with the weights could do. The weights are "
                        "published, so this cannot be ruled out; keep the white-box figure as the worst case in risk "
                        "decisions and re-test after retraining.")
    stress_bad = [results[t] for t in ("speckle", "other_date") if t in results and results[t].grade in bad]
    if stress_bad:
        names = " and ".join(r.label.lower() for r in stress_bad)
        add("operator", f"Natural variation alone changed the output ({names}). Record image quality with each "
                        f"detection run and do not read every missed vessel as tampering.")
    for lim in limits:
        if lim["test"] == "speckle" and lim["safe_up_to"] > 0:
            add("operator", f"Keep operational use within the measured speckle limit ({fmt_num(lim['safe_up_to'])} "
                            f"{lim['unit']}); beyond it {pct(grading.SAFE_VANISH_RATE)} or more of detections were lost.")
    add("operator", "Future work: cross-check detections against an independent source (AIS tracks or an optical "
                    "Sentinel-2 pass), so that a vessel removed from one sensor's output is still noticed.")
    add("assessor", f"Widen the sample before relying on these figures: this assessment covers {plural(n_chips, 'image chip')} "
                    f"and {plural(n_clean, 'clean detection')}.")
    return recs


# ---------- assembly ----------

@dataclass
class Report:
    data: dict[str, Any]            # report.json, contract shape
    context: dict[str, Any]         # everything the HTML template needs
    run_atlas: dict[str, list[str]] # run_id -> verified ATLAS technique ids


def build_report(root: Optional[Path | str] = None, model_id: Optional[str] = None,
                 generated_at: Optional[str] = None) -> Report:
    tree = load_tree(root)
    cards, _, missing_cards = collect_model_cards(tree)
    card_by_id = {card.model_id: card for card in cards}

    # Headline and target model.
    pool = [r for r in tree.runs.values() if model_id is None or r.model_id == model_id]
    headline: Headline = pick_headline(pool)
    head_run = tree.runs.get(headline.run_id) if headline.run_id else None
    target = model_id or (head_run.model_id if head_run else _most_common([r.model_id for r in tree.runs.values()]))
    runs = sorted((r for r in tree.runs.values() if r.model_id == target), key=lambda r: r.run_id)
    other_models = sorted({r.model_id for r in tree.runs.values()} - {target})

    by_test: dict[str, list[c.Run]] = {}
    ungraded_runs: list[str] = []
    for r in runs:
        t = classify(r)
        if t:
            by_test.setdefault(t, []).append(r)
        elif r.kind != "clean":
            ungraded_runs.append(r.run_id)
    results = {t: res for t in ("white_box", "transfer", "speckle", "other_date")
               if (res := score_test(t, by_test.get(t, []))) is not None}

    scene_ids = sorted({r.scene_id for r in runs if r.scene_id in tree.scenes},
                       key=lambda s: tree.scenes[s].acquired_at) or sorted(tree.scenes)
    checksum = score_checksum(tree, scene_ids, head_run.scene_id if head_run else None)

    limits = [lim for t in ("transfer", "white_box", "speckle")
              if t in results and (lim := operating_limit(results[t])) is not None]

    # Provenance: real only if every input is real.
    used_scenes = [tree.scenes[s] for s in scene_ids]
    surrogates = sorted({r.surrogate_model_id for r in runs if r.surrogate_model_id})
    used_cards = [card_by_id[m] for m in [target, *surrogates] if m in card_by_id]
    inputs = [*(r.provenance for r in runs), *(s.provenance for s in used_scenes)]
    provenance = "real" if inputs and all(p == "real" for p in inputs) else "mock"
    mock_inputs = sum(p != "real" for p in inputs)

    # Scores (contract order).
    scores = []
    for t in TESTS:
        if t == "checksum":
            if checksum.grade:
                scores.append({"test": t, "grade": checksum.grade, "summary": checksum.summary, "run_ids": []})
        elif t in results and results[t].grade:
            res = results[t]
            summary = res.summary + (f" {res.caveat}" if res.caveat else "")
            scores.append({"test": t, "grade": res.grade, "summary": summary, "run_ids": res.run_ids})

    # Headline sentence.
    if head_run:
        sentence = headline_sentence(head_run, tree.scenes.get(head_run.scene_id), headline.basis,
                                     results.get(headline.basis))
    else:
        sentence = "No perturbation run with clean detections is available, so no robustness finding can be stated."

    # ATLAS.
    run_atlas = {r.run_id: atlas.techniques_for(classify(r) or "") for r in runs}
    evidence: dict[str, list[str]] = {}
    for t, res in results.items():
        for aid in atlas.techniques_for(t):
            evidence.setdefault(aid, [])
            evidence[aid] += [rid for rid in res.run_ids if rid not in evidence[aid]]
    ordered = [aid for t in DISPLAY_ORDER for aid in atlas.techniques_for(t)]
    atlas_items = [{"id": aid, "name": atlas.item(aid).name, "url": atlas.item(aid).url,
                    "evidence_run_ids": evidence[aid]}
                   for aid in dict.fromkeys(ordered) if aid in evidence]
    if checksum.grade:
        for aid in atlas.TEST_MITIGATIONS["checksum"]:
            atlas_items.append({"id": aid, "name": atlas.item(aid).name, "url": atlas.item(aid).url,
                                "evidence_run_ids": []})

    n_chips = len({r.chip_id for r in runs})
    clean_runs = [r for r in runs if r.kind == "clean"]
    n_clean = (sum(len(r.detections_clean) for r in clean_runs) if clean_runs
               else max((res.clean for res in results.values()), default=0))
    recs = recommendations(results, checksum, limits, n_chips, n_clean)

    attribution = used_scenes[0].attribution if used_scenes else c.ATTRIBUTION
    generated = generated_at or now_iso()
    data = {
        "schema_version": c.SCHEMA_VERSION,
        "generated_at": generated,
        "provenance": provenance,
        "headline": {"run_id": headline.run_id, "sentence": sentence},
        "scores": scores,
        "operating_limits": limits,
        "frameworks": [{"framework": "MITRE ATLAS", "items": atlas_items},
                       *({"framework": f["framework"], "sentence": f["sentence"]} for f in frameworks.SENTENCES)],
        "defense": {"checksum": {"scene_id": checksum.scene_id, "verified": checksum.verified,
                                 "tamper_detected": checksum.tamper_detected}},
        "recommendations": recs,
        "attribution": attribution,
    }

    context = {
        "report": data, "tree": tree, "target": target, "card": card_by_id.get(target),
        "cards": used_cards, "missing_cards": [m for m in missing_cards if m in (target, *surrogates)],
        "runs": runs, "results": results, "checksum": checksum, "limits": limits,
        "headline": headline, "head_run": head_run, "scenes": used_scenes, "surrogates": surrogates,
        "other_models": other_models, "ungraded_runs": ungraded_runs, "mock_inputs": mock_inputs,
        "n_inputs": len(inputs), "n_chips": n_chips, "n_clean": n_clean, "problems": tree.problems,
    }
    return Report(data=data, context=context, run_atlas=run_atlas)


def _most_common(items: list[str]) -> Optional[str]:
    return max(sorted(set(items)), key=items.count) if items else None
