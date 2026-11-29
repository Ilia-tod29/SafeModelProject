"""Stream C: crafted perturbations. The toy model drives the runner; the published detector is
used only when its weights are present."""
import numpy as np
import pytest
import torch

from smp import common
from smp import contract as c
from smp.attacks import pgd, runner
from smp.models import load_detector
from smp.stress import transforms as T

VDS_WEIGHTS = c.DATA_DIR / "weights" / "ai2-vds-frcnn" / "best.pth"
needs_vds = pytest.mark.skipif(not VDS_WEIGHTS.exists(), reason="ai2-vds-frcnn weights not downloaded")


def _in_ball(x0, adv, eps):
    nz = x0 > 0
    return (adv.dtype == np.float32 and np.array_equal(adv, np.rint(adv)) and np.all(adv[~nz] == 0)
            and np.abs(common.to_db(adv[nz]) - common.to_db(x0[nz])).max() <= eps + 1e-6)


@pytest.fixture(scope="module")
def toy():
    return load_detector("smp-toy", device="cpu")


@pytest.fixture(scope="module")
def toy_b():
    det = load_detector("smp-toy", device="cpu", seed=1)
    det.card = det.card.model_copy(update={"model_id": "smp-toy-b"})
    return det


@pytest.fixture()
def dirs(tmp_path, monkeypatch):
    monkeypatch.setattr(common, "ARTIFACTS_DIR", tmp_path / "artifacts")
    monkeypatch.setattr(common, "DATA_DIR", tmp_path / "data")
    (tmp_path / "data" / "chips" / "s1").mkdir(parents=True)
    np.save(tmp_path / "data" / "chips" / "s1" / "c0.npy", T.synthetic_chip(size=160, n_ships=3, seed=3))
    return tmp_path


def test_project_to_product_stays_in_ball():
    rng = np.random.default_rng(0)
    x0 = np.rint(rng.uniform(0, 3000, (2, 64, 64))).astype(np.float32)
    x0[0, 0, :4] = 0
    adv = x0 * 10 ** (rng.uniform(-2, 2, x0.shape) / 20)      # up to 2 dB, projected to 1 dB
    assert _in_ball(x0, pgd.project_to_product(x0, adv, 1.0), 1.0)
    dark = np.array([[[1, 2, 5, 8]]], np.float32)             # plain rounding would leave the ball here
    assert np.array_equal(pgd.project_to_product(dark, dark * 1.12, 1.0), dark)


def test_vanish_loss_is_differentiable(toy):
    x = torch.from_numpy(T.synthetic_chip(size=160, n_ships=3, seed=3))[None].requires_grad_(True)
    loss = toy.vanish_loss(x, kappa=10.0)
    assert loss.dim() == 0 and float(loss.detach()) > 0
    loss.backward()
    assert float(x.grad.abs().sum()) > 0 and not toy.model.training


class _BrightPatch:
    """Stub detector whose only 'detection' is the brightness of one patch, so the optimum is known:
    the patch at the lower edge of the eps ball and every other pixel untouched."""
    device = "cpu"

    def __init__(self):
        self.ste_clip = False
        self.ste_seen = set()

    def vanish_loss(self, x, kappa=2.0):
        self.ste_seen.add(self.ste_clip)
        return (x[:, :, 20:40, 20:40] / 100.0).pow(2).sum()


def test_craft_reaches_the_known_optimum_inside_the_bound():
    x0 = common.quantise_dn(T.synthetic_chip(size=128, n_ships=2, seed=3))
    det = _BrightPatch()
    adv = pgd.craft(det, x0, 3.0, steps=10)
    assert _in_ball(x0, adv, 3.0)
    floor = np.ceil(x0 / 10 ** (3.0 / 20))
    assert np.array_equal(adv[:, 20:40, 20:40], floor[:, 20:40, 20:40])
    outside = np.ones(x0.shape, bool)
    outside[:, 20:40, 20:40] = False
    assert np.array_equal(adv[outside], x0[outside])
    assert det.ste_seen == {True} and det.ste_clip is False      # BPDA only while crafting
    assert np.array_equal(adv, pgd.craft(det, x0, 3.0, steps=10))  # deterministic
    with pytest.raises(ValueError):
        pgd.craft(det, x0, 0.0)


def test_white_box_run_validates(toy, dirs):
    run = runner.run_perturbation(toy, "s1", "c0", "white_box", levels=[2, 1], steps=2, kappa=10.0,
                                  score_threshold=0.0)
    back = c.Run.model_validate_json((dirs / "artifacts" / "runs" / run.run_id / "run.json").read_text())
    assert back.run_id == "smp-toy__c0__pgd" and back.kind == "perturbation" and back.name == "pgd"
    assert back.threat_model == "white_box" and back.surrogate_model_id is None
    assert back.survives_product_format is True and back.provenance == "mock"   # toy is never "real"
    assert [p.strength for p in back.sweep] == [1.0, 2.0]
    assert back.params["eps_db"] == 2.0 and back.params["crafted_on"] == "smp-toy"
    assert back.metrics.linf_db <= 2.0 and back.metrics.clean_count == len(back.detections_clean)
    assert all(d.status in ("retained", "vanished") for d in back.detections_clean)
    assert all(d.status in ("retained", "new") for d in back.detections_after)
    for k in ("clean", "after", "diff"):
        assert (dirs / "artifacts" / back.images[k]).stat().st_size > 0
    assert "perturb run smp-toy s1 c0 --threat white_box" in back.reproduce and "--no-history" in back.reproduce


def test_transfer_needs_a_different_surrogate_and_reuses_its_crafted_chip(toy, toy_b, dirs, monkeypatch):
    with pytest.raises(ValueError, match="surrogate"):
        runner.run_perturbation(toy, "s1", "c0", "transfer")
    with pytest.raises(ValueError, match="different"):
        runner.run_perturbation(toy, "s1", "c0", "transfer", surrogate=toy)
    kw = dict(levels=[2], steps=2, kappa=10.0, score_threshold=0.0)
    wb = runner.run_perturbation(toy_b, "s1", "c0", "white_box", write=False, **kw)
    assert wb.params["crafted_chips_from_cache"] == 0
    monkeypatch.setattr(pgd, "craft", lambda *a, **k: pytest.fail("the surrogate's crafted chip should be reused"))
    tr = runner.run_perturbation(toy, "s1", "c0", "transfer", surrogate=toy_b, **kw)
    assert tr.run_id == "smp-toy__c0__transfer-pgd" and tr.threat_model == "transfer"
    assert tr.surrogate_model_id == "smp-toy-b" and tr.params["crafted_on"] == "smp-toy-b"
    assert tr.params["crafted_chips_from_cache"] == 1 and "--surrogate smp-toy-b" in tr.reproduce
    c.Run.model_validate_json((dirs / "artifacts" / "runs" / tr.run_id / "run.json").read_text())


def test_cli(dirs):
    from typer.testing import CliRunner

    from smp.__main__ import app as root
    from smp.attacks.cli import app

    r = CliRunner().invoke(root, ["perturb", "--help"])
    assert r.exit_code == 0 and "white_box" in r.output
    r = CliRunner().invoke(app, ["run", "smp-toy", "s1", "nope", "--threat", "white_box", "--device", "cpu"])
    assert r.exit_code == 1 and "error" in r.output
    r = CliRunner().invoke(app, ["run", "smp-toy", "s1", "c0", "--threat", "transfer", "--device", "cpu"])
    assert r.exit_code != 0 and "surrogate" in r.output     # no default stand-in for the toy model
    assert CliRunner().invoke(app, ["batch", "smp-toy"]).exit_code == 1    # no chip index


@needs_vds
def test_vds_white_box_removes_synthetic_ships_without_new_ones():
    from tests.test_models import synth_chip

    vds = load_detector("ai2-vds-frcnn", device="cpu")
    vds.set_context(None)
    chip, pts = synth_chip()
    clean = common.predict_chip(vds, chip, 0.5)
    assert len(clean) == len(pts)
    adv = pgd.craft(vds, chip, 2.0, steps=20)
    assert _in_ball(chip, adv, 2.0) and vds.ste_clip is False   # BPDA switched back off
    m, _, _ = common.match_detections(clean, common.predict_chip(vds, adv, 0.5))
    assert m.vanished >= len(pts) - 1 and m.new_false == 0
