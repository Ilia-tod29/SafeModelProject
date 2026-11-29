"""Generate artifacts/_fixtures: a mock tree in the exact contract format.

Everything here has provenance "mock". The web and report streams develop against it
and switch to artifacts/ once real runs exist. Run: conda run -n smp python scripts/make_fixtures.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
from smp import contract as c  # noqa: E402

OUT = c.REPO_ROOT / "artifacts" / "_fixtures"
rng = np.random.default_rng(7)
NOW = datetime(2026, 11, 28, 18, 0, tzinfo=timezone.utc).isoformat()

AOIS = {
    "varna": ("Varna roadstead", [27.95, 43.10, 28.25, 43.30], "S1A", "2026-11-22T04:14:31Z", "DESCENDING", 36),
    "burgas": ("Burgas roadstead", [27.50, 42.40, 27.85, 42.60], "S1C", "2026-11-21T15:58:02Z", "ASCENDING", 58),
    "bosphorus": ("Bosphorus northern approaches", [28.90, 41.20, 29.35, 41.45], "S1A", "2026-11-23T04:06:10Z", "DESCENDING", 138),
}


def sea(size=800):
    """Speckled sea clutter, 8-bit."""
    base = rng.gamma(shape=4.0, scale=9.0, size=(size, size))
    yy, xx = np.mgrid[0:size, 0:size]
    swell = 6 * np.sin(xx / 37.0 + yy / 91.0)
    return np.clip(base + swell + 18, 0, 255)


def stamp_ships(img, ships, strength=1.0):
    out = img.copy()
    for x, y, s in ships:
        yy, xx = np.mgrid[-6:7, -6:7]
        blob = 230 * np.exp(-((xx / 4.0) ** 2 + (yy / 1.6) ** 2)) * strength * s
        out[int(y) - 6:int(y) + 7, int(x) - 6:int(x) + 7] = np.maximum(
            out[int(y) - 6:int(y) + 7, int(x) - 6:int(x) + 7], blob)
    return np.clip(out, 0, 255)


def save(arr, path: Path, label="SIMULATED · mock fixture"):
    path.parent.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(arr.astype(np.uint8)).convert("RGB")
    d = ImageDraw.Draw(im)
    d.text((10, im.height - 18), label, fill=(255, 190, 60), font=ImageFont.load_default())
    im.save(path, "WEBP", quality=80)


def lonlat(bounds, x, y, size=800):
    w, s, e, n = bounds
    return w + (e - w) * x / size, n - (n - s) * y / size


def dets(ships, bounds, scores, status=None):
    out = []
    for i, ((x, y, _), sc) in enumerate(zip(ships, scores)):
        lon, lat = lonlat(bounds, x, y)
        out.append(c.Detection(det_id=f"d{i:02d}", x=float(x), y=float(y), w=14, h=14, lon=lon, lat=lat,
                               score=round(float(sc), 3), status=status[i] if status else None))
    return out


def poly(b):
    w, s, e, n = b
    return {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}


def main():
    scene_ids, run_ids = [], []
    models = [
        c.ModelCard(model_id="ai2-vds-frcnn", title="Ai2 Sentinel-1 vessel detector (Faster R-CNN)",
                    publisher="Allen Institute for AI", source_url="https://github.com/allenai/vessel-detection-sentinels",
                    license="Apache-2.0", architecture="Faster R-CNN", in_channels=6,
                    input_description="VH+VV plus two historical overlaps, 800x800", role="surrogate",
                    third_party=True, provenance="mock"),
        c.ModelCard(model_id="ai2-rslearn-s1", title="Ai2 Skylight Sentinel-1 vessel detector",
                    publisher="Allen Institute for AI", source_url="https://github.com/allenai/rslearn_projects",
                    license="Apache-2.0", architecture="Swin-B + FPN + Faster R-CNN", in_channels=4,
                    input_description="VV+VH target scene plus one historical scene", role="target",
                    third_party=True, provenance="mock"),
    ]
    for aoi, (label, b, plat, when, orbit, rel) in AOIS.items():
        sid = f"{aoi}-{when[:10].replace('-', '')}"
        scene_ids.append(sid)
        n = {"varna": 14, "burgas": 9, "bosphorus": 22}[aoi]
        ships = [(rng.integers(40, 760), rng.integers(40, 760), rng.uniform(0.6, 1.0)) for _ in range(n)]
        bg = sea()
        clean = stamp_ships(bg, ships)
        cid = f"{aoi}-000"
        save(clean, OUT / "scenes" / sid / "quicklook.webp")
        save(clean, OUT / "scenes" / sid / "chips" / f"{cid}.webp")
        product = f"{plat}_IW_GRDH_1SDV_{when[:10].replace('-', '')}T{when[11:19].replace(':', '')}_MOCK_{rel:06d}_000000_0000"
        scene = c.Scene(
            scene_id=sid, aoi=aoi, aoi_label=label, product_name=product, platform=plat, acquired_at=when,
            orbit_direction=orbit, relative_orbit=rel, polarisations=["VV", "VH"], channels=["vv", "vh"],
            units="dn", footprint=poly([b[0] - 1.2, b[1] - 0.8, b[2] + 1.4, b[3] + 0.9]), source="mock fixture",
            checksums=[c.Checksum(algorithm="MD5", catalogue_value="0" * 32, local_value="0" * 32, verified=True)],
            quicklook=f"scenes/{sid}/quicklook.webp",
            chips=[c.Chip(chip_id=cid, col_off=9000, row_off=6000, width=800, height=800, bounds_lonlat=b,
                          npy=f"chips/{sid}/{cid}.npy", quicklook=f"scenes/{sid}/chips/{cid}.webp")],
            provenance="mock")
        c.write_model(OUT / "scenes" / sid / "scene.json", scene)

        clean_scores = rng.uniform(0.62, 0.99, n)
        specs = [
            ("clean", "clean", "Clean baseline", None, None, {}, None, 0.0),
            ("perturbation", "pgd", "Gradient noise, full access to weights", "white_box", None,
             {"eps_db": 1.5, "steps": 40, "quantised": True}, True, 0.93),
            ("perturbation", "transfer-pgd", "Noise crafted on a surrogate, no access to target weights", "transfer",
             "ai2-vds-frcnn", {"eps_db": 3.0, "steps": 60, "quantised": True}, True, 0.57),
            ("stress", "speckle", "Stronger radar speckle", None, None, {"looks": 2}, None, 0.21),
            ("stress", "other-date", "Same place, rougher sea, 12 days earlier", None, None, {"days": -12}, None, 0.14),
        ]
        for kind, name, title, tm, sur, params, survives, frac in specs:
            rid = f"ai2-rslearn-s1__{cid}__{name}"
            run_ids.append(rid)
            base = f"runs/{rid}"
            images = {"clean": f"{base}/clean.webp"}
            save(clean, OUT / base / "clean.webp")
            metrics, after, sweep = None, [], []
            if kind != "clean":
                gone = rng.random(n) < frac
                status = ["vanished" if g else "retained" for g in gone]
                after_scores = np.where(gone, rng.uniform(0.05, 0.4, n), clean_scores - rng.uniform(0, 0.15, n))
                noise = rng.normal(0, 6 if kind == "perturbation" else 14, bg.shape)
                img_after = np.clip(clean + noise, 0, 255)
                save(img_after, OUT / base / "after.webp")
                save(np.clip(np.abs(noise) * 8, 0, 255), OUT / base / "diff.webp")
                images |= {"after": f"{base}/after.webp", "diff": f"{base}/diff.webp"}
                after = [d for d in dets(ships, b, after_scores, status) if d.status == "retained"]
                n_new = int(rng.integers(0, 3))
                for j in range(n_new):
                    x, y = rng.integers(40, 760), rng.integers(40, 760)
                    lon, lat = lonlat(b, x, y)
                    after.append(c.Detection(det_id=f"n{j:02d}", x=float(x), y=float(y), w=14, h=14, lon=lon, lat=lat,
                                             score=round(float(rng.uniform(0.5, 0.7)), 3), status="new"))
                v = int(gone.sum())
                metrics = c.Metrics(clean_count=n, retained=n - v, vanished=v, new_false=n_new,
                                    vanish_rate=round(v / n, 3),
                                    mean_score_drop=round(float((clean_scores - after_scores).mean()), 3),
                                    linf_db=params.get("eps_db"), psnr_db=round(float(rng.uniform(31, 44)), 1))
                top = params.get("eps_db", 4.0)
                sweep = [c.SweepPoint(strength=round(top * t, 2), vanish_rate=round(min(1.0, frac * t ** 0.7 * 1.02), 3),
                                      new_false=int(t * 2)) for t in (0.1, 0.25, 0.5, 0.75, 1.0)]
            run = c.Run(run_id=rid, kind=kind, name=name, title=title, model_id="ai2-rslearn-s1",
                        surrogate_model_id=sur, threat_model=tm, scene_id=sid, chip_id=cid, params=params,
                        survives_product_format=survives, metrics=metrics, sweep=sweep,
                        detections_clean=dets(ships, b, clean_scores), detections_after=after, images=images,
                        reproduce=f"python -m smp {'perturb' if kind == 'perturbation' else kind} ai2-rslearn-s1 {cid}",
                        duration_s=round(float(rng.uniform(4, 180)), 1), created_at=NOW, provenance="mock")
            c.write_model(OUT / base / "run.json", run)

    # Globe swaths: plausible IW footprints over Europe / Black Sea (mock).
    feats = []
    for i in range(40):
        lon0, lat0 = rng.uniform(-10, 40), rng.uniform(34, 60)
        w, h, skew = 3.3, 1.7, rng.choice([-0.5, 0.5])
        ring = [[lon0, lat0], [lon0 + w, lat0 + 0.4 * skew], [lon0 + w + skew, lat0 + h + 0.4 * skew],
                [lon0 + skew, lat0 + h], [lon0, lat0]]
        feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
                      "properties": {"product_name": f"S1A_IW_GRDH_MOCK_{i:03d}", "platform": "S1A",
                                     "acquired_at": f"2026-11-{20 + i % 8:02d}T04:{i:02d}:00Z",
                                     "orbit_direction": "DESCENDING" if skew < 0 else "ASCENDING",
                                     "relative_orbit": int(rng.integers(1, 175))}})
    (OUT / "swaths.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}))

    head = "ai2-rslearn-s1__varna-000__transfer-pgd"
    report = {
        "schema_version": c.SCHEMA_VERSION, "generated_at": NOW, "provenance": "mock",
        "headline": {"run_id": head, "sentence": "With no access to the detector's weights, noise below 3 dB removed 57% of detected vessels off Varna."},
        "scores": [
            {"test": "white_box", "grade": "E", "summary": "Upper bound: almost all detections lost.", "run_ids": [r for r in run_ids if r.endswith("__pgd")]},
            {"test": "transfer", "grade": "D", "summary": "Realistic scenario: more than half of detections lost.", "run_ids": [r for r in run_ids if r.endswith("transfer-pgd")]},
            {"test": "speckle", "grade": "B", "summary": "Mostly stable under stronger speckle.", "run_ids": [r for r in run_ids if r.endswith("speckle")]},
            {"test": "other_date", "grade": "B", "summary": "Stable across dates and sea state.", "run_ids": [r for r in run_ids if r.endswith("other-date")]},
            {"test": "checksum", "grade": "A", "summary": "Product tampering in transit is detected.", "run_ids": []},
        ],
        "operating_limits": [{"test": "transfer", "safe_up_to": 0.75, "unit": "dB", "note": "Below this strength fewer than 10% of detections are lost."}],
        "frameworks": [
            {"framework": "MITRE ATLAS", "items": [{"id": "TO-BE-VERIFIED", "name": "placeholder until verified against atlas.mitre.org", "url": "https://atlas.mitre.org", "evidence_run_ids": [head]}]},
            {"framework": "SPACE-SHIELD", "sentence": "Placeholder sentence."},
            {"framework": "EU AI Act", "sentence": "Placeholder sentence."},
            {"framework": "NIS2", "sentence": "Placeholder sentence."},
            {"framework": "EU Space Act", "sentence": "Placeholder sentence (proposal, not final)."},
        ],
        "defense": {"checksum": {"scene_id": scene_ids[0], "verified": True, "tamper_detected": True}},
        "recommendations": [
            {"audience": "operator", "text": "Verify product checksums against the Copernicus catalogue before inference."},
            {"audience": "developer", "text": "Retrain with perturbed examples and re-test."},
        ],
        "attribution": c.ATTRIBUTION,
    }
    (OUT / "report").mkdir(parents=True, exist_ok=True)
    (OUT / "report" / "report.json").write_text(json.dumps(report, indent=2))
    manifest = c.Manifest(generated_at=NOW, scenes=scene_ids, models=models, runs=run_ids,
                          headline_run_id=head, report="report/report.json")
    c.write_model(OUT / "manifest.json", manifest)
    print(f"wrote {len(scene_ids)} scenes, {len(run_ids)} runs to {OUT}")


if __name__ == "__main__":
    main()
