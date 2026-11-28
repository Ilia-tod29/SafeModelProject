"""`python -m smp data ...`"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import typer

from smp.contract import ARTIFACTS_DIR

app = typer.Typer(no_args_is_help=True, help="Sentinel-1 search, download, chips and swaths (stream A)")


def _aoi(aoi: str) -> str:
    from .catalogue import AOIS

    if aoi not in AOIS:
        raise typer.BadParameter(f"aoi must be one of {', '.join(AOIS)}")
    return aoi


@app.command()
def search(aoi: str = typer.Argument("varna"), days: int = 30,
           relative_orbit: int = typer.Option(None, help="keep one relative orbit")) -> None:
    """List IW GRDH (VV+VH) products over an AOI from the CDSE catalogue (no login needed)."""
    from . import catalogue

    bbox = catalogue.AOIS[_aoi(aoi)]["bbox"]
    now = datetime.now(timezone.utc)
    for p in catalogue.search(bbox, now - timedelta(days=days), now, relative_orbit):
        full = "full" if catalogue.covers(p, bbox) else "part"
        typer.echo(f"{p.acquired_at}  {p.platform}  orbit {p.relative_orbit:3d} {p.orbit_direction:10s} {full}  {p.name}")


@app.command()
def fetch(product_name: str) -> None:
    """Download the full SAFE zip of a product from CDSE into DATA_DIR/products (needs credentials)."""
    from . import catalogue, sources

    p = catalogue.by_name(product_name)
    if p is None:
        raise typer.BadParameter("product not found in the CDSE catalogue")
    if not sources.cdse_credentials() and not sources.product_zip(p.name).is_file():
        typer.echo(f"No CDSE credentials (CDSE_USER / CDSE_PASSWORD in env or {sources.ENV_FILE}). "
                   "`data chip` falls back to the anonymous mirror.", err=True)
        raise typer.Exit(2)
    path = sources.download_cdse(p)
    typer.echo(f"{path} ({path.stat().st_size / 1e6:.0f} MB). Verify with: python -m smp defense checksum <scene_id>")


@app.command()
def chip(aoi: str = typer.Argument("varna"),
         date: str = typer.Option(None, help="YYYY-MM-DD of the primary pass; default newest in Nov 2026"),
         relative_orbit: int = typer.Option(None),
         n: int = typer.Option(3, help="chips per scene"),
         hist_days: str = typer.Option("60,12", help="earlier passes to cut, days before; first one is linked"),
         source: str = typer.Option("auto", help="auto | cdse | mirror")) -> None:
    """Cut chips for an AOI and the same windows from earlier passes; write scene.json, webps, index."""
    from .chips import build_aoi

    days = tuple(int(x) for x in hist_days.split(",") if x.strip())
    scene = build_aoi(_aoi(aoi), date, relative_orbit, n, days, source)
    typer.echo(f"{scene.scene_id}: {len(scene.chips)} chips, historical {scene.historical_scene_id}, source {scene.source}")


@app.command()
def swaths(days: float = 3.0, cap: int = 400) -> None:
    """Write artifacts/swaths.geojson: recent real IW GRDH footprints from the CDSE catalogue."""
    from .catalogue import write_swaths

    path = ARTIFACTS_DIR / "swaths.geojson"
    typer.echo(f"{path}: {write_swaths(path, days, cap)} footprints")
