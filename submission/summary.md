# SMP (SafeModelProject)

**Test your Earth-observation AI before an adversary does.**
12th CASSINI Hackathon, Bulgarian hub · Challenge #1: Cybersecurity for space-based strategic enablers

## The problem

Copernicus imagery is increasingly read by AI models, not by people: a model finds the ships, and an operator acts on its output. Europe invests in protecting the satellites, the links and the data. The model at the end of the chain is rarely tested against a deliberate adversary, or even against the natural variation of the imagery. Once deployed, a model is frozen: a fixed target that can be studied and probed again and again. A model that silently stops seeing vessels is a cyber-resilience failure of the service built on Copernicus, in exactly the regions where it matters most.

## The solution

SMP is an assurance service, and later a product. A customer connects a model; SMP stress-tests it on free Copernicus Sentinel data and returns a report that says where the model breaks, within which limits it can be trusted, and how to harden it. The prototype runs four kinds of test and one defence:

| Test | What it answers |
|---|---|
| Crafted noise, full access to the weights | The upper bound: the worst case |
| Crafted noise, no access (realistic level) | Noise is crafted on a different, surrogate model, written back into the product format as integers, then given to the target through its normal processing |
| Natural stress: radar speckle | Does the model hold when the image is simply noisier? |
| Natural stress: same place, another date | Does it hold under a different sea state? |
| Defence: product checksum | Each product is compared with the checksum published in the Copernicus catalogue, so a file altered after publication is caught before the model sees it |

The measure is simple and needs no labels: compared with the clean run of the same model on the same image, how many detected vessels vanish, how many false ones appear, and how strong the change had to be. If a model holds, the report says so.

## The prototype built this weekend

- **Task:** ship detection on Sentinel-1 radar imagery of the Black Sea: the Varna and Burgas roadsteads and the approaches to the Bosphorus.
- **Models under test:** openly published third-party vessel detectors from the Allen Institute for AI (Apache-2.0). We did not train them and cannot tune them in our favour.
- **Result:** [TBD: headline sentence from the generated report.] At the realistic level [TBD]% of detected vessels vanished; with full access (upper bound) [TBD]%. [TBD] scenes, [TBD] models, [TBD] test runs.
- **Report:** generated from the results, mapped to MITRE ATLAS techniques, with links to ESA SPACE-SHIELD, the EU AI Act, NIS2 and the EU Space Act proposal.
- **Product site:** landing page with a 3D descent from orbit to the scene, a results dashboard with before and after, the report, and the checksum defence.
- **Honesty rule:** every result file carries a provenance field (real or mock). Mock-ups, such as the "connect your model" screen, are labelled on screen.

All code was written during the hackathon, using only public libraries, public model weights and open data.

## Link with the theme and challenge #1

The challenge asks for services that use European space data "to validate signals, identify anomalies using Earth observation data, and help improve cybersecurity across Europe", because Copernicus services are "increasingly vulnerable to cyberattacks, particularly in conflict zones". The AI model that interprets Copernicus imagery is part of that service chain, and today it is the least examined part. SMP validates it: it measures how the model behaves under hostile and under natural changes of the input, verifies the integrity of the input product itself, and gives the operator evidence and concrete hardening steps. It is a defensive assessment tool: it works on open data and published models, on copies of images, and never against an operational system.

## Use of EU space data

Copernicus is not an add-on here; the service cannot exist without it. It is used in four ways:

1. **Test range.** Free, global, repeating Sentinel-1 imagery (IW GRD, 10 m pixel spacing) makes every test reproducible by the customer.
2. **Raw material.** The perturbations are computed on the product's own digital numbers and written back in the product format.
3. **Stress test.** The revisit of Sentinel-1 gives the same place on another date, a natural robustness test.
4. **Defence.** The Copernicus Data Space Ecosystem catalogue publishes a checksum for each product; SMP verifies downloaded products against it.

## Innovation

- **Realistic by design.** The published scepticism about adversarial attacks is that they are lab exercises. SMP leads with the scenario without access to the target model and with the perturbation surviving the product format, and reports the full-access result only as an upper bound.
- **Domain layer.** General AI red-teaming tools cover generic image models. We found no commercial product dedicated to Earth-observation or radar models, and ESA's public SPACE-SHIELD matrix lists no AI-specific techniques (checked November 2026).
- **Attack and natural variation on one scale.** The same measure covers a crafted perturbation, radar speckle and a change of date, so a customer sees operating limits, not a list of attacks.

## Customers and business model

Buyers, in order of accessibility: companies that sell Earth-observation AI to defence and security; Frontex, EMSA and SatCen; ministries of defence; insurers and financial firms that rely on satellite analytics; space operators preparing for the EU Space Act (still a proposal).

They buy **the report** (an assessment per model) and then **the re-test** each time the model is retrained. For customers who cannot share a model, an on-premise version runs at their site without internet. Prices are hypotheses to be tested in the first pilot.

## Plan for the next 1 to 5 years

| When | Step |
|---|---|
| Year 1 | Public benchmark of popular Sentinel models; first pilot with an EO company, on their premises |
| Year 2 | More test types: data poisoning, backdoors, physical patterns, model extraction |
| Year 3 | Defence layer: Sentinel-1 against Sentinel-2 cross-check, comparison with the history of the place |
| Year 4 | Continuous control: automatic re-test of every new model version |
| Year 5 | Partnerships (ESA Phi-lab, INSAIT) and a contribution of AI-specific techniques to SPACE-SHIELD |

Known limits, stated openly: 10 m pixel spacing is not enough for small objects, so tests for defence customers end on their own imagery; the EU Space Act is not final; the tool is dual use and needs customer vetting.

## Team

[TBD: Name Surname, Technical lead] · [TBD: Name Surname, Business lead] · [TBD: Name Surname, EO / domain lead]

*Contains modified Copernicus Sentinel data 2026. Models: Allen Institute for AI. Tools: Adversarial Robustness Toolbox, PyTorch, rasterio, Next.js.*
