# SMP contract between streams

The Python pipeline and the web app meet **only** in the files below. The schema is
`pipeline/smp/contract.py` (pydantic); this file explains it. Examples: `artifacts/_fixtures/`.

## Rules

1. Each stream writes only inside its own folder (see `PLAN.md` §4). Shared files
   (`contract.py`, this file, fixtures) change only through the coordinator.
2. Every scene, run and model card carries `provenance: "real" | "mock"`. Model outputs are
   never invented under `real`. The web app shows a "simulated" badge for `mock`.
3. Heavy inputs live in `SMP_DATA_DIR` (default `/Users/itodorov/code/RedTeamingProject/data`,
   an absolute path shared by all worktrees, git-ignored). `artifacts/` holds only small files.
4. Paths inside JSON are relative: to `ARTIFACTS_DIR` for anything the web reads, to
   `DATA_DIR` for `Chip.npy`.
5. Python env: `conda run -n smp ...` (Python 3.11, torch+MPS, ART, rasterio). Add a
   dependency with `pip install` into `smp` and list it in `pipeline/pyproject.toml`.
   Anything with conflicting pins gets its own env (e.g. `smp-rslearn`).
6. Code, UI and report are in English. Every image derived from Sentinel data shows
   "Contains modified Copernicus Sentinel data 2026".

## Layout

```
data/                                (git-ignored)
  products/<product_name>/           downloaded Sentinel-1 GRD
  chips/<scene_id>/<chip_id>.npy     float32 [C,H,W]
  weights/<model_id>/
artifacts/
  manifest.json                      Manifest
  swaths.geojson                     FeatureCollection of recent Sentinel-1 footprints (globe)
  scenes/<scene_id>/scene.json       Scene
  scenes/<scene_id>/quicklook.webp
  scenes/<scene_id>/chips/<chip_id>.webp
  runs/<run_id>/run.json             Run
  runs/<run_id>/{clean,after,diff}.webp
  report/report.json                 see below
  report/report.html, report.pdf
  _fixtures/                         same tree, provenance "mock"; web and report develop against it
```

`swaths.geojson` feature properties: `product_name`, `platform`, `acquired_at`,
`orbit_direction`, `relative_orbit`. Geometry is the catalogue footprint (lon/lat polygon).

## Chips

- 800×800 px windows at native 10 m spacing, sea areas with anchored vessels preferred.
- `channels` and `units` on the `Scene` describe the `.npy`. Default: `["vv","vh"]`, `"dn"`
  (raw GRD digital numbers as float32), so a perturbation can be rounded back to uint16 and
  claimed to survive the product format.
- Chips of a `historical_scene_id` use the same `chip_id` and the same geographic window.

## Runs

- `kind: clean` — baseline. `detections_clean` filled, `metrics` null.
- `kind: perturbation` — `threat_model: white_box` (gradients from the target itself) or
  `transfer` (perturbation computed on `surrogate_model_id`, evaluated on `model_id`).
  `survives_product_format: true` only if the perturbed chip was rounded and clipped to the
  product dtype before the final inference.
- `kind: stress` — natural variation (speckle, another date). No threat model.
- Matching: a clean detection is `retained` if a detection after the change lies within
  `match_radius_px`; otherwise `vanished`. Unmatched detections after are `new`.
- `sweep` is the strength → vanish-rate curve used for "operating limits" in the report.
- `run_id = <model_id>__<chip_id>__<name>`, e.g. `ai2-vds-frcnn__varna-000__transfer-pgd`.

## Report (`report/report.json`)

```
{ "schema_version": "1", "generated_at": "...", "provenance": "real|mock",
  "headline": { "run_id": "...", "sentence": "..." },
  "scores": [ { "test": "white_box|transfer|speckle|other_date|checksum",
                "grade": "A".."E", "summary": "...", "run_ids": [...] } ],
  "operating_limits": [ { "test": "...", "safe_up_to": 0.0, "unit": "dB", "note": "..." } ],
  "frameworks": [ { "framework": "MITRE ATLAS", "items": [ { "id": "AML.T....", "name": "...",
                    "url": "...", "evidence_run_ids": [...] } ] },
                  { "framework": "SPACE-SHIELD|EU AI Act|NIS2|EU Space Act", "sentence": "..." } ],
  "defense": { "checksum": { "scene_id": "...", "verified": true, "tamper_detected": true } },
  "recommendations": [ { "audience": "operator|developer|assessor", "text": "..." } ],
  "attribution": "..." }
```

`recommendations` are in priority order. `audience` names who acts on each one: `operator` runs the
model in service (input checks, operating limits, procedures), `developer` trains and releases it,
`assessor` closes gaps in this assessment before its figures are relied on.

ATLAS ids must be checked against atlas.mitre.org before they are written. The other four
frameworks get one sentence each and no article numbers; EU Space Act is marked as not final.

## Model ids

| id | what | role |
|---|---|---|
| `ai2-vds-frcnn` | Allen AI `vessel-detection-sentinels` Sentinel-1 Faster R-CNN | first target, later surrogate |
| `ai2-rslearn-s1` | Allen AI `rslearn_projects` Sentinel-1 vessel detector (Skylight) | main target, 2 h time box |
| `smp-toy` | small 2-channel torchvision detector, random or briefly trained | tests and last-resort fallback, `third_party: false` |

## CLI (each stream adds its sub-command to `python -m smp`)

```
python -m smp data search|fetch|chip|swaths      # A
python -m smp defense checksum <scene_id>        # A
python -m smp model predict <model_id> <chip_id> # B
python -m smp perturb run|batch <model_id> ...  # C (--threat white_box|transfer)
python -m smp stress <model_id> <chip_id> ...    # D
python -m smp report build                       # E
python -m smp manifest build                     # coordinator
```
