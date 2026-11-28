"""Cut 800x800 chips over open water with anchored vessels, for a scene and its earlier passes."""
from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from smp.common import render_webp
from smp.contract import ARTIFACTS_DIR, ATTRIBUTION, DATA_DIR, Chip, Scene, scene_path, write_model

from . import catalogue, geo, sources
from .catalogue import AOIS, Product

CHIP = 800
CHANNELS = ["vv", "vh"]
INDEX = DATA_DIR / "chips" / "index.json"


def log(msg: str) -> None:
    print(f"[data] {msg}", flush=True)


# ---------- window selection (pure numpy/scipy; unit-tested without network) ----------

def land_mask(vh: np.ndarray, valid: np.ndarray, block: int = 20, ratio: float = 1.6,
              min_blocks: int = 30, grow_blocks: int = 3) -> np.ndarray:
    """Rough land mask from cross-pol brightness. Sea in VH sits near the noise floor; land is
    several dB above it. Small bright blobs (ships) are not land. Returned at full resolution,
    grown by `grow_blocks` blocks to keep shoreline and port structures out of the chips."""
    from scipy import ndimage

    h, w = vh.shape
    bh, bw = h // block, w // block
    v = vh[: bh * block, : bw * block].astype(np.float32).reshape(bh, block, bw, block)
    ok = valid[: bh * block, : bw * block].reshape(bh, block, bw, block)
    n = ok.sum(axis=(1, 3))
    mean = np.where(n > 0, (v * ok).sum(axis=(1, 3)) / np.maximum(n, 1), 0)
    filled = n > 0.5 * block * block
    if not filled.any():
        return np.ones_like(valid)
    sea_level = np.percentile(mean[filled], 15)
    bright = filled & (mean > ratio * sea_level)
    lab, k = ndimage.label(bright)
    if k:
        sizes = ndimage.sum(bright, lab, index=np.arange(1, k + 1))
        bright = np.isin(lab, np.flatnonzero(sizes >= min_blocks) + 1)
    # Dark fields and lakes inside the land are still land.
    bright = ndimage.binary_fill_holes(ndimage.binary_closing(bright, iterations=3, border_value=0))
    if grow_blocks:
        bright = ndimage.binary_dilation(bright, iterations=grow_blocks)
    full = np.ones((h, w), dtype=bool)
    full[: bh * block, : bw * block] = np.kron(bright, np.ones((block, block), dtype=bool))
    return full


def bright_targets(vv: np.ndarray, exclude: np.ndarray, block: int = 50, factor: float = 5.0,
                   min_px: int = 4, max_px: int = 450, return_large: bool = False):
    """Centres [N,2] (row, col) of compact bright blobs: pixels above `factor` x the local median
    amplitude (about 14 dB), outside `exclude`. Bright pixels closer than ~4 px are one blob.
    Blobs with more than `max_px` bright pixels are too big for a vessel (islets, breakwaters,
    platforms); with `return_large` their mask is returned too so windows can avoid them."""
    from scipy import ndimage

    h, w = vv.shape
    bh, bw = max(h // block, 1), max(w // block, 1)
    crop = vv[: bh * block, : bw * block].astype(np.float32)
    med = np.median(crop.reshape(bh, block, bw, block).transpose(0, 2, 1, 3).reshape(bh, bw, -1), axis=2)
    med = ndimage.median_filter(med, size=3)
    bg = np.ones((h, w), dtype=np.float32) * float(np.median(med))
    bg[: bh * block, : bw * block] = np.kron(med, np.ones((block, block), dtype=np.float32))
    hot = (vv > factor * np.maximum(bg, 1.0)) & ~exclude
    lab, k = ndimage.label(ndimage.binary_dilation(hot, iterations=2), structure=np.ones((3, 3)))
    pts, large = np.zeros((0, 2)), np.zeros((h, w), dtype=bool)
    if k:
        idx = np.arange(1, k + 1)
        sizes = ndimage.sum(hot, lab, index=idx)
        keep = idx[(sizes >= min_px) & (sizes <= max_px)]
        if len(keep):
            pts = np.array(ndimage.center_of_mass(hot, lab, keep)).reshape(-1, 2)
        large = np.isin(lab, idx[sizes > max_px])
    return (pts, large) if return_large else pts


def _box_sum(a: np.ndarray, size: int) -> np.ndarray:
    """Sum over every size x size window (valid positions only)."""
    c = np.zeros((a.shape[0] + 1, a.shape[1] + 1), dtype=np.float64)
    c[1:, 1:] = a.cumsum(0).cumsum(1)
    return c[size:, size:] - c[:-size, size:] - c[size:, :-size] + c[:-size, :-size]


def select_windows(vv: np.ndarray, vh: np.ndarray, n: int = 3, size: int = CHIP, stride: int = 50,
                   max_land: float = 0.0, max_overlap: float = 0.0, margin: int = 24) -> list[dict]:
    """Up to `n` windows (row, col in the given array) with the most bright point targets over
    water, no nodata, land fraction <= max_land. Targets within `margin` px of the window edge
    do not count, so vessels are not cut by the chip border."""
    valid = (vv > 0) & (vh > 0)
    land = land_mask(vh, valid)
    pts, large = bright_targets(vv, land | ~valid, return_large=True)
    land = land | large
    if vv.shape[0] < size or vv.shape[1] < size:
        return []
    count = np.zeros(vv.shape, dtype=np.float64)
    for r, c in pts:
        count[int(r), int(c)] += 1
    inner = size - 2 * margin
    n_t = _box_sum(count, inner)[margin: margin + vv.shape[0] - size + 1, margin: margin + vv.shape[1] - size + 1]
    bad = _box_sum((land | ~valid).astype(np.float64), size) / (size * size)
    nod = _box_sum((~valid).astype(np.float64), size)
    cand = []
    for r in range(0, vv.shape[0] - size + 1, stride):
        for c in range(0, vv.shape[1] - size + 1, stride):
            if nod[r, c] == 0 and bad[r, c] <= max_land and n_t[r, c] > 0:
                cand.append((float(n_t[r, c]), -float(bad[r, c]), r, c))
    cand.sort(reverse=True)
    out: list[dict] = []
    for score, negland, r, c in cand:
        if len(out) >= n:
            break
        clash = False
        for o in out:
            ih = max(0, min(r, o["row"]) + size - max(r, o["row"]))
            iw = max(0, min(c, o["col"]) + size - max(c, o["col"]))
            if ih * iw / (size * size) > max_overlap:
                clash = True
                break
        if not clash:
            out.append({"row": r, "col": c, "targets": int(score), "land_fraction": round(-negland, 4)})
    return out


def pick_windows(vv: np.ndarray, vh: np.ndarray, n: int) -> list[dict]:
    """`select_windows`, relaxed step by step until there are at least two chips: first disjoint
    open-water windows, then up to 30% overlap, then up to 3% land."""
    wins: list[dict] = []
    for kw in ({}, {"max_overlap": 0.3}, {"max_overlap": 0.3, "max_land": 0.03}):
        found = select_windows(vv, vh, n=n, **kw)
        if len(found) > len(wins):
            wins = found
        if len(wins) >= min(2, n):
            break
    return wins


def phase_shift(a: np.ndarray, b: np.ndarray, max_shift: int = 40) -> tuple[int, int, float]:
    """Integer (drow, dcol) such that b[r + drow, c + dcol] ~ a[r, c], by phase correlation, and
    the peak-to-background ratio (low = unreliable, e.g. open sea only)."""
    fa = np.fft.rfft2(a - a.mean())
    fb = np.fft.rfft2(b - b.mean())
    x = fb * np.conj(fa)
    x /= np.maximum(np.abs(x), 1e-9)
    corr = np.fft.irfft2(x, s=a.shape)
    corr = np.fft.fftshift(corr)
    cy, cx = a.shape[0] // 2, a.shape[1] // 2
    win = corr[cy - max_shift: cy + max_shift + 1, cx - max_shift: cx + max_shift + 1]
    i, j = np.unravel_index(np.argmax(win), win.shape)
    quality = float(win.max() / (np.std(corr) + 1e-12))
    return int(i - max_shift), int(j - max_shift), quality


# ---------- IO ----------

def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".tmp")
    with os.fdopen(fd, "w") as fh:
        fh.write(text)
    os.replace(tmp, path)


def atomic_save_npy(path: Path, arr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".tmp")
    with os.fdopen(fd, "wb") as fh:
        np.save(fh, arr)
    os.replace(tmp, path)


def load_index() -> dict:
    if INDEX.is_file():
        return json.loads(INDEX.read_text())
    return {"schema_version": "1", "chips": []}


def update_index(scene: Scene, historical: list[tuple[int, Scene]], replace_aoi: bool = True) -> None:
    """One entry per chip of a primary scene. `historical_npy` is the earlier pass linked by
    `Scene.historical_scene_id`; `other_dates` lists every earlier pass that was cut."""
    idx = load_index()
    idx["chips"] = [e for e in idx.get("chips", []) if e["scene_id"] != scene.scene_id]
    if replace_aoi:  # one primary scene per AOI unless told otherwise
        idx["chips"] = [e for e in idx["chips"] if e.get("aoi") != scene.aoi]
    linked = {c.chip_id: c.npy for d, s in historical if s.scene_id == scene.historical_scene_id for c in s.chips}
    for chip in scene.chips:
        others = [{"scene_id": s.scene_id, "npy": c.npy, "acquired_at": s.acquired_at, "days_before": d}
                  for d, s in historical for c in s.chips if c.chip_id == chip.chip_id]
        idx["chips"].append({
            "scene_id": scene.scene_id, "chip_id": chip.chip_id, "npy": chip.npy,
            "historical_npy": linked.get(chip.chip_id),
            "historical_scene_id": scene.historical_scene_id if chip.chip_id in linked else None,
            "other_dates": others, "aoi": scene.aoi, "acquired_at": scene.acquired_at,
            "bounds_lonlat": chip.bounds_lonlat, "channels": scene.channels, "units": scene.units,
            "provenance": scene.provenance, "source": scene.source,
        })
    idx["chips"].sort(key=lambda e: (e["scene_id"], e["chip_id"]))
    idx["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    idx["note"] = ("npy paths are relative to DATA_DIR. Scene metadata and georeferencing for each scene: "
                   "chips/<scene_id>/scene.json and geo.json (use smp.data.pixel_to_lonlat).")
    atomic_write_text(INDEX, json.dumps(idx, indent=2))


def scene_quicklook(ds, rel_path: str, orbit_direction: str = "", max_side: int = 1100) -> None:
    """Downsampled VV of the whole product, dB-stretched, attribution burnt in. Display only:
    flipped to roughly north-up, so its pixels do not map to `Chip.col_off/row_off`."""
    from PIL import Image, ImageDraw

    from smp.common import to_db

    f = max(1, int(np.ceil(max(ds.width, ds.height) / max_side)))
    arr = ds.read(1, out_shape=(ds.height // f, ds.width // f)).astype(np.float32)
    db = to_db(arr)
    ok = arr > 0
    lo, hi = (np.percentile(db[ok], 2), np.percentile(db[ok], 99.5)) if ok.any() else (0.0, 1.0)
    img = (np.clip((db - lo) / max(hi - lo, 1e-6), 0, 1) * 255 * ok).astype(np.uint8)
    # Radar geometry is mirrored: flip so north is roughly up and east roughly right.
    img = img[:, ::-1] if orbit_direction == "DESCENDING" else img[::-1, :]
    im = Image.fromarray(np.ascontiguousarray(img))
    d = ImageDraw.Draw(im)
    box = d.textbbox((0, 0), ATTRIBUTION)
    d.rectangle([4, im.height - box[3] - 12, box[2] + 14, im.height - 4], fill=0)
    d.text((9, im.height - box[3] - 9), ATTRIBUTION, fill=255)
    full = ARTIFACTS_DIR / rel_path
    full.parent.mkdir(parents=True, exist_ok=True)
    im.save(full, "WEBP", quality=80)


def _aoi_pixel_box(tr, bbox, height, width, pad: int = 0) -> tuple[int, int, int, int]:
    w, s, e, n = bbox
    lons = np.array([w, e, e, w, (w + e) / 2, (w + e) / 2, w, e])
    lats = np.array([s, s, n, n, s, n, (s + n) / 2, (s + n) / 2])
    rows, cols = geo.lonlat_to_rowcol(tr, lons, lats)
    r0, r1 = int(np.floor(rows.min())) - pad, int(np.ceil(rows.max())) + pad
    c0, c1 = int(np.floor(cols.min())) - pad, int(np.ceil(cols.max())) + pad
    return max(r0, 0), min(r1, height), max(c0, 0), min(c1, width)


def _read(ds, r0, r1, c0, c1) -> np.ndarray:
    from rasterio.windows import Window

    return ds.read(1, window=Window(c0, r0, c1 - c0, r1 - r0))


def _write_scene(product: Product, aoi: str, scene_id: str, opened: sources.Opened, ds_vv, tr,
                 windows: list[dict], data: dict[str, np.ndarray] | None, origin: tuple[int, int],
                 ds_vh=None, extra_geo: dict | None = None) -> Scene:
    """Write chips (.npy), geo.json, webps and scene.json for `windows` (row/col in scene raster).
    `data` holds already-read AOI arrays with top-left `origin`; windows outside it are read."""
    chips, geo_chips = [], {}
    for i, w in enumerate(windows):
        chip_id = w.get("chip_id") or f"{aoi}-{i:03d}"
        r, c = w["row"], w["col"]
        planes = []
        for pol, ds in (("vv", ds_vv), ("vh", ds_vh)):
            if data is not None and r >= origin[0] and c >= origin[1] and \
                    r + CHIP <= origin[0] + data[pol].shape[0] and c + CHIP <= origin[1] + data[pol].shape[1]:
                planes.append(data[pol][r - origin[0]: r - origin[0] + CHIP, c - origin[1]: c - origin[1] + CHIP])
            else:
                planes.append(_read(ds, r, r + CHIP, c, c + CHIP))
        arr = np.stack(planes).astype(np.float32)
        if arr.shape != (2, CHIP, CHIP):
            raise RuntimeError(f"{scene_id}/{chip_id}: window leaves the raster, got {arr.shape}")
        if (arr == 0).mean() > 0.01:
            raise RuntimeError(f"{scene_id}/{chip_id}: {100 * (arr == 0).mean():.1f}% nodata")
        npy_rel = f"chips/{scene_id}/{chip_id}.npy"
        atomic_save_npy(DATA_DIR / npy_rel, arr)
        ql = f"scenes/{scene_id}/chips/{chip_id}.webp"
        render_webp(arr, Path(ql))
        aff = geo.fit_chip_affine(tr, r, c, CHIP, CHIP)
        bounds = [round(v, 6) for v in aff.pop("bounds_lonlat")]
        geo_chips[chip_id] = {"row_off": r, "col_off": c, "width": CHIP, "height": CHIP, "affine": aff,
                              **{k: v for k, v in w.items() if k not in ("row", "col", "chip_id")}}
        chips.append(Chip(chip_id=chip_id, col_off=c, row_off=r, width=CHIP, height=CHIP,
                          bounds_lonlat=bounds, npy=npy_rel, quicklook=ql))
    ql_scene = f"scenes/{scene_id}/quicklook.webp"
    scene_quicklook(ds_vv, ql_scene, product.orbit_direction)
    scene = Scene(
        scene_id=scene_id, aoi=aoi, aoi_label=AOIS[aoi]["label"], product_name=product.name,
        platform=product.platform, acquired_at=product.acquired_at, orbit_direction=product.orbit_direction,
        relative_orbit=product.relative_orbit, polarisations=product.polarisations or ["VV", "VH"],
        channels=CHANNELS, units="dn", footprint=product.footprint, source=opened.source,
        checksums=[{"algorithm": c["algorithm"], "catalogue_value": c["value"], "local_value": None,
                    "verified": None} for c in product.checksums if c["algorithm"] in ("MD5", "BLAKE3")],
        quicklook=ql_scene, chips=chips, provenance="real",
    )
    gcps, _ = ds_vv.gcps
    geo_doc = {"scene_id": scene_id, "product_name": product.name, "raster_shape": [ds_vv.height, ds_vv.width],
               "geometry": "radar (GRD ground range, not north-up); x = column, y = row",
               "chips": geo_chips,
               "gcps": [[g.row, g.col, g.x, g.y, g.z] for g in gcps], **(extra_geo or {})}
    atomic_write_text(DATA_DIR / "chips" / scene_id / "geo.json", json.dumps(geo_doc))
    return scene


def _save_scene(scene: Scene) -> None:
    write_model(scene_path(scene.scene_id), scene)
    # Copy next to the chips so other worktrees can read it before this branch is merged.
    atomic_write_text(DATA_DIR / "chips" / scene.scene_id / "scene.json", scene.model_dump_json(indent=2))


def scene_id_for(aoi: str, product: Product) -> str:
    return f"{aoi}-{product.start:%Y%m%d}"


def pick_primary(aoi: str, date: str | None = None, relative_orbit: int | None = None,
                 month: str = "2026-11") -> list[Product]:
    """Candidate products fully covering the AOI, newest first."""
    bbox = AOIS[aoi]["bbox"]
    if date:
        t0 = datetime.fromisoformat(date).replace(tzinfo=timezone.utc)
        t1 = t0 + timedelta(days=1)
    else:
        t0 = datetime.fromisoformat(month + "-01").replace(tzinfo=timezone.utc)
        t1 = (t0 + timedelta(days=32)).replace(day=1)
    return [p for p in catalogue.search(bbox, t0, t1, relative_orbit) if catalogue.covers(p, bbox)]


def pick_historical(aoi: str, primary: Product, days_before: int, tolerance: float = 3.5) -> list[Product]:
    """Earlier passes on the same relative orbit about `days_before` days earlier, closest first.
    The same platform is preferred on ties (identical framing)."""
    bbox = AOIS[aoi]["bbox"]
    target = primary.start - timedelta(days=days_before)
    found = catalogue.search(bbox, target - timedelta(days=tolerance), target + timedelta(days=tolerance),
                             primary.relative_orbit)
    found = [p for p in found if catalogue.covers(p, bbox) and p.name != primary.name]
    return sorted(found, key=lambda p: (abs((p.start - target).total_seconds()), p.platform != primary.platform))


def build_aoi(aoi: str, date: str | None = None, relative_orbit: int | None = None, n_chips: int = 3,
              hist_days: tuple[int, ...] = (60, 12), prefer: str = "auto", survey: int = 8) -> Scene:
    """Primary scene + chips, then the same geographic windows from earlier passes. The first
    entry of `hist_days` that succeeds becomes `historical_scene_id`."""
    import rasterio

    bbox = AOIS[aoi]["bbox"]
    cands = pick_primary(aoi, date, relative_orbit)
    if not cands:
        raise RuntimeError(f"no IW GRDH product fully covers {aoi} in the requested period")
    with sources.gdal_env():
        # Survey the candidate passes and keep the one whose best windows hold the most vessels
        # (the roadstead is nearly empty on some days, and rough sea hides small targets).
        best = None
        for product in cands[:survey]:
            try:
                opened = sources.locate(product, prefer)
                with rasterio.open(opened.paths["vv"]) as dvv, rasterio.open(opened.paths["vh"]) as dvh:
                    tr = geo.gcp_transformer(dvv.gcps[0])
                    r0, r1, c0, c1 = _aoi_pixel_box(tr, bbox, dvv.height, dvv.width)
                    data = {"vv": _read(dvv, r0, r1, c0, c1), "vh": _read(dvh, r0, r1, c0, c1)}
            except FileNotFoundError as exc:
                log(f"skip {product.name}: {exc}")
                continue
            wins = pick_windows(data["vv"], data["vh"], n_chips)
            score = sum(w["targets"] for w in wins)
            log(f"{aoi}: {product.acquired_at} {product.platform} orbit {product.relative_orbit}: "
                f"{len(wins)} windows, targets {[w['targets'] for w in wins]}")
            if wins and (best is None or (len(wins) >= min(2, n_chips), score) > best[0]):
                best = ((len(wins) >= min(2, n_chips), score), product, opened, wins, data, (r0, r1, c0, c1))
            if date:
                break
        if best is None:
            raise RuntimeError(f"no open-water window with bright targets found for {aoi}")
        _, primary, opened, wins, data, (r0, r1, c0, c1) = best
        log(f"{aoi}: using {primary.name} via {opened.source}")
        with rasterio.open(opened.paths["vv"]) as dvv, rasterio.open(opened.paths["vh"]) as dvh:
            tr = geo.gcp_transformer(dvv.gcps[0])
            for w in wins:
                w["row"] += r0
                w["col"] += c0
            scene = _write_scene(primary, aoi, scene_id_for(aoi, primary), opened, dvv, tr, wins, data,
                                 (r0, c0), ds_vh=dvh, extra_geo={"aoi_pixel_box": [r0, r1, c0, c1]})
            # Centre lon/lat of the AOI read and of each chip, to find the same ground in other passes.
            aoi_centre = geo.rowcol_to_lonlat(tr, (r0 + r1) / 2, (c0 + c1) / 2)
            chip_centres = [geo.rowcol_to_lonlat(tr, w["row"] + CHIP / 2, w["col"] + CHIP / 2) for w in wins]
            ref_vh = np.log(np.maximum(data["vh"].astype(np.float32), 1.0))
        _save_scene(scene)
        update_index(scene, [])

        historical: list[tuple[int, Scene]] = []
        for days in hist_days:
            for hp in pick_historical(aoi, primary, days)[:3]:
                hid = scene_id_for(aoi, hp)
                if hid == scene.scene_id or any(s.scene_id == hid for _, s in historical):
                    continue
                try:
                    hopened = sources.locate(hp, prefer)
                    with rasterio.open(hopened.paths["vv"]) as dvv, rasterio.open(hopened.paths["vh"]) as dvh:
                        gcps, _ = dvv.gcps
                        htr = geo.gcp_transformer(gcps)
                        # Residual shift between passes, from the land/coast inside the AOI read.
                        hr, hc = geo.lonlat_to_rowcol(htr, *aoi_centre)
                        ah, aw = ref_vh.shape
                        hr0, hc0 = int(round(hr[0] - ah / 2)), int(round(hc[0] - aw / 2))
                        shift, quality = (0, 0), 0.0
                        if hr0 >= 0 and hc0 >= 0 and hr0 + ah <= dvv.height and hc0 + aw <= dvv.width:
                            hvh = np.log(np.maximum(_read(dvh, hr0, hr0 + ah, hc0, hc0 + aw).astype(np.float32), 1.0))
                            dr, dc, quality = phase_shift(ref_vh, hvh)
                            if quality >= 8 and max(abs(dr), abs(dc)) <= 30:
                                shift = (dr, dc)
                        hw = []
                        for w, (lon, lat) in zip(wins, chip_centres):
                            rr, cc = geo.lonlat_to_rowcol(htr, lon, lat)
                            hw.append({"chip_id": None, "row": int(round(rr[0] - CHIP / 2)) + shift[0],
                                       "col": int(round(cc[0] - CHIP / 2)) + shift[1]})
                        for i, w in enumerate(hw):
                            w["chip_id"] = f"{aoi}-{i:03d}"
                        days_actual = round((primary.start - hp.start).total_seconds() / 86400)
                        hscene = _write_scene(hp, aoi, hid, hopened, dvv, htr, hw, None, (0, 0), ds_vh=dvh,
                                              extra_geo={"primary_scene_id": scene.scene_id,
                                                         "days_before_primary": days_actual,
                                                         "coregistration": {"method": "GCP spline + phase correlation of VH over the AOI",
                                                                            "shift_applied_px": list(shift),
                                                                            "peak_quality": round(quality, 1)}})
                    _save_scene(hscene)
                    historical.append((days_actual, hscene))
                    log(f"{aoi}: historical {hid} ({hp.name}) {days_actual} d earlier, shift {shift}, q={quality:.1f}")
                    break
                except Exception as exc:  # try the next candidate pass
                    log(f"{aoi}: historical candidate {hp.name} failed: {exc!r}")
        if historical:
            scene.historical_scene_id = historical[0][1].scene_id
            _save_scene(scene)
        update_index(scene, historical)
    return scene
