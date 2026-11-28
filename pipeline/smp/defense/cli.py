"""`python -m smp defense ...`"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

import typer

from smp.contract import ARTIFACTS_DIR, DATA_DIR, Scene, scene_path

app = typer.Typer(no_args_is_help=True, help="Integrity checks of input products (stream A)")


@app.command()
def checksum(scene_id: str) -> None:
    """Compare the downloaded product of a scene with the CDSE catalogue MD5 and BLAKE3 digests
    and write the result into scene.json. Exit code 1 if the product does not match."""
    from .checksum import verify_scene

    scene, status = verify_scene(scene_id)
    for c in scene.checksums:
        typer.echo(f"{c.algorithm:6s} catalogue {c.catalogue_value}  local {c.local_value}  verified {c.verified}")
    typer.echo(status)
    if any(c.verified is False for c in scene.checksums):
        raise typer.Exit(1)


@app.command("tamper-demo")
def tamper_demo_cmd(scene_id: str) -> None:
    """Flip 4 bytes in a copy of a scene's input file and show that the check catches it.

    Uses the product zip and the catalogue digests when the zip is on disk. Otherwise uses the
    first chip file with digests computed locally from the untouched file: that shows the
    mechanism only and is labelled as such. Writes scenes/<scene_id>/tamper_demo.json."""
    from smp.data.sources import product_zip

    from .checksum import catalogue_checksums, file_digests, tamper_demo

    scene = Scene.model_validate_json(scene_path(scene_id).read_text())
    z = product_zip(scene.product_name)
    if z.is_file():
        target, expected, reference = z, catalogue_checksums(scene.product_name), "CDSE catalogue digests of the product zip"
    else:
        target = DATA_DIR / scene.chips[0].npy
        expected = file_digests(target)
        reference = ("digests computed locally from the untouched chip file (no product zip on disk, so "
                     "this is a demonstration of the mechanism, not a comparison with the catalogue)")
    with tempfile.TemporaryDirectory(dir=DATA_DIR) as tmp:
        result = tamper_demo(target, expected, Path(tmp))
    result["scene_id"], result["reference"] = scene_id, reference
    out = ARTIFACTS_DIR / "scenes" / scene_id / "tamper_demo.json"
    out.write_text(json.dumps(result, indent=2))
    typer.echo(f"reference: {reference}")
    typer.echo(f"original passes: {result['original_passes']}   tampered copy rejected: {result['tamper_detected']}")
    typer.echo(str(out))
    if not (result["original_passes"] and result["tamper_detected"]):
        raise typer.Exit(1)
