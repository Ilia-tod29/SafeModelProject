# Taikai project page: text ready to paste

Replace everything in [brackets]. Fields marked RESULT depend on the overnight run: take the values from `deck/data.json` after `node submission/tools/fill-data.mjs`.

## Project name

SMP (SafeModelProject)

## Tagline / short description

Test your Earth-observation AI before an adversary does. An assurance service that stress-tests AI models on free Copernicus Sentinel data and shows where they break and how to harden them.

## Summary (max 2 pages)

Attach `summary.pdf`, or paste the text of `summary.md`.

## Team coordinator

[Name Surname], [role], [email]

## Team members and roles

- [Name Surname]: Technical lead. [One line: what they built this weekend.]
- [Name Surname]: Business lead. [One line: customers, business model, pitch.]
- [Name Surname]: EO / domain lead. [One line: Sentinel-1 data, scenes, interpretation of results.]

## Link to video / screen capture of the prototype

[URL of the 60 to 90 second recording, see `demo-video-shotlist.md`]

## Link with the theme and the challenge

Challenge #1 asks for products and services that use European space data "to validate signals, identify anomalies using Earth observation data, and help improve cybersecurity across Europe", because Copernicus services are "increasingly vulnerable to cyberattacks, particularly in conflict zones where disruption can endanger individuals".

Copernicus imagery is increasingly interpreted by AI models. The model that turns a Sentinel-1 image into "vessels detected" is part of the service chain, and it is the part that is least tested. If it can be made to miss vessels, the service fails even though the satellite, the link and the data were never touched.

SMP strengthens the cyber-resilience of that chain in three ways:

1. It validates the AI model: it measures how detections change under crafted noise (with and without access to the model) and under natural variation (radar speckle, another date).
2. It validates the input: each Sentinel product is checked against the checksum published in the Copernicus catalogue, so a file altered after publication is detected before inference.
3. It gives the operator evidence and hardening steps in a report mapped to MITRE ATLAS, with links to ESA SPACE-SHIELD, the EU AI Act, NIS2 and the EU Space Act proposal.

SMP is a defensive assessment tool for peace and resilience: it works on open data and openly published models, on copies of images, and never against an operational system.

## Use of space data, services and signals

Copernicus is essential to SMP in four roles:

- Test range: Sentinel-1 IW GRD radar imagery (10 m pixel spacing) of the Black Sea: the Varna and Burgas roadsteads and the approaches to the Bosphorus. Free and open data make every test reproducible.
- Raw material: perturbations are computed on the product's digital numbers and written back in the product format.
- Stress test: Sentinel-1 revisit provides the same location on another date as a natural robustness test.
- Defence: the Copernicus Data Space Ecosystem catalogue (OData API) provides product search, footprints and per-product checksums (MD5, BLAKE3), which SMP uses to verify product integrity.

RESULT: [N] Sentinel-1 scenes were used, acquired [dates].

Attribution: Contains modified Copernicus Sentinel data 2026.

## APIs, SDKs and libraries used

Confirm this list against `pipeline/pyproject.toml` and `web/package.json` before pasting.

Data and services
- Copernicus Data Space Ecosystem: OData catalogue API and product download (Sentinel-1 IW GRDH)

Models under test (third party, not trained by us)
- Allen Institute for AI, `allenai/vessel-detection-sentinels` (Sentinel-1 vessel detector, Apache-2.0)
- Allen Institute for AI, `allenai/rslearn_projects` (Sentinel-1 vessel detection model, Apache-2.0) [keep only if it ran]

Pipeline (Python)
- PyTorch, torchvision
- Adversarial Robustness Toolbox (ART), MIT licence
- rasterio, NumPy, pydantic

Web
- Next.js, React, three.js / React Three Fiber

Pitch deck
- GSAP (animation), IBM Plex fonts (SIL OFL), Playwright, ffmpeg and python-pptx for the export

Frameworks referenced in the report
- MITRE ATLAS; ESA SPACE-SHIELD; EU AI Act; NIS2; EU Space Act (proposal)

All code was written during the hackathon. Only public libraries, publicly released model weights and open data were used.

## Repository (optional)

[URL, if you decide to publish]

## Pitch file

Attach `SMP-pitch.pptx`. Keep `SMP-pitch-stills.pdf` at hand as a fallback.
