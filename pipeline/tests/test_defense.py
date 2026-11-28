"""Checksum defence. No network: catalogue digests are passed in."""
import hashlib
import zipfile

import numpy as np
import pytest

from smp import contract
from smp.contract import Chip, Scene
from smp.data import sources
from smp.defense import checksum as cs

NAME = "S1X_IW_GRDH_1SDV_20260101T000000_20260101T000025_000001_000001_ABCD_COG"


def test_digests_match_reference_implementations(tmp_path):
    f = tmp_path / "a.bin"
    f.write_bytes(b"abc")
    d = cs.file_digests(f)
    assert d["MD5"] == hashlib.md5(b"abc").hexdigest() == "900150983cd24fb0d6963f7d28e17f72"
    # BLAKE3 official test vector for "abc"
    assert d["BLAKE3"] == "6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85"


def test_untouched_file_verifies_and_flipped_bytes_are_caught(tmp_path):
    f = tmp_path / "product.zip"
    f.write_bytes(np.random.default_rng(0).integers(0, 256, 200_000, dtype=np.uint8).tobytes())
    expected = cs.file_digests(f)
    assert all(c.verified for c in cs.verify_file(f, expected))
    cs.flip_bytes(f, count=1)
    after = cs.verify_file(f, expected)
    assert [c.algorithm for c in after] == ["MD5", "BLAKE3"]
    assert all(c.verified is False for c in after)
    assert all(c.local_value != c.catalogue_value for c in after)


def test_tamper_demo_leaves_original_intact(tmp_path):
    f = tmp_path / "product.zip"
    f.write_bytes(bytes(range(256)) * 100)
    before = f.read_bytes()
    r = cs.tamper_demo(f, cs.file_digests(f), tmp_path / "work")
    assert r["original_passes"] and r["tamper_detected"]
    assert f.read_bytes() == before
    assert not list((tmp_path / "work").iterdir())


def test_wrong_catalogue_value_is_not_verified(tmp_path):
    f = tmp_path / "a.bin"
    f.write_bytes(b"abc")
    out = cs.verify_file(f, {"MD5": "0" * 32})
    assert len(out) == 1 and out[0].verified is False


@pytest.fixture
def dirs(tmp_path, monkeypatch):
    data, art = tmp_path / "data", tmp_path / "artifacts"
    data.mkdir()
    art.mkdir()
    monkeypatch.setattr(contract, "ARTIFACTS_DIR", art)
    monkeypatch.setattr(cs, "DATA_DIR", data)
    monkeypatch.setattr(sources, "DATA_DIR", data)
    return data, art


def _scene(source: str, data, vv=None, vh=None) -> Scene:
    chips = []
    if vv is not None:
        (data / "chips" / "t-1").mkdir(parents=True)
        np.save(data / "chips/t-1/c-000.npy", np.stack([vv[2:10, 4:12], vh[2:10, 4:12]]).astype(np.float32))
        chips = [Chip(chip_id="c-000", col_off=4, row_off=2, width=8, height=8, bounds_lonlat=[0, 0, 1, 1],
                      npy="chips/t-1/c-000.npy", quicklook="scenes/t-1/chips/c-000.webp")]
    s = Scene(scene_id="t-1", aoi="varna", aoi_label="t", product_name=NAME, platform="S1X",
              acquired_at="2026-01-01T00:00:00Z", orbit_direction="DESCENDING", relative_orbit=1,
              polarisations=["VV", "VH"], channels=["vv", "vh"], units="dn", footprint={}, source=source,
              quicklook="scenes/t-1/quicklook.webp", chips=chips, provenance="mock")
    contract.write_model(contract.scene_path("t-1"), s)
    return s


def _product_zip(vv, vh):
    import rasterio

    z = sources.product_zip(NAME)
    z.parent.mkdir(parents=True)
    tifs = {}
    for pol, arr in (("vv", vv), ("vh", vh)):
        p = z.parent / f"{pol}.tiff"
        with rasterio.open(p, "w", driver="GTiff", height=arr.shape[0], width=arr.shape[1], count=1, dtype="uint16") as ds:
            ds.write(arr, 1)
        tifs[pol] = p
    with zipfile.ZipFile(z, "w") as zf:
        for pol, p in tifs.items():
            zf.write(p, f"{NAME}.SAFE/measurement/s1x-iw-grd-{pol}-20260101t000000-001-cog.tiff")
            p.unlink()
    return z


def test_scene_without_local_product_is_recorded_but_not_verified(dirs):
    data, _ = dirs
    _scene(sources.SOURCE_MPC, data)
    scene, status = cs.verify_scene("t-1", expected={"MD5": "a" * 32, "BLAKE3": "b" * 64})
    assert [(c.catalogue_value, c.local_value, c.verified) for c in scene.checksums] == \
        [("a" * 32, None, None), ("b" * 64, None, None)]
    assert status.startswith("NOT VERIFIED")
    saved = Scene.model_validate_json(contract.scene_path("t-1").read_text())
    assert all(c.verified is None for c in saved.checksums)


def test_scene_with_cdse_zip_verifies_and_tampered_zip_fails(dirs):
    data, _ = dirs
    rng = np.random.default_rng(1)
    vv, vh = (rng.integers(1, 500, (16, 20)).astype(np.uint16) for _ in range(2))
    z = _product_zip(vv, vh)
    _scene(sources.SOURCE_CDSE, data, vv, vh)
    expected = cs.file_digests(z)
    scene, status = cs.verify_scene("t-1", expected=expected)
    assert status.startswith("VERIFIED") and all(c.verified is True for c in scene.checksums)
    cs.flip_bytes(z)
    scene, status = cs.verify_scene("t-1", expected=expected)
    assert status.startswith("FAILED") and all(c.verified is False for c in scene.checksums)


def test_mirror_chips_need_pixel_match_with_the_verified_zip(dirs):
    data, _ = dirs
    rng = np.random.default_rng(2)
    vv, vh = (rng.integers(1, 500, (16, 20)).astype(np.uint16) for _ in range(2))
    z = _product_zip(vv, vh)
    _scene(sources.SOURCE_MPC, data, vv, vh)
    expected = cs.file_digests(z)
    scene, status = cs.verify_scene("t-1", expected=expected)
    assert status.startswith("VERIFIED") and all(c.verified is True for c in scene.checksums)
    # Chips that differ from the verified product must not inherit its verification.
    chip = np.load(data / "chips/t-1/c-000.npy")
    chip[0, 0, 0] += 1
    np.save(data / "chips/t-1/c-000.npy", chip)
    scene, status = cs.verify_scene("t-1", expected=expected)
    assert status.startswith("NOT VERIFIED") and all(c.verified is None for c in scene.checksums)
