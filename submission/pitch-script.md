# SMP pitch script: 3 minutes + 2 minutes Q&A

About 540 spoken words. Each slide animates by itself for 6 to 10 seconds and then holds; start speaking as it starts.
Advice from the pitch training that this script follows: open with a hook, one idea per slide, do not switch slides too fast, speak slowly, keep the time.
Press `T` in the web deck for a timer, `N` for these notes on screen. The same text is in the speaker notes of `SMP-pitch.pptx`.

Every number below was read from `artifacts/` on 29 Nov 2026 (report, manifest and the 112 run files). If the pipeline is re-run, run `node submission/tools/fill-data.mjs` and update the numbers here from its output.

**The story in one line:** same image, two published models, noise of at most 2 dB crafted without access to either. One loses more than half of the ships, the other loses one. You cannot know which one you have without testing.

**What we do not claim:** the crafted noise is digital: it changes the product file, not the sea or the radar, and we do not show how an attacker would get the altered file into the chain. One method (momentum PGD), one stand-in model per target, 8 chips. Full access is reported only as the upper bound. The checksum was verified against the Copernicus catalogue for one product (Varna), not yet for the other five.

| # | Slide | Time | Cumulative |
|---|---|---|---|
| 1 | Why | 20 s | 0:20 |
| 2 | Problem | 16 s | 0:36 |
| 3 | Solution | 22 s | 0:58 |
| 4 | Prototype and result | 22 s | 1:20 |
| 5 | Customer value | 16 s | 1:36 |
| 6 | Challenge #1 and Copernicus | 22 s | 1:58 |
| 7 | What is new | 22 s | 2:20 |
| 8 | Business model and plan | 16 s | 2:36 |
| 9 | Progress this weekend | 12 s | 2:48 |
| 10 | Team | 12 s | 3:00 |

## Script

**1. Why (20 s).**
One radar image of the Black Sea from Sentinel-1, and two published AI models that find ships in it. Now we add noise of at most two decibels per pixel, computed on another public model, never on the one under test. To the eye nothing changes. Detector A loses twelve of its twenty-one ships. Detector B loses one.

**2. Problem (16 s).**
Europe is hardening its satellites, its links and its data. But more and more, the decision is made by an AI model reading the image, and nobody tests that model: not against ordinary variation, not against a deliberate adversary. Once deployed it is frozen: a fixed target.

**3. Solution (22 s).**
SMP is an assurance service. You give us the model; we test it before you depend on it. Built this weekend, on one scale: natural stress, like heavier speckle; crafted noise without access to the model; and full access as the upper bound. Out comes a report: where the model breaks, the limit within which it is safe, and how to harden it.

**4. Prototype and result (22 s).**
This is the prototype: real Sentinel-1 scenes of Varna, Burgas and the Bosphorus, two detectors published by the Allen Institute for AI. Across eight image chips, noise crafted on the other model cost detector A eighteen of fifty-five ships: thirty-three percent. Detector B lost one. With full access to the weights, both lose every ship. You cannot tell which one you have without testing.

**5. Customer value (16 s).**
Who buys this? First, companies that sell Earth-observation AI to defence and security. Then Frontex, EMSA and SatCen, ministries, insurers. They buy the report as evidence before deployment, and the re-test every time the model is retrained, because a new version can behave very differently.

**6. Challenge #1 and Copernicus (22 s).**
Challenge one asks us to strengthen the cyber-resilience of Copernicus services. The AI that reads the imagery is part of that service chain. We validate it using Copernicus itself: as test range, as raw material, as stress test, and as defence. The catalogue publishes a checksum for every product; our check flags a file that was changed. For the Varna product it matches the catalogue, and a copy with four changed bytes is rejected.

**7. What is new (22 s).**
What is new? Not pass or fail: an operating limit. As the crafted noise grows, detector A is safe only up to one decibel, then it falls away. B holds up to two. With full access, the dashed line, there is no safe limit at all. Natural speckle sits on the same scale. And ESA's SPACE-SHIELD matrix has no AI-specific techniques at all.

**8. Business model and plan (16 s).**
The business model: a paid assessment per model, then a re-test subscription, then an on-premise licence for customers who cannot share their models. Year one: a public benchmark, a wider attack sample and a first pilot. Then more test types, a defence layer, and continuous re-testing.

**9. Progress this weekend (12 s).**
On Friday this was an idea. Today: nine real scenes, two published detectors, a hundred and twelve test runs, natural and crafted, a generated report and a product site. The checksum matches the catalogue for the Varna product. All code was written this weekend, on open data and open models.

**10. Team (12 s).**
We are [name], technical lead; [name], business lead; and [name], Earth-observation lead. Two models, the same attack, two answers. Which one do you have? Test it. Thank you.

## Q&A: prepared answers

Keep each answer under 20 seconds. Do not repeat the pitch.

**Is this a real attack?**
It is the standard digital evasion attack in MITRE ATLAS terms: craft adversarial data on a public stand-in model, then evade the target. The noise is computed on the other published detector, never on the one under test, limited to 2 dB per pixel and rounded back to the product's integers, so it would survive delivery. Detector A lost 33% of its ships across eight chips, with no false ships added. We do not show how an attacker would get the altered file into the chain; that is the gap the checksum check closes.

**Is the adversarial threat real, or only academic?**
The scepticism is fair. Georgetown's CSET wrote in 2023 that these attacks "have mostly occurred in research settings". That is why we lead with the realistic level: no access to the target's weights, written back into the product format, and full access reported only as the upper bound. Even so, one of the two models lost a third of its ships; the other lost one of fifty-three.

**Why 57% on the first slide and 33% in the report?**
57% is the Bosphorus chip on the first slide: twelve of twenty-one ships. 33% is all eight chips: eighteen of fifty-five, the figure behind grade C. The report gives both.

**Would anyone see the noise?**
Not by eye: at most 2 dB per pixel, about 30 dB PSNR against the original. The site shows it only amplified, behind the "Difference" switch.

**How realistic is your speckle test?**
We multiply the image intensity by gamma-distributed noise equivalent to four looks, the standard statistical model of radar speckle, and write the result back as integers in the product format. The image looks grainier and the ships are still visible to the eye. Each point on the curve is the mean of five noise draws. It is a stress test, not a claim about a specific sea state.

**Is the sample big enough?**
It is small and the report says so: eight chips, 55 clean detections for one model and 53 for the other. It is enough to show that two published models behave differently under the same tests, not enough to rank them. Widening the sample is the first item of the public benchmark.

**Why did one model hold and the other not?**
We measure; we do not yet explain. The two models have different architectures and training, and both are published by the same institute. For a buyer the point is that the difference is invisible from the outside until someone runs the test.

**Does "detector B is robust" follow from this?**
No. On this sample it held under heavier speckle, a gain offset and coarser resolution, and lost only one of fifty-three ships to noise crafted on detector A. But at 3 to 4 dB the transfer starts to bite (25 to 36% lost), and with full access to its weights it lost every ship. Robust within limits, not robust.

**Did the checksum defence work?**
Yes, for the one product we checked. We downloaded the original archive of the Varna scene from Copernicus Data Space: its MD5 and BLAKE3 match the catalogue, and the chips we had read from a public mirror are pixel-identical to it. A copy with four changed bytes is rejected. The other five products we used are not yet checked, so we do not claim them.

**Sentinel-1 is 10 metres per pixel. Is that enough?**
For large vessels, yes: that is what these published detectors are built for. It is not enough for small objects. The 10 m pixel spacing is our open test range, not the limit of the method: for a defence customer the final tests run on their own imagery, on their premises.

**Is this dual use? Does it fall under export control?**
We treat it as dual use from day one. The prototype uses only open data and openly published models, on copies of images, never against an operational system. We publish robustness scores and hardening advice, not the perturbed files: they stay on our machine. For the product we plan customer vetting and access control, and legal advice on export control before the first commercial contract.

**Why would a customer hand over their model?**
Many will not, and should not. So there are three ways in: upload, a blind test through the customer's API, and an on-premise version that runs without internet. The "connect your model" screen on the site is a labelled mock-up of that step.

**Who else does this?**
General AI red-teaming vendors cover generic image models. We found no commercial product dedicated to Earth-observation or radar models. The domain layer is what we build: the product format, the catalogue, the natural variation of radar imagery, and the frameworks a space customer reports against.

**Why is Copernicus essential and not just convenient?**
It is a free, global, repeating test range, so every test is reproducible by the customer. It is the raw material these models were built for. Its revisit gives the same place on another date. And its catalogue gives a checksum for every product.

**What does it cost?**
A paid assessment per model, then a re-test subscription, then an on-premise licence. Prices are hypotheses to test in the first pilot; they are in our business case and labelled as such.

**What is real and what is mocked?**
All 112 runs are real: real Sentinel-1 pixels, real published weights, results marked with provenance "real", including the 32 crafted-noise runs. Mocked and labelled: the "connect your model" screen and the automatic re-test. Not tested: poisoning, backdoors, physical patterns and model extraction. Checksum against the catalogue: verified for one of the six products used (Varna).

**Why now?**
The EU Space Act, proposed in June 2025 with cybersecurity requirements for space operators, is still in the legislative procedure. ESA's public SPACE-SHIELD matrix lists no AI-specific techniques. And ESA's Phi-lab names robustness against adversarial perturbations among its goals.
