# SMP business case (one page)

**What it is.** An assurance service for Earth-observation AI: we test a customer's model on free Copernicus Sentinel data before an adversary does, and deliver a report on where it breaks, within which limits it holds and how to harden it. A service first, a product later.

## Customers, in order of accessibility

| # | Customer | Why they care |
|---|---|---|
| 1 | Companies selling EO AI to defence and security | Their buyers ask for evidence; a third-party robustness report is a sales argument |
| 2 | Frontex, EMSA, SatCen (users and providers of Copernicus security services) | They act on automated detections at sea and at borders |
| 3 | Ministries of defence, including the Bulgarian one, and NATO | Acceptance testing of procured AI |
| 4 | Insurers and financial firms using satellite analytics | Decisions with money attached depend on model output |
| 5 | Space operators preparing for the EU Space Act | The proposal contains cybersecurity and risk-management requirements |

## What they buy

1. **The report**: an assessment of one model. Scores per test type, operating limits, before and after evidence, MITRE ATLAS techniques and links to the EU frameworks, hardening recommendations.
2. **The re-test**: the same assessment repeated for each retrained version, with a comparison between versions.
3. **On-premise**: the tests run at the customer's site, without internet, for models that cannot leave the building.

## Evidence from the prototype

Two published Sentinel-1 vessel detectors, the same 8 Black Sea image chips. Noise of at most 2 dB per pixel, crafted on the other public model without access to the one under test: one lost 18 of 55 detections (33%), the other 1 of 53. With full access to the weights both lost every detection. Heavier radar speckle alone, with no attacker: 15 of 55 (27%) against 0 of 53. A buyer cannot see that difference without a test, and it is the reason to re-test each new version. Source: `artifacts/report/report.json` and the run files, 29 Nov 2026.

## Pricing: hypotheses only

These numbers are our own starting assumptions for the first customer conversations. They are not based on market data and have not been tested with any buyer.

| Offer | Hypothesis |
|---|---|
| Assessment of one model | EUR 15,000 to 40,000, depending on the number of test types and scenes |
| Re-test subscription | EUR 3,000 to 8,000 per month per model |
| On-premise licence | from EUR 100,000 per year, with support |

No market size is stated here: we have no figure that we could defend.

## Why now

- **Regulation is being written.** The Commission proposed the EU Space Act on 25 June 2025, with cybersecurity requirements for space operators. It is not adopted: Parliament confirmed its negotiating mandate on 25 November 2026 and the Council has not yet reached a general approach. Requirements can still change.
- **The frameworks have a gap.** ESA's public SPACE-SHIELD matrix of attacks on space systems lists no AI-specific techniques (checked November 2026).
- **The agencies want it.** ESA Phi-lab lists "robustness against data drift and adversarial perturbations" among the goals of its foundation-model work and asks "How to resist adversarial attacks?" on its AI4EO page.
- **The scepticism is an opening.** CSET (Georgetown, 2023) notes that such attacks "have mostly occurred in research settings". A service that leads with realistic scenarios, and reports honestly when a model holds, answers that directly.
- **No domain product found.** General AI red-teaming vendors cover generic image models; we found no commercial offer dedicated to EO or radar models.

## Roadmap, 1 to 5 years

Each step starts only when its condition is met (from `FUTURE.md`). The years are our plan, not a commitment.

| Year | Step | Starts when |
|---|---|---|
| 1 | Finish the MVP: checksum verified against the catalogue for every product (today: the Varna product only); a wider crafted-noise sample (more chips, stand-in models and methods; both levels already run on 8 chips and 2 models) | Now |
| 1 | Public benchmark: how robust are popular Sentinel models. Second task: classification on EuroSAT / BigEarthNet v2 | The MVP gives repeatable numbers on at least 3 scenes |
| 1 | Pilot with an EO company, on their premises, without internet | The benchmark and a report a third party can read alone exist |
| 2 | More tests: data poisoning, backdoors, physical patterns at 10 m, model extraction by queries | The pilot confirms which threats the customer cares about |
| 3 | Defence layer: Sentinel-1 against Sentinel-2 cross-check, comparison with the history of the place, retraining advice | At least two test types exist to measure a defence against |
| 4 | Continuous control: automatic re-test of each new version | A customer retrains regularly |
| 5 | Partnerships: ESA Phi-lab, INSAIT; contribution of AI-specific techniques to SPACE-SHIELD | The benchmark is published |

## Open questions we do not hide

- **Pixel spacing.** 10 m is not enough for small objects; for defence customers the final tests run on their own imagery.
- **Dual use.** Customer vetting, access control and possibly export control; legal advice is needed before the first contract.
- **Licences.** xView3 is CC BY-NC-SA and stays out of the commercial line; the status of weights trained on it is unclear.
- **Ownership.** The MVP was written at a hackathon on an employer's machine; this must be settled before commercialisation.

## Sources and verification status

Checked against primary sources on 28 November 2026:

| Claim | Status | Source |
|---|---|---|
| EU Space Act proposed 25 June 2025, COM(2025) 335, not adopted; Parliament mandate confirmed 25 Nov 2026; no Council general approach | Verified | European Parliament Legislative Observatory, procedure 2025/0335(COD); Council progress report 15547/26 |
| The proposal contains cybersecurity requirements | Verified through the Commission's page and the EPRS briefing; the full legal text was not opened, so no article numbers are quoted | defence-industry-space.ec.europa.eu/eu-space-act_en |
| SPACE-SHIELD lists no AI/ML-specific techniques | Verified for the current public matrix data (168 techniques). **Not verified: any "2024 paper"**; do not cite one | spaceshield.esa.int |
| ESA Phi-lab robustness goal | Verified, quotes above | philab.esa.int (AI4EO focus page; foundation model initiatives page) |
| CSET scepticism | Verified, quotes above. The same report also expects attacks to become more frequent | Musser et al., "Adversarial Machine Learning and Cybersecurity", CSET, April 2023 |
| MITRE ATLAS ids AML.T0002.001 Acquire Public AI Artifacts: Models, AML.T0043 Craft Adversarial Data (.000 White-Box Optimization, .002 Black-Box Transfer), AML.T0044 Full AI Model Access, AML.T0015 Evade AI Model, AML.M0014 Verify AI Artifacts | Verified in the official ATLAS data file, version 2026.11; listed in the generated report | github.com/mitre-atlas/atlas-data |
| Allen AI repositories are Apache-2.0 | Verified. `vessel-detection-sentinels` was archived on 2 Nov 2026 (read-only). **Not verified: that Skylight uses the `rslearn_projects` Sentinel-1 model**; do not claim it | github.com/allenai |
| Copernicus catalogue exposes MD5 and BLAKE3 checksums per product | Verified by a live catalogue query. The documentation only lists the attribute; users have reported occasional missing or mismatching checksums (not checked by us) | catalogue.dataspace.copernicus.eu |
| Sentinel-1 IW GRDH: 10 m pixel spacing; free, full and open; attribution wording | Verified. Say "10 m pixel spacing", not "10 m resolution" (the resolution is about 20 × 22 m) | sentiwiki.copernicus.eu; Sentinel Data Legal Notice |
| No commercial EO-specific robustness product | Search result, not proof: none found. Mindgard mentions satellite imagery among generic test datasets | mindgard.ai |
| Buyer list, pricing, roadmap years | Our own plan and hypotheses, not verified with any buyer | `FUTURE.md` |
