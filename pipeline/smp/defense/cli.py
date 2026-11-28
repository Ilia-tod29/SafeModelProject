"""`python -m smp defense ...`"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

import typer

from smp.contract import ARTIFACTS_DIR, DATA_DIR, Scene, scene_path

app = typer.Typer(no_args_is_help=True, help="Integrity checks of input products (stream A)")


def _tamper(scene: Scene) -> dict:
    """Flip 4 bytes in a copy of the scene's input file and run the same check on it.

    Uses the product zip and the catalogue digests when the zip is on disk. Otherwise uses the
    first chip file with digests computed locally from the untouched file: that exercises the
    mechanism only and is labelled as such in `reference`."""
    from smp.data.sources import product_zip

    from .checksum import catalogue_checksums, file_digests, tamper_demo

    z = product_zip(scene.product_name)
    if z.is_file():
        target, expected = z, catalogue_checksums(scene.product_name)
        reference = "CDSE catalogue digests of the product zip"
    else:
        target = DATA_DIR / scene.chips[0].npy
        expected = file_digests(target)
        reference = ("digests computed locally from the untouched chip file (no product zip on disk: this "
                     "exercises the detection mechanism, it is not a comparison with the catalogue)")
    with tempfile.TemporaryDirectory(dir=DATA_DIR) as tmp:
        result = tamper_demo(target, expected, Path(tmp))
    result["scene_id"], result["reference"] = scene.scene_id, reference
    out = ARTIFACTS_DIR / "scenes" / scene.scene_id / "tamper_demo.json"
    out.write_text(json.dumps(result, indent=2))
    return result


@app.command()
def checksum(scene_id: str,
             tamper: bool = typer.Option(True, help="also run the tamper test (flip bytes in a copy)")) -> None:
    """Compare the downloaded product of a scene with the CDSE catalogue MD5 and BLAKE3 digests,
    write the result into scene.json and artifacts/defense/checksum.json.
    Exit code 1 if the product does not match."""
    from .checksum import verify_scene

    scene, status = verify_scene(scene_id)
    for c in scene.checksums:
        typer.echo(f"{c.algorithm:6s} catalogue {c.catalogue_value}  local {c.local_value}  verified {c.verified}")
    typer.echo(status)
    flags = [c.verified for c in scene.checksums]
    verified = False if any(f is False for f in flags) else (True if flags and all(f is True for f in flags) else None)
    summary = {"scene_id": scene_id, "verified": verified, "tamper_detected": None,
               "product_name": scene.product_name, "source": scene.source, "status": status,
               "checksums": [c.model_dump() for c in scene.checksums], "tamper_reference": None}
    if tamper:
        result = _tamper(scene)
        # Only a test in which the untouched file passed and the altered copy failed counts.
        summary["tamper_detected"] = bool(result["tamper_detected"]) if result["original_passes"] else None
        summary["tamper_reference"] = result["reference"]
        typer.echo(f"tamper test ({result['bytes_flipped']} bytes flipped in a copy of {result['file']}): "
                   f"original passes {result['original_passes']}, altered copy rejected {result['tamper_detected']}")
        typer.echo(f"  reference: {result['reference']}")
    out = ARTIFACTS_DIR / "defense" / "checksum.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(summary, indent=2))
    typer.echo(str(out))
    if verified is False:
        raise typer.Exit(1)


@app.command("tamper-demo")
def tamper_demo_cmd(scene_id: str) -> None:
    """Only the tamper test: flip 4 bytes in a copy of a scene's input file and show that the
    check catches it. Writes scenes/<scene_id>/tamper_demo.json."""
    result = _tamper(Scene.model_validate_json(scene_path(scene_id).read_text()))
    typer.echo(f"reference: {result['reference']}")
    typer.echo(f"original passes: {result['original_passes']}   altered copy rejected: {result['tamper_detected']}")
    if not (result["original_passes"] and result["tamper_detected"]):
        raise typer.Exit(1)
