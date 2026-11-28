"""Georeferencing of GRD rasters. GRD is in radar geometry (not north-up); position comes from
the grid of ground control points in the product, interpolated with a thin-plate spline.

Other streams use `pixel_to_lonlat(scene_id, chip_id, x, y)`. It needs no network and no GDAL:
each chip stores the spline sampled on a 9x9 lattice (plus an affine fit) in
`DATA_DIR/chips/<scene_id>/geo.json`.

Accuracy: GCPs over land sit on the terrain, so close to a steep coast the interpolated position
of a sea-level target can be off by a few tens of metres. Pass-to-pass alignment is checked
separately (phase correlation in `chips.build_aoi`).
"""
from __future__ import annotations

import json
from functools import lru_cache

import numpy as np

from smp.contract import DATA_DIR


def gcp_transformer(gcps):
    from rasterio.transform import GCPTransformer

    return GCPTransformer(gcps, tps=True)


def rowcol_to_lonlat(tr, rows, cols) -> tuple[np.ndarray, np.ndarray]:
    xs, ys = tr.xy(np.atleast_1d(rows).astype(float), np.atleast_1d(cols).astype(float), offset="ul")
    return np.asarray(xs, dtype=float), np.asarray(ys, dtype=float)


def lonlat_to_rowcol(tr, lons, lats) -> tuple[np.ndarray, np.ndarray]:
    rows, cols = tr.rowcol(np.atleast_1d(lons).astype(float), np.atleast_1d(lats).astype(float), op=lambda v: v)
    return np.asarray(rows, dtype=float), np.asarray(cols, dtype=float)


def fit_chip_affine(tr, row_off: int, col_off: int, height: int, width: int) -> dict:
    """Least-squares affine chip pixel (x=col, y=row) -> lon/lat, plus its worst error in metres."""
    ys, xs = np.meshgrid(np.linspace(0, height, 9), np.linspace(0, width, 9), indexing="ij")
    lon, lat = rowcol_to_lonlat(tr, ys.ravel() + row_off, xs.ravel() + col_off)
    a = np.column_stack([np.ones(xs.size), xs.ravel(), ys.ravel()])
    cl, *_ = np.linalg.lstsq(a, lon, rcond=None)
    ct, *_ = np.linalg.lstsq(a, lat, rcond=None)
    err_m = np.hypot((a @ cl - lon) * 111_320 * np.cos(np.radians(lat.mean())), (a @ ct - lat) * 110_540)
    return {"lon": [float(v) for v in cl], "lat": [float(v) for v in ct],
            "max_fit_error_m": round(float(err_m.max()), 3),
            # The spline itself on a 9x9 lattice over the chip; `pixels_to_lonlat` interpolates it.
            "grid": {"n": 9, "width": width, "height": height,
                     "lon": lon.reshape(9, 9).tolist(), "lat": lat.reshape(9, 9).tolist()},
            "bounds_lonlat": [float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max())]}


@lru_cache(maxsize=64)
def _geo(scene_id: str, mtime: float) -> dict:
    return json.loads((DATA_DIR / "chips" / scene_id / "geo.json").read_text())


def scene_geo(scene_id: str) -> dict:
    p = DATA_DIR / "chips" / scene_id / "geo.json"
    return _geo(scene_id, p.stat().st_mtime)


def pixels_to_lonlat(scene_id: str, chip_id: str, xs, ys) -> tuple[np.ndarray, np.ndarray]:
    """Vectorised `pixel_to_lonlat`. x = column, y = row, in chip pixels."""
    return interp_lonlat(scene_geo(scene_id)["chips"][chip_id]["affine"], xs, ys)


def interp_lonlat(aff: dict, xs, ys) -> tuple[np.ndarray, np.ndarray]:
    """Bilinear interpolation of the stored lattice (linear extrapolation outside the chip)."""
    xs, ys = np.asarray(xs, dtype=float), np.asarray(ys, dtype=float)
    g = aff.get("grid")
    if not g:
        cl, ct = aff["lon"], aff["lat"]
        return cl[0] + cl[1] * xs + cl[2] * ys, ct[0] + ct[1] * xs + ct[2] * ys
    n = g["n"]
    u, v = xs / g["width"] * (n - 1), ys / g["height"] * (n - 1)
    j = np.clip(np.floor(u).astype(int), 0, n - 2)
    i = np.clip(np.floor(v).astype(int), 0, n - 2)
    fu, fv = u - j, v - i
    out = []
    for key in ("lon", "lat"):
        a = np.asarray(g[key])
        out.append(a[i, j] * (1 - fu) * (1 - fv) + a[i, j + 1] * fu * (1 - fv)
                   + a[i + 1, j] * (1 - fu) * fv + a[i + 1, j + 1] * fu * fv)
    return out[0], out[1]


def pixel_to_lonlat(scene_id: str, chip_id: str, x: float, y: float) -> tuple[float, float]:
    """(lon, lat) in WGS84 of chip pixel (x = column, y = row), e.g. a detection centre."""
    lon, lat = pixels_to_lonlat(scene_id, chip_id, x, y)
    return float(lon), float(lat)


def lonlat_to_pixel(scene_id: str, chip_id: str, lon: float, lat: float) -> tuple[float, float]:
    """Inverse of `pixel_to_lonlat`: chip pixel (x, y) of a lon/lat. May fall outside the chip."""
    aff = scene_geo(scene_id)["chips"][chip_id]["affine"]
    cl, ct = aff["lon"], aff["lat"]
    m = np.array([[cl[1], cl[2]], [ct[1], ct[2]]])
    x, y = np.linalg.solve(m, np.array([lon - cl[0], lat - ct[0]]))
    for _ in range(4):  # refine the affine guess against the lattice
        lo, la = interp_lonlat(aff, x, y)
        dx, dy = np.linalg.solve(m, np.array([lon - float(lo), lat - float(la)]))
        x, y = x + dx, y + dy
    return float(x), float(y)
