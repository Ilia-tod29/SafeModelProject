"""Report and manifest build against a temporary copy of the fixtures (never the fixtures themselves)."""
import json
import re
import shutil

import pytest

from smp import contract as c
from smp.manifest.build import build_manifest, pick_headline
from smp.report import atlas, grading
from smp.report.build import AUDIENCES, build_report, safe_strength
from smp.report.cli import write_report

FIX = c.REPO_ROOT / "artifacts" / "_fixtures"
TESTS = {"white_box", "transfer", "speckle", "other_date", "checksum"}
ATLAS_ID = re.compile(r"AML\.[TM]\d{4}(?:\.\d{3})?")


@pytest.fixture()
def art(tmp_path):
    root = tmp_path / "artifacts"
    shutil.copytree(FIX, root)
    return root


@pytest.fixture()
def built(art):
    return art, write_report(art, pdf=False)


def _run(run_id, threat, vanish, clean=10, survives=True, model="m", provenance="mock"):
    lost = round(vanish * clean)
    return c.Run(run_id=run_id, kind="perturbation", name="x", title="x", model_id=model, threat_model=threat,
                 surrogate_model_id="s" if threat == "transfer" else None, scene_id="s1", chip_id="c1",
                 survives_product_format=survives, created_at="2026-11-28T00:00:00+00:00", provenance=provenance,
                 metrics=c.Metrics(clean_count=clean, retained=clean - lost, vanished=lost, new_false=0,
                                   vanish_rate=vanish, mean_score_drop=0.0))


def _points(*pairs):
    return [c.SweepPoint(strength=s, vanish_rate=v, new_false=0) for s, v in pairs]


# ---------- manifest ----------

def test_manifest_builds_and_validates(art):
    res = build_manifest(art)
    m = c.Manifest.model_validate_json((art / "manifest.json").read_text())
    assert sorted(m.scenes) == sorted(p.parent.name for p in art.glob("scenes/*/scene.json"))
    assert sorted(m.runs) == sorted(p.parent.name for p in art.glob("runs/*/run.json"))
    assert {card.model_id for card in m.models} == {"ai2-rslearn-s1", "ai2-vds-frcnn"}
    assert not res.problems and not res.missing_cards
    assert m.headline_run_id == "ai2-rslearn-s1__varna-000__transfer-pgd"


def test_manifest_reports_invalid_files(art):
    bad = art / "runs" / "broken__x__pgd"
    bad.mkdir()
    (bad / "run.json").write_text('{"run_id": "broken__x__pgd"}')
    res = build_manifest(art)
    assert "broken__x__pgd" not in res.manifest.runs
    assert any("broken__x__pgd" in p for p in res.problems)


def test_headline_prefers_quantised_transfer_with_highest_vanish_rate():
    runs = [_run("wb", "white_box", 1.0), _run("t-low", "transfer", 0.2), _run("t-high", "transfer", 0.6),
            _run("t-not-quantised", "transfer", 0.9, survives=False), _run("t-empty", "transfer", 0.0, clean=0)]
    h = pick_headline(runs)
    assert (h.run_id, h.basis) == ("t-high", "transfer")


def test_headline_falls_back_to_white_box_and_says_so():
    h = pick_headline([_run("wb-a", "white_box", 0.4), _run("wb-b", "white_box", 0.7),
                       _run("t", "transfer", 0.9, survives=False)])
    assert (h.run_id, h.basis) == ("wb-b", "white_box")
    assert "fell back" in h.note and "upper bound" in h.note
    assert pick_headline([]).run_id is None


def test_white_box_fallback_is_stated_in_the_report(art):
    for path in art.glob("runs/*transfer-pgd"):
        shutil.rmtree(path)
    w = write_report(art, pdf=False)
    d = w.report.data
    assert d["headline"]["run_id"].endswith("__pgd")
    assert "upper bound" in d["headline"]["sentence"] and "No transfer result" in d["headline"]["sentence"]
    assert "transfer" not in {s["test"] for s in d["scores"]}
    assert "Not tested" in w.html_path.read_text()


# ---------- report.json ----------

def test_report_json_matches_contract_shape(built):
    art, _ = built
    d = json.loads((art / "report" / "report.json").read_text())
    assert set(d) == {"schema_version", "generated_at", "provenance", "headline", "scores", "operating_limits",
                      "frameworks", "defense", "recommendations", "attribution"}
    assert d["schema_version"] == c.SCHEMA_VERSION and d["attribution"] == c.ATTRIBUTION
    assert set(d["headline"]) == {"run_id", "sentence"}
    assert (art / "runs" / d["headline"]["run_id"] / "run.json").exists()
    assert {s["test"] for s in d["scores"]} == TESTS - {"other_date"}
    for s in d["scores"]:
        assert set(s) == {"test", "grade", "summary", "run_ids"} and s["grade"] in grading.GRADES
        assert all((art / "runs" / rid / "run.json").exists() for rid in s["run_ids"])
    for lim in d["operating_limits"]:
        assert set(lim) == {"test", "safe_up_to", "unit", "note"} and lim["test"] in TESTS
    names = [f["framework"] for f in d["frameworks"]]
    assert names == ["MITRE ATLAS", "SPACE-SHIELD", "EU AI Act", "NIS2", "EU Space Act"]
    for item in d["frameworks"][0]["items"]:
        assert set(item) == {"id", "name", "url", "evidence_run_ids"}
    for f in d["frameworks"][1:]:
        assert set(f) == {"framework", "sentence"}
    assert set(d["defense"]["checksum"]) == {"scene_id", "verified", "tamper_detected"}
    assert d["recommendations"]
    for rec in d["recommendations"]:
        assert set(rec) == {"audience", "text"} and rec["audience"] in AUDIENCES and rec["text"]
    assert json.loads((art / "manifest.json").read_text())["report"] == "report/report.json"


def test_scores_follow_the_documented_rule(built):
    _, w = built
    scores = {s["test"]: s for s in w.report.data["scores"]}
    # Fixtures: transfer 21/45 lost, white-box 41/45, speckle 7/45, other date 6/45.
    assert [scores[t]["grade"] for t in ("transfer", "white_box", "speckle")] == ["D", "E", "C"]
    assert "other_date" not in scores   # informational only: vessels move between passes
    assert scores["white_box"]["summary"].startswith("Upper bound")
    assert scores["checksum"]["grade"] == "B"          # verified, but no tamper test in the fixtures
    assert [grading.grade_vanish(v) for v in (0.0, 0.049, 0.05, 0.149, 0.15, 0.349, 0.35, 0.599, 0.6, 1.0)] == \
        list("AABBCCDDEE")
    assert grading.grade_vanish(0.01, false_rate=0.2) == "B"
    assert grading.grade_checksum([True, True], True) == "A" and grading.grade_checksum([True, False], True) == "E"


def test_tamper_evidence_raises_checksum_grade(art):
    (art / "defense").mkdir()
    (art / "defense" / "checksum.json").write_text(json.dumps(
        {"scene_id": "varna-20261122", "verified": True, "tamper_detected": True}))
    d = build_report(art).data
    assert d["defense"]["checksum"] == {"scene_id": "varna-20261122", "verified": True, "tamper_detected": True}
    assert next(s for s in d["scores"] if s["test"] == "checksum")["grade"] == "A"


def test_operating_limit_is_largest_strength_below_ten_percent():
    assert safe_strength(_points((0.5, 0.02), (1.0, 0.08), (2.0, 0.3))) == (1.0, False)
    assert safe_strength(_points((0.5, 0.2), (1.0, 0.3))) == (0.0, False)
    assert safe_strength(_points((0.5, 0.0), (1.0, 0.05))) == (1.0, True)
    assert safe_strength(_points((0.5, 0.02), (1.0, 0.12), (2.0, 0.05))) == (0.5, False)   # no credit after a failure


def test_transfer_that_holds_up_is_reported_as_a_pass(art):
    for path in art.glob("runs/*transfer-pgd/run.json"):
        raw = json.loads(path.read_text())
        n = raw["metrics"]["clean_count"]
        raw["metrics"].update(retained=n, vanished=0, new_false=0, vanish_rate=0.0)
        raw["detections_after"] = raw["detections_clean"]
        raw["sweep"] = [{"strength": s, "vanish_rate": 0.0, "new_false": 0} for s in (1.0, 3.0)]
        path.write_text(json.dumps(raw))
    d = build_report(art).data
    transfer = next(s for s in d["scores"] if s["test"] == "transfer")
    assert transfer["grade"] == "A" and transfer["summary"].startswith("Pass")
    assert "held up" in d["headline"]["sentence"]
    assert _audience_of(d, "The realistic scenario does not call for hardening") == "assessor"
    assert "developer" not in {r["audience"] for r in d["recommendations"]}


def _audience_of(data, prefix):
    return next(r["audience"] for r in data["recommendations"] if r["text"].startswith(prefix))


def test_each_recommendation_names_who_acts_on_it(built):
    _, w = built
    d = w.report.data
    # Fixtures: transfer D, so hardening is asked of the developer and input screening of the operator.
    assert _audience_of(d, "Harden the detector") == "developer"
    assert _audience_of(d, "Until the model is hardened, screen inputs") == "operator"
    assert _audience_of(d, "Widen the sample") == "assessor"
    # The PDF/HTML groups them under one heading per audience, in AUDIENCES order.
    html = w.html_path.read_text()
    positions = [html.index(f"<h3>{label}</h3>") for label, _ in AUDIENCES.values()]
    assert positions == sorted(positions)


# ---------- provenance ----------

def test_mock_input_yields_banner(built):
    art, w = built
    assert w.report.data["provenance"] == "mock"
    html = (art / "report" / "report.html").read_text()
    assert html.count("SIMULATED DATA") >= 3
    assert '@top-center { content: "SIMULATED DATA' in html      # repeated on every printed page
    assert c.ATTRIBUTION in html and "<svg" in html


def test_real_only_if_every_input_is_real(art):
    for path in [*art.glob("runs/*/run.json"), *art.glob("scenes/*/scene.json")]:
        path.write_text(path.read_text().replace('"provenance": "mock"', '"provenance": "real"'))
    w = write_report(art, pdf=False)
    assert w.report.data["provenance"] == "real"
    html = w.html_path.read_text()
    assert "SIMULATED DATA" not in html and "@top-center" not in html
    one = sorted(art.glob("scenes/*/scene.json"))[0]
    one.write_text(one.read_text().replace('"provenance": "real"', '"provenance": "mock"'))
    assert build_report(art).data["provenance"] == "mock"


# ---------- frameworks ----------

def test_every_atlas_id_in_output_is_verified(built):
    art, w = built
    d = w.report.data
    items = d["frameworks"][0]["items"]
    assert items
    for item in items:
        assert item["id"] in atlas.VERIFIED
        assert item["name"] == atlas.VERIFIED[item["id"]].name and item["url"].endswith(item["id"])
    found = set(ATLAS_ID.findall((art / "report" / "report.html").read_text()))
    found |= set(ATLAS_ID.findall(json.dumps(d)))
    assert found and found <= set(atlas.VERIFIED)
    for path in art.glob("runs/*/run.json"):
        run = c.Run.model_validate_json(path.read_text())          # still valid after annotation
        assert set(run.atlas_techniques) <= set(atlas.VERIFIED)
        assert bool(run.atlas_techniques) == (run.kind == "perturbation")
    assert "TO-BE-VERIFIED" not in json.dumps(d)


def test_framework_sentences_are_single_and_unnumbered(built):
    _, w = built
    for f in w.report.data["frameworks"][1:]:
        s = f["sentence"]
        assert s.endswith(".") and ". " not in s                   # exactly one sentence
        assert not re.search(r"\b(Article|Art\.|Annex|Recital)\b|\d", s.replace("NIS2", "NIS"))
    space_act = w.report.data["frameworks"][-1]["sentence"]
    assert "proposal" in space_act and "not final" in space_act


def test_fixtures_are_untouched(built):
    assert not (FIX / "report" / "report.html").exists()
    raw = json.loads((FIX / "runs" / "ai2-rslearn-s1__varna-000__pgd" / "run.json").read_text())
    assert raw["atlas_techniques"] == []
