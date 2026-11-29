# SMP (SafeModelProject)

**Which model do you have? Test it.** An assurance service for Earth-observation AI, built on free Copernicus Sentinel data.
12th CASSINI Hackathon, Bulgarian hub · Challenge #1: Cybersecurity for space-based strategic enablers

## The problem

Copernicus imagery is increasingly read by AI models, not by people: a model finds the ships, and an operator acts on its output. Europe invests in protecting the satellites, the links and the data. The model at the end of the chain is rarely tested, neither against the natural variation of the imagery nor against a deliberate adversary. Once deployed it is frozen: a fixed target. A model that silently stops seeing vessels is a cyber-resilience failure of the service built on Copernicus, and from the outside an operator cannot tell a fragile model from a robust one, or a natural failure from an attack.

## What we found this weekend

We ran two openly published Sentinel-1 vessel detectors from the Allen Institute for AI (Apache-2.0, not trained or tuned by us) on the same 8 image chips from 3 Black Sea areas: the Varna roadstead (23 Nov 2026), the Burgas roadstead (5 Nov) and the northern approaches to the Bosphorus (6 Nov). Then we changed the image in two ways: noise crafted to make a model miss, at most 2 dB per pixel, and the natural variation of radar imagery, with no attacker.

| Detections lost, all 8 chips | Detector A (`vessel-detection-sentinels`) | Detector B (`rslearn_projects`) |
|---|---|---|
| Crafted noise, no access to the model (computed on the other detector), at most 2 dB | **18 of 55 (33%)**, grade C | **1 of 53 (2%)** |
| Crafted noise, full access to the weights (upper bound), at most 2 dB | **55 of 55 (100%)**, grade E | **53 of 53 (100%)** |
| Heavier speckle (added 4-look noise), no attacker | **15 of 55 (27%)**, grade C | **0 of 53** |
| Gain offset of -3 dB · coarser resolution (2x multilook) | 2 · 1 of 55 | 0 · 0 of 53 |

The realistic case leads. Without access to the detector's weights, noise crafted on the other published model and written back in the product's integer format removed 12 of 21 vessels (57%) at the Bosphorus approaches. To the eye the image is unchanged, and no test added false vessels. With full access both models lose every vessel; detector A already loses 87% at 0.5 dB. Same data, two answers: detector A is fragile to both transferred noise and natural speckle, detector B holds against both on this sample. A buyer cannot know which kind of model they have without testing it. The report gives operating limits: detector A lost fewer than 10% of detections on every chip up to 1 dB of transferred noise and up to an added speckle strength of 1/16 looks; with full access there is no safe margin.

In total: 9 Sentinel-1 scenes (including earlier passes used as history and as an "another date" comparison), 2 models, 112 runs (16 baselines, 64 natural variation, 32 crafted noise), all marked `provenance: real`. The sample is small (8 chips, about 55 detections per model) and the report says so.

## The solution

SMP is an assurance service, and later a product. A customer connects a model; SMP stress-tests it on Copernicus data and returns a report: where the model breaks, the limit within which it is safe, and how to harden it.

| Module | Status at submission |
|---|---|
| Natural stress: speckle, gain, resolution, another date | Built and run on both models |
| Report with grades, operating limits, recommendations, MITRE ATLAS techniques, and one-sentence links to ESA SPACE-SHIELD, the EU AI Act, NIS2 and the EU Space Act proposal | Built; generated from the results |
| Product site: scroll story from orbit to the scene, dashboard with before and after, report, "connect your model" (labelled mock-up) | Built |
| Checksum defence: compare each product with the MD5 and BLAKE3 values in the Copernicus catalogue | **Verified for one product** (Varna, 23 Nov 2026): the original archive matches the catalogue MD5 and BLAKE3, the chips read earlier from a public mirror are pixel-identical to it, and a copy with 4 changed bytes is rejected. The other 5 products used are not yet checked |
| Crafted noise, realistic level: perturbation computed on a surrogate model without access to the target, written back in the product format | **Built and run on both models**: 33% and 2% of detections lost at 2 dB |
| Crafted noise, full access (upper bound) | **Built and run on both models**: 100% lost at 2 dB |

The measure needs no labels and is the same for every module: compared with the clean run of the same model on the same image, how many detections vanish, how many false ones appear, and how strong the change had to be. Natural variation and deliberate attack end up on one scale. If a model holds, the report says so.

All code was written during the hackathon, with public libraries, public model weights and open data only.

## Link with the theme and challenge #1

The challenge asks for services that use European space data "to validate signals, identify anomalies using Earth observation data, and help improve cybersecurity across Europe". The AI model that interprets Copernicus imagery is part of the service chain and its least examined part. SMP validates it. The results are a security finding in themselves: with only public models and data, crafted noise removes a third of one model's detections, and ordinary speckle a quarter. Without a test, an operator cannot distinguish failure from interference. SMP is a defensive assessment tool for peace and resilience: open data, published models, copies of images, never an operational system.

## Use of EU space data

Copernicus is essential, in four roles. **Test range:** free, repeating Sentinel-1 IW GRD imagery (10 m pixel spacing) makes every test reproducible by the customer. **Raw material:** the changes are applied to the product's own digital numbers and written back as integers. **Stress test:** the revisit gives the same place on another date. **Defence:** the Copernicus Data Space Ecosystem catalogue publishes checksums for each product. Scene search, footprints and checksums come from the Copernicus catalogue; for this prototype the pixels were read from a public mirror of the same Sentinel-1 products, and for the Varna product the mirror pixels were confirmed identical to the original archive from Copernicus Data Space.

## Innovation

- **An operating limit, not a verdict.** The report states up to which strength of change a model can be trusted.
- **Model against model on the same Copernicus data.** The comparison is reproducible by anyone, because data and models are open.
- **Realistic by design.** The report leads with the case without access to the target, crafted on a public stand-in model and written back in the product format, answering the usual criticism that such attacks are lab exercises. Full access is shown only as the upper bound.
- **A missing layer.** General AI red-teaming tools cover generic image models; we found no commercial product for Earth-observation or radar models, and ESA's public SPACE-SHIELD matrix lists no AI-specific techniques (checked November 2026).

## Customers, business model, plan

Buyers, in order of accessibility: companies selling Earth-observation AI to defence and security; Frontex, EMSA, SatCen; ministries of defence; insurers and financial firms using satellite analytics; space operators preparing for the EU Space Act (still a proposal). They buy **the report** (an assessment per model) and **the re-test** at every retrain; an on-premise version serves customers who cannot share a model. Prices are hypotheses to be tested in the first pilot.

| When | Step |
|---|---|
| Year 1 | Wider crafted-noise sample (more chips, stand-in models and methods); checksum verified against the catalogue for every product; public benchmark of popular Sentinel models; first on-premise pilot |
| Years 2–3 | More test types (poisoning, backdoors, model extraction); defence layer (Sentinel-1 against Sentinel-2, history of the place) |
| Years 4–5 | Continuous re-test of every model version; partnerships (ESA Phi-lab, INSAIT); AI-specific techniques contributed to SPACE-SHIELD |

## Team

[TBD: Name Surname, Technical lead] · [TBD: Name Surname, Business lead] · [TBD: Name Surname, EO / domain lead]

*Contains modified Copernicus Sentinel data 2026. Models: Allen Institute for AI (Apache-2.0). Tools: PyTorch, rasterio, Next.js, three.js.*
