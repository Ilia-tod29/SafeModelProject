import json

import numpy as np
import torch

from smp import contract as c
from smp.common import match_detections, quantise_dn
from smp.models import load_detector

FIX = c.REPO_ROOT / "artifacts" / "_fixtures"


def test_fixtures_validate():
    m = c.Manifest.model_validate_json((FIX / "manifest.json").read_text())
    for sid in m.scenes:
        c.Scene.model_validate_json((FIX / "scenes" / sid / "scene.json").read_text())
    for rid in m.runs:
        c.Run.model_validate_json((FIX / "runs" / rid / "run.json").read_text())
    assert json.loads((FIX / "report" / "report.json").read_text())["provenance"] == "mock"


def test_toy_detector_gradient_reaches_input():
    det = load_detector("smp-toy", device="cpu")
    assert isinstance(det, c.Detector)
    x = torch.from_numpy(quantise_dn(np.random.default_rng(0).gamma(4, 40, (1, 2, 256, 256)))).requires_grad_(True)
    target = [[c.Detection(det_id="t", x=100, y=100, w=14, h=14, lon=0, lat=0, score=1.0)]]
    det.detection_loss(x, target).backward()
    assert x.grad is not None and float(x.grad.abs().sum()) > 0
    assert isinstance(det.predict(x.detach(), 0.0), list)


def test_matching():
    d = lambda i, x, s: c.Detection(det_id=i, x=x, y=0, lon=0, lat=0, score=s)
    m, _, after = match_detections([d("a", 0, .9), d("b", 100, .8)], [d("c", 2, .6), d("e", 300, .7)])
    assert (m.retained, m.vanished, m.new_false, m.vanish_rate) == (1, 1, 1, 0.5)
    assert [a.status for a in after] == ["retained", "new"]
