"""Data stream. No network. Synthetic arrays here are test inputs only, never written as scenes."""
import json

import numpy as np
import pytest

from smp import contract
from smp.contract import Scene
from smp.data import catalogue, chips, geo

ODATA_ENTRY = {
    "Id": "00000000-0000-0000-0000-000000000000",
    "Name": "S1C_IW_GRDH_1SDV_20261123T041309_20261123T041334_010459_014E74_5503_COG.SAFE",
    "Online": True, "ContentLength": 1023419911,
    "ContentDate": {"Start": "2026-11-23T04:13:09.480000Z", "End": "2026-11-23T04:13:34.480000Z"},
    "GeoFootprint": {"type": "Polygon", "coordinates": [[[26.4, 41.9], [30.0, 42.3], [29.9, 43.8], [26.3, 43.4], [26.4, 41.9]]]},
    "Checksum": [{"Algorithm": "MD5", "Value": "a" * 32}, {"Algorithm": "BLAKE3", "Value": "b" * 64}],
    "Attributes": [{"Name": "orbitDirection", "Value": "DESCENDING"}, {"Name": "relativeOrbitNumber", "Value": 36},
                   {"Name": "polarisationChannels", "Value": "VV&VH"}],
}


def test_parse_product():
    p = catalogue.parse_product(ODATA_ENTRY)
    assert p.name.endswith("_5503_COG") and p.is_cog
    assert p.mirror_id == "S1C_IW_GRDH_1SDV_20261123T041309_20261123T041334_010459_014E74"
    assert (p.platform, p.relative_orbit, p.orbit_direction) == ("S1C", 36, "DESCENDING")
    assert p.acquired_at == "2026-11-23T04:13:09Z" and p.polarisations == ["VV", "VH"]
    assert {c["algorithm"] for c in p.checksums} == {"MD5", "BLAKE3"}
    assert catalogue.covers(p, catalogue.AOIS["varna"]["bbox"])
    assert not catalogue.covers(p, [10.0, 50.0, 10.2, 50.2])


def _sea_with_ships(seed=0, shape=(1700, 2100)):
    """Speckled sea, a land block on the left, and ships clustered in one area."""
    rng = np.random.default_rng(seed)
    vv = rng.rayleigh(60, shape).astype(np.float32) + 1
    vh = rng.rayleigh(20, shape).astype(np.float32) + 1
    vv[:, :400] = rng.rayleigh(250, (shape[0], 400)) + 1
    vh[:, :400] = rng.rayleigh(110, (shape[0], 400)) + 1
    ships = [(900 + 60 * i, 1300 + 45 * (i % 4)) for i in range(8)]
    for r, c in ships:
        vv[r - 2: r + 3, c - 5: c + 6] = 2500
        vh[r - 2: r + 3, c - 5: c + 6] = 600
    return vv, vh, ships


def test_land_mask_and_targets():
    vv, vh, ships = _sea_with_ships()
    valid = np.ones(vv.shape, bool)
    land = chips.land_mask(vh, valid)
    assert land[:, :380].mean() > 0.99          # land found
    assert land[:, 600:].mean() < 0.01          # sea and ships are not land
    pts = chips.bright_targets(vv, land)
    assert len(pts) == len(ships)
    for r, c in ships:
        assert np.min(np.hypot(pts[:, 0] - r, pts[:, 1] - c)) < 3


def test_select_windows_prefers_ships_and_avoids_land_and_nodata():
    vv, vh, ships = _sea_with_ships()
    vv[:60] = 0                                  # nodata strip, as at a swath edge
    vh[:60] = 0
    wins = chips.select_windows(vv, vh, n=2)
    assert wins and wins[0]["targets"] == len(ships)
    for w in wins:
        assert w["land_fraction"] == 0 and w["row"] >= 60 and w["col"] >= 400
    if len(wins) == 2:                           # disjoint by default
        a, b = wins
        assert abs(a["row"] - b["row"]) >= 800 or abs(a["col"] - b["col"]) >= 800


def test_select_windows_empty_sea_gives_nothing():
    rng = np.random.default_rng(3)
    vv = rng.rayleigh(60, (1000, 1000)).astype(np.float32) + 1
    vh = rng.rayleigh(20, (1000, 1000)).astype(np.float32) + 1
    assert chips.select_windows(vv, vh) == []


def test_phase_shift_recovers_offset():
    rng = np.random.default_rng(4)
    base = rng.normal(size=(400, 500))
    a = base[20:320, 30:430]
    b = base[20 + 7: 320 + 7, 30 - 5: 430 - 5]   # b[r, c] = a[r + 7, c - 5]
    dr, dc, q = chips.phase_shift(a, b)
    assert (dr, dc) == (-7, 5) and q > 8
    assert chips.phase_shift(a, rng.normal(size=a.shape))[2] < 8   # unrelated images: weak peak


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(geo, "DATA_DIR", tmp_path)
    monkeypatch.setattr(chips, "DATA_DIR", tmp_path)
    monkeypatch.setattr(chips, "INDEX", tmp_path / "chips" / "index.json")
    return tmp_path


def test_pixel_to_lonlat_roundtrip(data_dir):
    n = 9
    ys, xs = np.meshgrid(np.linspace(0, 800, n), np.linspace(0, 800, n), indexing="ij")
    # Descending-pass like geometry: lon falls with x, lat falls with y, slight skew and curvature.
    lon = 28.2 - 1.2e-4 * xs - 2.0e-5 * ys + 1e-9 * xs * ys
    lat = 43.3 - 9.0e-5 * ys + 1.5e-5 * xs
    a = np.column_stack([np.ones(xs.size), xs.ravel(), ys.ravel()])
    aff = {"lon": np.linalg.lstsq(a, lon.ravel(), rcond=None)[0].tolist(),
           "lat": np.linalg.lstsq(a, lat.ravel(), rcond=None)[0].tolist(),
           "grid": {"n": n, "width": 800, "height": 800, "lon": lon.tolist(), "lat": lat.tolist()}}
    d = data_dir / "chips" / "s-1"
    d.mkdir(parents=True)
    (d / "geo.json").write_text(json.dumps({"chips": {"c-000": {"affine": aff}}}))
    assert geo.pixel_to_lonlat("s-1", "c-000", 0, 0) == pytest.approx((28.2, 43.3))
    assert geo.pixel_to_lonlat("s-1", "c-000", 800, 800) == pytest.approx((lon[-1, -1], lat[-1, -1]))
    lo, la = geo.pixel_to_lonlat("s-1", "c-000", 123.4, 567.8)
    assert lo == pytest.approx(28.2 - 1.2e-4 * 123.4 - 2.0e-5 * 567.8 + 1e-9 * 123.4 * 567.8, abs=1e-7)
    x, y = geo.lonlat_to_pixel("s-1", "c-000", lo, la)
    assert (x, y) == pytest.approx((123.4, 567.8), abs=1e-3)
    lons, lats = geo.pixels_to_lonlat("s-1", "c-000", [0, 400], [0, 400])
    assert lons.shape == (2,) and lats[1] < lats[0]


def test_index_lists_primary_chips_with_historical(data_dir):
    def scene(sid, hist=None):
        return Scene(scene_id=sid, aoi="varna", aoi_label="t", product_name="P", platform="S1C",
                     acquired_at="2026-11-23T04:13:09Z", orbit_direction="DESCENDING", relative_orbit=36,
                     polarisations=["VV", "VH"], channels=["vv", "vh"], units="dn", footprint={}, source="test",
                     quicklook="q.webp", historical_scene_id=hist, provenance="mock",
                     chips=[contract.Chip(chip_id="varna-000", col_off=0, row_off=0, width=800, height=800,
                                          bounds_lonlat=[0, 0, 1, 1], npy=f"chips/{sid}/varna-000.npy",
                                          quicklook="c.webp")])
    old, older = scene("varna-b"), scene("varna-a")
    chips.update_index(scene("varna-c", hist="varna-a"), [(60, older), (12, old)])
    idx = json.loads((data_dir / "chips" / "index.json").read_text())
    assert len(idx["chips"]) == 1
    e = idx["chips"][0]
    assert {"scene_id", "chip_id", "npy", "historical_npy"} <= set(e)
    assert e["historical_npy"] == "chips/varna-a/varna-000.npy"
    assert [o["days_before"] for o in e["other_dates"]] == [60, 12]
    assert not list((data_dir / "chips").glob("*.tmp"))
    # A scene without earlier passes has historical_npy null; a new primary replaces the AOI's old one.
    chips.update_index(scene("varna-d"), [])
    idx = json.loads((data_dir / "chips" / "index.json").read_text())
    assert [(e["scene_id"], e["historical_npy"]) for e in idx["chips"]] == [("varna-d", None)]


# ---------- committed artifacts ----------

SCENES = sorted((contract.REPO_ROOT / "artifacts" / "scenes").glob("*/scene.json"))


@pytest.mark.parametrize("path", SCENES, ids=lambda p: p.parent.name)
def test_committed_scene_validates(path):
    s = Scene.model_validate_json(path.read_text())
    root = contract.REPO_ROOT / "artifacts"
    assert s.scene_id == path.parent.name and s.provenance == "real"
    assert "MOCK" not in s.product_name and s.product_name.startswith(s.platform + "_IW_GRDH_")
    assert s.channels == ["vv", "vh"] and s.units == "dn" and s.attribution == contract.ATTRIBUTION
    assert (root / s.quicklook).is_file() and s.chips
    w, so, e, n = catalogue.AOIS[s.aoi]["bbox"]
    for c in s.chips:
        assert (c.width, c.height) == (800, 800) and (root / c.quicklook).is_file()
        assert c.npy == f"chips/{s.scene_id}/{c.chip_id}.npy"
        cw, cs_, ce, cn = c.bounds_lonlat
        assert cw < ce and cs_ < cn
        assert w - 0.05 < (cw + ce) / 2 < e + 0.05 and so - 0.05 < (cs_ + cn) / 2 < n + 0.05
    # Nothing may claim verification without a local digest that was compared.
    for c in s.checksums:
        assert c.verified is None or c.local_value is not None
    if s.historical_scene_id:
        h = Scene.model_validate_json((path.parent.parent / s.historical_scene_id / "scene.json").read_text())
        assert [c.chip_id for c in h.chips] == [c.chip_id for c in s.chips]
        assert h.relative_orbit == s.relative_orbit and h.acquired_at < s.acquired_at


def test_committed_swaths():
    path = contract.REPO_ROOT / "artifacts" / "swaths.geojson"
    if not path.is_file():
        pytest.skip("swaths.geojson not generated yet")
    fc = json.loads(path.read_text())
    assert fc["type"] == "FeatureCollection" and 0 < len(fc["features"]) <= 400
    for f in fc["features"]:
        assert set(f["properties"]) == {"product_name", "platform", "acquired_at", "orbit_direction", "relative_orbit"}
        assert f["geometry"]["type"] in ("Polygon", "MultiPolygon")
        assert "MOCK" not in f["properties"]["product_name"]
        assert f["properties"]["orbit_direction"] in ("ASCENDING", "DESCENDING")
