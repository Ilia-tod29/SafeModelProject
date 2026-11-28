"""Integrity check of a downloaded Sentinel-1 product against the CDSE catalogue.

The catalogue publishes an MD5 and a BLAKE3 digest of every product zip. A product whose bytes
were changed after publication (in transit, on a mirror, on disk) no longer matches them.

Honesty rules:
- `verified` is True/False only when a local file was actually hashed and compared.
- Scenes read by window from the anonymous mirror have no local product zip: the catalogue
  values are recorded, `local_value` and `verified` stay None.
- If the chips came from the mirror and the zip is downloaded later, the zip is hashed AND the
  chips are re-read from it; `verified` is True only if both the digests and the pixels match.
"""
from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

import numpy as np

from smp.contract import DATA_DIR, Checksum, Scene, scene_path, write_model

ALGORITHMS = ("MD5", "BLAKE3")
BLOCK = 4 << 20


def file_digests(path: Path) -> dict[str, str]:
    """MD5 and BLAKE3 hex digests of a file, streamed."""
    from blake3 import blake3

    md5, b3 = hashlib.md5(), blake3()
    with open(path, "rb") as fh:
        while block := fh.read(BLOCK):
            md5.update(block)
            b3.update(block)
    return {"MD5": md5.hexdigest(), "BLAKE3": b3.hexdigest()}


def verify_file(path: Path, expected: dict[str, str]) -> list[Checksum]:
    """Compare a file with expected digests ({"MD5": hex, "BLAKE3": hex}; either may be absent)."""
    local = file_digests(path)
    return [Checksum(algorithm=alg, catalogue_value=expected[alg], local_value=local[alg],
                     verified=local[alg].lower() == expected[alg].strip().lower())
            for alg in ALGORITHMS if expected.get(alg)]


def unverified(expected: dict[str, str]) -> list[Checksum]:
    return [Checksum(algorithm=alg, catalogue_value=expected[alg], local_value=None, verified=None)
            for alg in ALGORITHMS if expected.get(alg)]


def flip_bytes(path: Path, offset: int | None = None, count: int = 4) -> int:
    """Invert `count` bytes of a file in place (default: in the middle). Returns the offset."""
    size = path.stat().st_size
    if size == 0:
        raise ValueError("empty file")
    count = min(count, size)
    offset = (size - count) // 2 if offset is None else min(offset, size - count)
    with open(path, "r+b") as fh:
        fh.seek(offset)
        data = fh.read(count)
        fh.seek(offset)
        fh.write(bytes(b ^ 0xFF for b in data))
    return offset


def tamper_demo(path: Path, expected: dict[str, str], workdir: Path, count: int = 4) -> dict:
    """Copy `path`, flip a few bytes in the copy and check both against `expected`.
    The original must pass and the copy must fail, otherwise the check is not doing its job."""
    workdir.mkdir(parents=True, exist_ok=True)
    copy = workdir / (path.name + ".tampered")
    shutil.copyfile(path, copy)
    try:
        offset = flip_bytes(copy, count=count)
        original = verify_file(path, expected)
        tampered = verify_file(copy, expected)
    finally:
        copy.unlink(missing_ok=True)
    return {
        "file": path.name, "size_bytes": path.stat().st_size, "bytes_flipped": count, "offset": offset,
        "original": [c.model_dump() for c in original],
        "tampered": [c.model_dump() for c in tampered],
        "original_passes": bool(original) and all(c.verified for c in original),
        "tamper_detected": bool(tampered) and not any(c.verified for c in tampered),
    }


# ---------- scenes ----------

def catalogue_checksums(product_name: str) -> dict[str, str]:
    """Digests published by the CDSE catalogue for a product (network, no login)."""
    from smp.data import catalogue

    p = catalogue.by_name(product_name)
    if p is None:
        raise LookupError(f"{product_name} is not in the CDSE catalogue")
    return {c["algorithm"]: c["value"] for c in p.checksums if c["algorithm"] in ALGORITHMS}


def chips_match_product(scene: Scene, zip_path: Path) -> bool:
    """Re-read every chip window from the local product zip and compare with the chips on disk."""
    import rasterio
    from rasterio.windows import Window

    from smp.data.sources import measurement_paths_in_zip

    paths = measurement_paths_in_zip(zip_path)
    if not all(ch in paths for ch in scene.channels):
        return False
    with rasterio.open(paths[scene.channels[0]]) as a, rasterio.open(paths[scene.channels[1]]) as b:
        for chip in scene.chips:
            win = Window(chip.col_off, chip.row_off, chip.width, chip.height)
            fresh = np.stack([a.read(1, window=win), b.read(1, window=win)]).astype(np.float32)
            if not np.array_equal(fresh, np.load(DATA_DIR / chip.npy)):
                return False
    return True


def verify_scene(scene_id: str, zip_path: Path | None = None, expected: dict[str, str] | None = None,
                 save: bool = True) -> tuple[Scene, str]:
    """Fill `Scene.checksums`. Returns the scene and a one-line status for humans."""
    from smp.data.sources import SOURCE_CDSE, product_zip

    scene = Scene.model_validate_json(scene_path(scene_id).read_text())
    if expected is None:
        try:
            expected = catalogue_checksums(scene.product_name)
        except Exception as exc:
            expected = {c.algorithm: c.catalogue_value for c in scene.checksums}
            if not expected:
                raise RuntimeError(f"no catalogue checksums available for {scene.product_name}: {exc!r}") from exc
    zip_path = zip_path or product_zip(scene.product_name)
    if not zip_path.is_file():
        scene.checksums = unverified(expected)
        status = ("NOT VERIFIED: no local product zip. Pixels were read from "
                  f"'{scene.source}', which does not serve the zip the catalogue digests describe. "
                  "Catalogue values recorded. Run `python -m smp data fetch <product_name>` with CDSE "
                  "credentials, then this command again.")
    else:
        scene.checksums = verify_file(zip_path, expected)
        ok = bool(scene.checksums) and all(c.verified for c in scene.checksums)
        if not ok:
            status = f"FAILED: {zip_path.name} does not match the catalogue digests. Do not use this product."
        elif scene.source == SOURCE_CDSE:
            status = f"VERIFIED: {zip_path.name} matches the catalogue (" + ", ".join(c.algorithm for c in scene.checksums) + ")."
        elif chips_match_product(scene, zip_path):
            status = (f"VERIFIED: {zip_path.name} matches the catalogue and the chips (read earlier from the "
                      "mirror) are pixel-identical to the verified product.")
        else:
            for c in scene.checksums:
                c.verified = None
            status = (f"NOT VERIFIED: {zip_path.name} matches the catalogue, but the chips on disk (read from "
                      "the mirror) differ from it. Re-cut with `python -m smp data chip --source cdse`.")
    if save:
        write_model(scene_path(scene_id), scene)
        copy = DATA_DIR / "chips" / scene_id / "scene.json"
        if copy.parent.is_dir():
            copy.write_text(scene.model_dump_json(indent=2))
    return scene, status
