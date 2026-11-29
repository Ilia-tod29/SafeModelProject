# Taikai project page: text ready to paste

Only the parts in [brackets] still need you: team, links. Every number was read from `artifacts/` on 29 Nov 2026; if the pipeline is re-run, `node submission/tools/fill-data.mjs` prints the current values.

## Project name

SMP (SafeModelProject)

## Tagline / short description

Which model do you have? Test it. SMP stress-tests Earth-observation AI on free Copernicus Sentinel data and reports where it breaks, the limit within which it is safe, and how to harden it.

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

Copernicus imagery is increasingly interpreted by AI models. The model that turns a Sentinel-1 image into "vessels detected" is part of the service chain, and it is the part that is least tested. If it stops reporting vessels, the service fails even though the satellite, the link and the data were never touched.

This weekend we measured that on real data. Two published Sentinel-1 vessel detectors were given the same 8 image chips of the Black Sea. Noise of at most 2 dB per pixel, crafted on the other public model without access to the one under test and written back in the product format, removed 18 of 55 detections (33%) from one and 1 of 53 from the other. With full access to the weights, both lost every detection. Heavier radar speckle alone, with no attacker, removed 15 of 55 from the first model and none from the second. From the outside the two models look the same. An operator who cannot tell a fragile model from a robust one also cannot tell a natural failure from an attack.

SMP strengthens the cyber-resilience of that chain in three ways:

1. It validates the AI model: it measures how detections change under natural variation (speckle, gain, resolution, another date) and under crafted noise without and with access to the model. All of these were built and run on both models.
2. It validates the input: a check of each Sentinel product against the checksum published in the Copernicus catalogue. For the Varna product the original archive matches the catalogue checksums, the chips are pixel-identical to it, and a changed copy is rejected; the other five products used are not yet checked.
3. It gives the operator evidence, an operating limit and hardening steps in a generated report, mapped to MITRE ATLAS techniques and linked to ESA SPACE-SHIELD, the EU AI Act, NIS2 and the EU Space Act proposal.

SMP is a defensive assessment tool for peace and resilience: it works on open data and openly published models, on copies of images, and never against an operational system.

## Use of space data, services and signals

Copernicus is essential to SMP in four roles:

- Test range: Sentinel-1 IW GRD radar imagery (10 m pixel spacing) of three Black Sea areas: the Varna roadstead (23 Nov 2026), the Burgas roadstead (5 Nov 2026) and the northern approaches to the Bosphorus (6 Nov 2026). 9 scenes in total, including earlier passes of the same areas. Free and open data make every test reproducible.
- Raw material: the test changes, natural and crafted, are applied to the product's digital numbers and written back as integers in the product format.
- Stress test: Sentinel-1 revisit provides the same location on another date.
- Defence: the Copernicus Data Space Ecosystem catalogue (OData API) provides product search, acquisition footprints (400 recent footprints are drawn on the site's globe) and per-product MD5 and BLAKE3 checksums.

Data access, stated plainly: product search, footprints and checksums come from the Copernicus Data Space Ecosystem catalogue. For this prototype the pixels of the same Sentinel-1 GRD products were read from a public mirror (Microsoft Planetary Computer), because we did not yet have a Copernicus Data Space account for the full product download. For the Varna product we then downloaded the original archive from Copernicus Data Space and confirmed that the mirror pixels are identical to it.

Attribution: Contains modified Copernicus Sentinel data 2026.

## APIs, SDKs and libraries used

Data and services
- Copernicus Data Space Ecosystem: OData catalogue API (search, footprints, checksums)
- Sentinel-1 IW GRDH products; pixels read through the Microsoft Planetary Computer STAC API (public mirror)

Models under test (third party, not trained or modified by us)
- Allen Institute for AI, `allenai/vessel-detection-sentinels`: Sentinel-1 vessel detector, Apache-2.0
- Allen Institute for AI, `allenai/rslearn_projects`: Sentinel-1 vessel detection model, Apache-2.0

Pipeline (Python)
- PyTorch, torchvision
- rasterio, pyproj, shapely, NumPy, SciPy, Pillow
- pydantic, typer, Jinja2, requests, blake3, matplotlib
- Crafted noise: our own momentum PGD (MI-FGSM) on PyTorch autograd. Adversarial Robustness Toolbox (ART) is installed but not used in the submitted results

Web
- Next.js, React, three.js with React Three Fiber, GSAP, Lenis, Tailwind CSS

Pitch deck
- GSAP; Archivo and JetBrains Mono fonts (SIL OFL); Playwright, ffmpeg and python-pptx for the export

Frameworks referenced in the report
- MITRE ATLAS (official data file, version 2026.11): AML.T0002.001, AML.T0043 (.000 White-Box Optimization, .002 Black-Box Transfer), AML.T0044, AML.T0015, mitigation AML.M0014
- ESA SPACE-SHIELD; EU AI Act; NIS2; EU Space Act (proposal)

All code was written during the hackathon. Only public libraries, publicly released model weights and open data were used.

## Repository (optional)

[URL, if you decide to publish]

## Pitch file

Attach `SMP-pitch.pptx`. Keep `SMP-pitch-stills.pdf` at hand as a fallback.
