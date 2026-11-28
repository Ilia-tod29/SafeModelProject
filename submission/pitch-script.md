# SMP pitch script: 3 minutes + 2 minutes Q&A

About 410 spoken words. Each slide animates by itself for 6 to 9 seconds and then holds; start speaking as it starts.
Advice from the pitch training that this script follows: open with a hook, one idea per slide, do not switch slides too fast, speak slowly, keep the time.
Press `T` in the web deck for a timer, `N` for these notes on screen. The same text is in the speaker notes of `SMP-pitch.pptx`.

Text in [brackets] depends on the overnight results or on the team. Fill it before rehearsing.

| # | Slide | Time | Cumulative |
|---|---|---|---|
| 1 | Why | 18 s | 0:18 |
| 2 | Problem | 18 s | 0:36 |
| 3 | Solution | 22 s | 0:58 |
| 4 | Prototype | 22 s | 1:20 |
| 5 | Customer value | 16 s | 1:36 |
| 6 | Challenge #1 and Copernicus | 22 s | 1:58 |
| 7 | What is new | 20 s | 2:18 |
| 8 | Business model and plan | 18 s | 2:36 |
| 9 | Progress this weekend | 12 s | 2:48 |
| 10 | Team | 12 s | 3:00 |

## Script

**1. Why (18 s).**
This is a radar image of the Black Sea, from Sentinel-1. An AI model finds the ships in it. Now we add noise that no analyst would notice. The image looks the same, and the AI stops seeing ships.

**2. Problem (18 s).**
Europe is hardening its satellites, its links and its data. But more and more, the decision is made by an AI model reading the image, and nobody tests that model against a deliberate adversary. Once deployed it is frozen: a fixed target that can be probed again and again.

**3. Solution (22 s).**
SMP is an assurance service. You give us the model; we test it before an adversary does. Crafted noise with full access, as an upper bound. Crafted noise with no access: the realistic level. Natural stress: radar speckle, another date. Out comes a report: where the model breaks and how to harden it, mapped to MITRE ATLAS.

**4. Prototype (22 s).**
This is the prototype, running on real Sentinel-1 scenes of Varna, Burgas and the Bosphorus approaches, against a published third-party detector from the Allen Institute for AI. [Headline sentence from the slide, for example: "With no access to the weights, noise of N dB removed N% of detected vessels." If the model held at the realistic level, say exactly that: "At the realistic level the detector held; with full access, N% of vessels vanish. Both are in the report."]

**5. Customer value (16 s).**
Who buys this? First, companies that sell Earth-observation AI to defence and security. Then Frontex, EMSA and SatCen, ministries, insurers. They buy the report as evidence before deployment, and the re-test every time the model is retrained.

**6. Challenge #1 and Copernicus (22 s).**
Challenge one asks us to strengthen the cyber-resilience of Copernicus services. The AI that reads the imagery is part of that service chain. We validate it using Copernicus itself: as test range, as raw material, as stress test, and as defence. Every product is checked against the catalogue checksum, so a tampered file is caught before the model sees it.

**7. What is new (20 s).**
What is new? Sceptics rightly say that lab attacks are unrealistic. So our headline is not a lab attack. The noise is crafted on a different model, never seeing the target, and it must survive being written back into the product format. And if the model holds, the report says so.

**8. Business model and plan (18 s).**
The business model: a paid assessment per model, then a re-test subscription, then an on-premise licence for customers who cannot share their models. Year one: a public benchmark and a first pilot. Then more test types, a defence layer, and continuous re-testing.

**9. Progress this weekend (12 s).**
On Friday this was an idea. Today it is a working product: [N] scenes, [N] models, [N] tests, a generated report and a product site. All code was written this weekend, on open data and open models.

**10. Team (12 s).**
We are [name], technical lead; [name], business lead; and [name], Earth-observation lead. [We will take this forward: the benchmark first, then a pilot.] SMP: test your model before an adversary does. Thank you.

## Q&A: prepared answers

Keep each answer under 20 seconds. Do not repeat the pitch.

**Is this threat real, or only academic?**
The scepticism is fair. Georgetown's CSET wrote in 2023 that these attacks "have mostly occurred in research settings" and that research focused on adversarial examples "may not represent plausible real-world attack scenarios". That is why our headline number is not the lab one. We craft the noise on a different model, without the target's weights, and write it back as integers in the product format before the target sees it. The full-access result is reported only as an upper bound. And the natural stress tests need no adversary at all: speckle and another date are things that happen every day.

**How would an adversary get the noise into the image?**
We do not claim an attacker can change what the satellite sees. The exposure is in the ground segment and the supply chain: a product modified in transit, in a mirror, in a customer's own storage or pipeline. That is the case the checksum against the Copernicus catalogue closes, and it is why the defence is part of the same report.

**Sentinel-1 is 10 metres per pixel. Is that enough?**
For large vessels, yes: that is what the published detectors we tested are built for. It is not enough for small objects, and we say so. The 10 m pixel spacing is our open test range, not the limit of the method: for a defence customer the final tests run on their own imagery, on their premises.

**Is this dual use? Does it fall under export control?**
We treat it as dual use from day one. The prototype uses only open data and openly published models, and the results are on copies of images, not on any operational system. We publish robustness scores and hardening advice, not ready-to-use perturbations. For the product we plan customer vetting and access control, and we will take legal advice on export control before the first commercial contract. That question is open, and it is listed as open in our plan.

**Why would a customer hand over their model?**
Many will not, and should not. So the plan has three ways in: upload, a blind test through the customer's API, and an on-premise version that runs without internet at the customer's site. The first pilot is planned as on-premise.

**Who else does this?**
General AI red-teaming vendors exist and cover generic image models. We found no commercial product dedicated to Earth-observation or radar models. On the open side, the Adversarial Robustness Toolbox is a library, not an assessment: it does not know the product format, the catalogue, the natural variation of radar imagery, or the frameworks a space customer reports against. That domain layer is what we build.

**Why is Copernicus essential and not just convenient?**
Four reasons. It is a free, global, repeating test range, so every test is reproducible by the customer. It is the raw material the tested models were trained for. Its revisit gives us natural stress tests: the same place on another date. And its catalogue gives the defence: a checksum for every product to compare against.

**What is the business model? What does it cost?**
A paid assessment per model, then a re-test subscription for every retrain, then an on-premise licence. Prices are hypotheses we want to test in the first pilot, not facts; they are in our business case and labelled as such.

**What did you build this weekend, and what is mocked?**
The data pipeline, the model adapters, the tests, the checksum defence, the report generator and the site were written this weekend. [State what is real according to the final report.] The "connect your model" screen and the automatic re-test are mock-ups and are labelled as such. Every result file carries a provenance field, and the site shows a "simulated" badge for anything that is not a real run.

**Why now?**
Three things. The EU Space Act, proposed in June 2025 with cybersecurity requirements for space operators, is still in the legislative procedure, so the requirements are being shaped now. ESA's public SPACE-SHIELD matrix lists no AI-specific techniques today. And ESA's Phi-lab names robustness against adversarial perturbations among its own goals.

**What if the model you tested turns out to be robust?**
Then the report says so, and that is a result a customer pays for too. An assurance service that only ever reports failure is not credible.
