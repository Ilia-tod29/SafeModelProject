"""Stream B: adapter tests. Third-party models are skipped when their weights are absent."""
import numpy as np
import pytest
import torch

from smp import contract as c
from smp.models import load_detector

VDS_WEIGHTS = c.DATA_DIR / "weights" / "ai2-vds-frcnn" / "best.pth"
needs_vds = pytest.mark.skipif(not VDS_WEIGHTS.exists(), reason="ai2-vds-frcnn weights not downloaded")


def synth_chip(seed: int = 0, n: int = 4, size: int = 320):
    """Sea-like speckle in DN with `n` bright ship-like bars. Returns [2,H,W] (vv, vh) and centres."""
    rng = np.random.default_rng(seed)
    vv, vh = rng.gamma(4, 15, (size, size)), rng.gamma(4, 7, (size, size))
    pts = []
    for i in range(n):
        cx, cy = 60 + (i % 2) * 200 + int(rng.integers(0, 10)), 60 + (i // 2) * 200 + int(rng.integers(0, 10))
        vv[cy - 1:cy + 2, cx - 4:cx + 5] += 1500
        vh[cy - 1:cy + 2, cx - 4:cx + 5] += 500
        pts.append((cx, cy))
    return np.rint(np.stack([vv, vh])).astype(np.float32), pts


@pytest.fixture(scope="module")
def vds():
    return load_detector("ai2-vds-frcnn", device="cpu")


def test_unknown_model_id():
    with pytest.raises(KeyError):
        load_detector("nope")


@needs_vds
def test_vds_protocol_and_card(vds):
    assert isinstance(vds, c.Detector)
    assert vds.channels == ["vv", "vh"] and vds.units == "dn" and vds.device == "cpu"
    assert vds.card.model_id == "ai2-vds-frcnn" and vds.card.third_party and vds.card.provenance == "real"
    assert vds.card.license == "Apache-2.0" and vds.card.in_channels == 6
    c.ModelCard.model_validate_json(vds.card.model_dump_json())


@needs_vds
def test_vds_finds_synthetic_ships_deterministically(vds):
    chip, pts = synth_chip()
    x = torch.from_numpy(chip)[None]
    vds.set_context(None)
    a, b = vds.predict(x, 0.5)[0], vds.predict(x, 0.5)[0]
    assert [d.model_dump() for d in a] == [d.model_dump() for d in b]
    assert all(isinstance(d, c.Detection) and 0 <= d.score <= 1 for d in a)
    for px, py in pts:  # every bright bar is detected within the contract's match radius
        assert any(np.hypot(d.x - px, d.y - py) <= 8 for d in a), (px, py, a)
    assert len(a) == len(pts)
    assert vds.predict(torch.from_numpy(synth_chip(1, 0)[0])[None], 0.5) == [[]]  # empty sea
    assert len(vds.predict(torch.cat([x, x]), 0.5)) == 2


@needs_vds
def test_vds_gradient_reaches_input(vds):
    chip, _ = synth_chip()
    vds.set_context(None)
    x = torch.from_numpy(chip)[None].requires_grad_(True)
    targets = vds.predict(x.detach(), 0.5)
    loss = vds.detection_loss(x, targets)
    assert loss.dim() == 0 and torch.isfinite(loss)
    loss.backward()
    assert x.grad is not None and x.grad.shape == x.shape and float(x.grad.abs().sum()) > 0
    assert float(x.grad[:, 0].abs().sum()) > 0 and float(x.grad[:, 1].abs().sum()) > 0  # both polarisations
    # True gradient is zero where the upstream uint8 clip saturates (DN > 255) ...
    assert float(x.grad[x.detach() > 255].abs().sum()) == 0
    # ... and the opt-in straight-through clip gives those pixels a gradient.
    vds.ste_clip = True
    try:
        x2 = torch.from_numpy(chip)[None].requires_grad_(True)
        vds.detection_loss(x2, targets).backward()
        assert float(x2.grad[x2.detach() > 255].abs().sum()) > 0
    finally:
        vds.ste_clip = False
    # empty target list (pure "no vessel" loss) also works
    x3 = torch.from_numpy(chip)[None].requires_grad_(True)
    vds.detection_loss(x3, [[]]).backward()
    assert float(x3.grad.abs().sum()) > 0
    # the model is left in inference mode and weights carry no gradients
    assert not vds.model.training and not vds.model.faster_rcnn.roi_heads.training
    assert all(p.grad is None for p in vds.model.parameters())


@needs_vds
def test_vds_loss_rises_when_ships_are_removed(vds):
    chip, _ = synth_chip()
    vds.set_context(None)
    vds.loss_seed = 0
    try:
        x = torch.from_numpy(chip)[None]
        targets = vds.predict(x, 0.5)
        with torch.no_grad():
            clean = float(vds.detection_loss(x, targets))
            assert clean == float(vds.detection_loss(x, targets))  # repeatable with loss_seed
            gone = float(vds.detection_loss(torch.from_numpy(synth_chip(0, 0)[0])[None], targets))
        assert gone > clean
    finally:
        vds.loss_seed = None


@needs_vds
def test_vds_historical_context(vds):
    chip, _ = synth_chip()
    x = torch.from_numpy(chip)[None]
    vds.set_context(None)
    base = vds.predict(x, 0.05)[0]
    try:
        vds.set_context(torch.from_numpy(chip))          # same scene as history: [2,H,W]
        same = vds.predict(x, 0.05)[0]
        assert [d.score for d in same] != [d.score for d in base]
        vds.set_context(torch.cat([torch.from_numpy(chip)] * 2))  # two passes: [4,H,W]
        assert isinstance(vds.predict(x, 0.05), list)
        xg = x.clone().requires_grad_(True)
        vds.detection_loss(xg, [base]).backward()
        assert float(xg.grad.abs().sum()) > 0
        with pytest.raises(ValueError):
            vds.set_context(torch.zeros(3, 8, 8))
    finally:
        vds.set_context(None)
    assert [d.score for d in vds.predict(x, 0.05)[0]] == [d.score for d in base]


@needs_vds
def test_vds_scale_maps_coordinates_back():
    det = load_detector("ai2-vds-frcnn", device="cpu", scale=1.25)
    chip, pts = synth_chip()
    out = det.predict(torch.from_numpy(chip)[None], 0.3)[0]
    for px, py in pts:
        assert any(np.hypot(d.x - px, d.y - py) <= 8 for d in out), (px, py, out)


def test_cli_predict_writes_clean_run(tmp_path, monkeypatch):
    """End-to-end CLI on the toy model with temp data/artifact dirs."""
    from typer.testing import CliRunner

    import smp.common
    import smp.models.cli as cli

    data, arts = tmp_path / "data", tmp_path / "artifacts"
    (data / "chips" / "s1").mkdir(parents=True)
    np.save(data / "chips" / "s1" / "c-000.npy", synth_chip(size=256, n=1)[0])
    for mod in (c, smp.common, cli):
        monkeypatch.setattr(mod, "DATA_DIR", data)
        monkeypatch.setattr(mod, "ARTIFACTS_DIR", arts)
    res = CliRunner().invoke(cli.app, ["predict", "smp-toy", "s1", "c-000", "--threshold", "0.0", "--device", "cpu"])
    assert res.exit_code == 0, res.output
    run = c.Run.model_validate_json((arts / "runs" / "smp-toy__c-000__clean" / "run.json").read_text())
    assert run.kind == "clean" and run.metrics is None and run.detections_after == []
    assert run.images == {"clean": "runs/smp-toy__c-000__clean/clean.webp"}
    assert (arts / run.images["clean"]).exists()


# ---------- ai2-rslearn-s1 ----------

RSL_WEIGHTS = c.DATA_DIR / "weights" / "ai2-rslearn-s1" / "best.ckpt"
needs_rsl = pytest.mark.skipif(not RSL_WEIGHTS.exists(), reason="ai2-rslearn-s1 weights not downloaded")


@pytest.fixture(scope="module")
def rsl():
    return load_detector("ai2-rslearn-s1", device="cpu")


@needs_rsl
def test_rslearn_protocol_and_card(rsl):
    assert isinstance(rsl, c.Detector)
    assert rsl.channels == ["vv", "vh"] and rsl.units == "dn" and rsl.device == "cpu"
    assert rsl.card.model_id == "ai2-rslearn-s1" and rsl.card.third_party and rsl.card.provenance == "real"
    c.ModelCard.model_validate_json(rsl.card.model_dump_json())


@needs_rsl
def test_rslearn_predict_deterministic_and_context(rsl):
    chip, pts = synth_chip()
    x = torch.from_numpy(chip)[None]
    try:
        rsl.set_context(torch.from_numpy(synth_chip(1, 0)[0]))  # historical pass: empty sea
        a, b = rsl.predict(x, 0.5)[0], rsl.predict(x, 0.5)[0]
        assert [d.model_dump() for d in a] == [d.model_dump() for d in b]
        for px, py in pts:
            assert any(np.hypot(d.x - px, d.y - py) <= 8 for d in a), (px, py, a)
        assert len(a) == len(pts)
        rsl.set_context(torch.from_numpy(chip))                 # targets also present in history
        same = rsl.predict(x, 0.05)[0]
        assert sum(d.score for d in same) < sum(d.score for d in a)
        with pytest.raises(ValueError):
            rsl.set_context(torch.zeros(3, 8, 8))
    finally:
        rsl.set_context(None)
    assert rsl.predict(torch.from_numpy(synth_chip(2, 0)[0])[None], 0.5) == [[]]


@needs_rsl
def test_rslearn_gradient_reaches_input(rsl):
    chip, _ = synth_chip(size=256, n=1)
    rsl.set_context(None)
    x = torch.from_numpy(chip)[None].requires_grad_(True)
    targets = rsl.predict(x.detach(), 0.5)
    loss = rsl.detection_loss(x, targets)
    assert loss.dim() == 0 and torch.isfinite(loss)
    loss.backward()
    assert x.grad.shape == x.shape and float(x.grad.abs().sum()) > 0
    assert float(x.grad[:, 0].abs().sum()) > 0 and float(x.grad[:, 1].abs().sum()) > 0
    assert float(x.grad[x.detach() > 1000].abs().sum()) == 0   # saturated by valid_range [0, 4]
    assert not rsl.model.training and not rsl.model.rpn.training


def test_model_cards_exported_without_loading_models():
    import smp.models as m

    assert [k.model_id for k in m.MODEL_CARDS] == ["ai2-vds-frcnn", "ai2-rslearn-s1"]
    assert all(isinstance(k, c.ModelCard) and k.third_party and k.provenance == "real"
               and k.license == "Apache-2.0" for k in m.MODEL_CARDS)
    assert set(m.ALL_CARDS) == set(m.MODEL_IDS) and not m.ALL_CARDS["smp-toy"].third_party
