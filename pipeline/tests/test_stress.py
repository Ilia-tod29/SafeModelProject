import numpy as np
import pytest

from smp import common
from smp import contract as c
from smp.models import load_detector
from smp.stress import runner
from smp.stress import transforms as T


def _valid_dn(a):
    return a.dtype == np.float32 and a.min() >= 0 and a.max() <= common.DN_MAX and np.array_equal(a, np.rint(a))


@pytest.mark.parametrize("looks", [1, 2, 4, 16])
def test_speckle_statistics(looks):
    g = T.speckle_factor((400, 400), looks, np.random.default_rng(0))
    assert abs(g.mean() - 1) < 0.02 and abs(g.var() * looks - 1) < 0.05
    flat = np.full((2, 400, 400), 2000.0, dtype=np.float32)
    out = T.add_speckle(flat, looks, seed=1)
    assert _valid_dn(out) and out.shape == flat.shape
    inten = out.astype(np.float64) ** 2
    assert abs(inten.mean() / 2000.0 ** 2 - 1) < 0.02            # mean intensity preserved
    assert abs(inten.var() / inten.mean() ** 2 * looks - 1) < 0.05  # variance = 1/L
    assert np.array_equal(out, T.add_speckle(flat, looks, seed=1))  # fixed seed
    assert not np.array_equal(out, T.add_speckle(flat, looks, seed=2))


def test_gain_and_resolution():
    chip = T.synthetic_chip(size=128, n_ships=3)
    assert _valid_dn(chip)
    up = T.apply_gain(chip, 3.0)
    assert _valid_dn(up)
    big = chip > 100
    assert np.allclose(common.to_db(up)[big] - common.to_db(chip)[big], 3.0, atol=0.1)
    assert _valid_dn(T.apply_gain(np.full((2, 4, 4), 60000, np.float32), 3.0))  # clipped
    for f in (2, 3):
        lo = T.coarsen(chip, f)
        assert _valid_dn(lo) and lo.shape == chip.shape
        assert abs((lo.astype(float) ** 2).mean() / (chip.astype(float) ** 2).mean() - 1) < 0.05
        assert (lo.astype(float) ** 2).var() < (chip.astype(float) ** 2).var()
    assert np.array_equal(T.coarsen(chip, 1), chip)


@pytest.fixture(scope="module")
def toy():
    return load_detector("smp-toy", device="cpu")


@pytest.fixture()
def dirs(tmp_path, monkeypatch):
    monkeypatch.setattr(common, "ARTIFACTS_DIR", tmp_path / "artifacts")
    monkeypatch.setattr(common, "DATA_DIR", tmp_path / "data")
    (tmp_path / "data" / "chips" / "s1").mkdir(parents=True)
    return tmp_path


def _small_chip(dirs, name="c0", seed=3):
    chip = T.synthetic_chip(size=160, n_ships=3, seed=seed)
    np.save(dirs / "data" / "chips" / "s1" / f"{name}.npy", chip)
    return chip


@pytest.mark.parametrize("test,levels", [("speckle", [4, 1]), ("gain", [-3, 3]), ("resolution", [2])])
def test_run_validates(toy, dirs, test, levels):
    _small_chip(dirs)
    run = runner.run_stress(toy, "s1", "c0", test, levels=levels, score_threshold=0.0)
    path = dirs / "artifacts" / "runs" / run.run_id / "run.json"
    back = c.Run.model_validate_json(path.read_text())
    assert back.kind == "stress" and back.threat_model is None and back.name == test
    assert back.run_id == f"smp-toy__c0__{test}"
    assert back.provenance == "mock"  # toy model is never "real"
    assert len(back.sweep) == len(levels) and back.metrics.clean_count == len(back.detections_clean)
    assert [p.strength for p in back.sweep] == sorted(p.strength for p in back.sweep)
    assert all(d.status in ("retained", "vanished") for d in back.detections_clean)
    assert all(d.status in ("retained", "new") for d in back.detections_after)
    for k in ("clean", "after", "diff"):
        assert (dirs / "artifacts" / back.images[k]).stat().st_size > 0
    assert "stress run smp-toy s1 c0" in back.reproduce


def test_other_date(toy, dirs):
    _small_chip(dirs)
    with pytest.raises(runner.MissingHistoricalChip, match="historical"):
        runner.run_stress(toy, "s1", "c0", "other-date")
    hist = T.synthetic_chip(size=160, n_ships=3, seed=3, moved_fraction=0.67)
    np.save(dirs / "data" / "chips" / "h.npy", hist)
    (dirs / "data" / "chips" / "index.json").write_text(
        '[{"scene_id":"s1","chip_id":"c0","npy":"chips/s1/c0.npy","historical_npy":"chips/h.npy"},'
        ' {"scene_id":"s1","chip_id":"c1","npy":"chips/s1/c0.npy","historical_npy":null}]')
    with pytest.raises(runner.MissingHistoricalChip, match="null"):
        runner.run_stress(toy, "s1", "c1", "other-date")
    run = runner.run_stress(toy, "s1", "c0", "other-date", score_threshold=0.0)
    c.Run.model_validate_json((dirs / "artifacts" / "runs" / run.run_id / "run.json").read_text())
    assert run.sweep == [] and "move" in run.title
    p = run.params
    assert p["count_current"] == run.metrics.clean_count and p["count_historical"] == len(run.detections_after)
    assert "matched_fraction" in p and "interpretation" in p


def test_cli_errors(dirs):
    from typer.testing import CliRunner

    from smp.stress.cli import app

    r = CliRunner().invoke(app, ["run", "smp-toy", "s1", "nope", "--test", "other-date", "--device", "cpu"])
    assert r.exit_code == 1 and "error" in r.output
    r = CliRunner().invoke(app, ["batch", "smp-toy"])
    assert r.exit_code == 1


def test_use_history_sets_and_clears_context(toy, dirs):
    _small_chip(dirs)
    np.save(dirs / "data" / "chips" / "h.npy", T.synthetic_chip(size=160, n_ships=3, seed=3, moved_fraction=0.67))
    (dirs / "data" / "chips" / "index.json").write_text(
        '[{"scene_id":"s1","chip_id":"c0","npy":"chips/s1/c0.npy","historical_npy":"chips/h.npy"}]')

    class WithContext:
        card, channels, units, device = toy.card, toy.channels, toy.units, toy.device
        calls = []

        def set_context(self, h):
            self.calls.append(None if h is None else tuple(h.shape))

        predict = staticmethod(toy.predict)
        detection_loss = staticmethod(toy.detection_loss)

    det = WithContext()
    run = runner.run_stress(det, "s1", "c0", "gain", levels=[1], score_threshold=0.0, use_history=True, write=False)
    assert det.calls == [(2, 160, 160), None]
    assert run.params["history_context"] == "chips/h.npy" and "--use-history" in run.reproduce
    det.calls.clear()
    runner.run_stress(det, "s1", "c0", "gain", levels=[1], score_threshold=0.0, write=False)
    assert det.calls == [None]
