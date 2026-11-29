# Demo video: shot list (60 to 90 seconds)

One continuous screen recording of the product site. No voice needed: the site's own headings carry the story. Target length 80 s.

The site: `cd web && npm run build && npm start -- -p 3111`, then http://localhost:3111. Pages: `/` (scroll story), `/dashboard`, `/report`, `/connect`.

## Before recording

- Chrome, window 1920×1080, zoom 100%, bookmarks bar and extensions hidden, full screen (Ctrl+Cmd+F).
- QuickTime → File → New Screen Recording (or Cmd+Shift+5), whole screen, no microphone.
- The landing page is driven by scroll. Scroll slowly and evenly with the trackpad, about 3 seconds per screen, and pause for 2 seconds on each heading. Do one dry run first.
- Park the pointer at the right edge while scrolling.
- "Contains modified Copernicus Sentinel data 2026" is already under every image on the site; keep it in frame.
- Call the crafted noise what the site calls it: noise crafted on a stand-in model, at most 2 dB per pixel, on a copy of the image. Do not caption it as an attack on a real system: nothing here touches one.

## Shots

| # | Time | Page and what is on screen | Action | What it shows |
|---|---|---|---|---|
| 1 | 0:00–0:08 | `/` hero: globe with Sentinel-1 footprints, "Test your Earth-observation AI before an adversary does." | Hold 3 s, then start scrolling | Real Copernicus acquisition footprints |
| 2 | 0:08–0:16 | `/` "Models are frozen targets." Black Sea, the three areas listed | Keep scrolling; the camera descends to the Black Sea | Varna, Burgas, Bosphorus approaches; real scene dates |
| 3 | 0:16–0:24 | `/` "One radar image. 21 vessels." | Pause 2 s on the image with the boxes | The clean detection: 21 vessels, Bosphorus northern approaches, 6 Nov 2026 |
| 4 | 0:24–0:36 | `/` "Then every pixel shifts by 2 dB at most." | Scroll slowly through the sweep; stop when the counter reads 21 → 9 and 57%; hold 3 s | **The key shot.** Noise crafted on the other public model, boxes turn red, the count drops |
| 5 | 0:36–0:42 | `/` "Which change breaks it?" | Pause 2 s | Gain offset 10%, coarser resolution 5%, crafted noise with full access 100% |
| 6 | 0:42–0:48 | `/` "Check the bytes before the model sees them." | Pause 2 s | The checksum defence: catalogue value and downloaded-file value with "match" (Varna product), then the altered copy that does not match |
| 7 | 0:48–0:52 | `/` "A grade for every test." | Pause, then click **Dashboard** in the top navigation | Grades E (full access), C (no access), C (speckle), A (checksum) |
| 8 | 0:52–1:06 | `/dashboard?run=ai2-vds-frcnn__bosphorus-001__transfer-pgd` (detector A, 57.1%, 12 of 21 vessels) | Drag the before/after divider across and back once. Turn on **Difference** for 2 s. Point at "57.1%" and at the curve with the operating limit (1 dB) | Before and after on the real chip; the crafted noise, amplified; vanish rate by strength |
| 9 | 1:06–1:14 | `/dashboard?run=ai2-rslearn-s1__bosphorus-001__transfer-pgd` (detector B, 5.3%, 1 of 19 vessels) | Open this address in a second tab beforehand and switch to it (Ctrl+Tab); hold 3 s; switch back | **Same chip, same kind of noise, the other model holds** |
| 10 | 1:14–1:26 | `/report` | Scroll at a steady pace: headline → Grades → Headline evidence → Operating limits → Integrity defence → Framework mapping → Recommendations | The generated report |
| 11 | 1:26–1:30 | `/connect` "Bring the detector. Keep the weights if you prefer." | Hold 3 s | The next step for a customer. The page is a labelled mock-up; do not click through it as if it worked |

If you are short on time, cut shots 5, 6 and 11. Never cut 4, 8 and 9.

## Optional captions

The site already shows the text. If you add captions (iMovie titles or `ffmpeg drawtext`), use white text, lower left, at least 40 px at 1080p, and only these:

- Shot 4: "Noise crafted on another public model, at most 2 dB. Detector A loses 12 of 21 ships."
- Shot 9: "Same chip, same kind of noise. Detector B loses 1 of 19."
- Shot 10: "The report: where it breaks, the safe limit, how to harden it."

## Two files from one recording

1. **Full video** (60 to 90 s): upload it (unlisted YouTube or a shared drive link) and paste the link into Taikai.
2. **Deck clip** (at most 20 s, for slide 4): shots 8 and 9, the dashboard. Slide 1 of the deck already shows the vessels vanishing, so the clip should show the product, not repeat it. Save as `submission/deck/assets/demo.mp4`, H.264, 16:9:

   ```
   ffmpeg -ss 52 -t 20 -i full-demo.mov -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2" -an -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart submission/deck/assets/demo.mp4
   ```

   Then run `./submission/build_pptx.sh` to put it into the PPTX.

## Checked against the running site

The headings and numbers above were read from the site code and data on 29 Nov 2026 (`node submission/tools/site-shots.mjs` saves screenshots of every page to `submission/build/site/`). An automated draft of the same route is `node submission/tools/record-demo.mjs <base url>`, which records the landing page, both dashboard addresses of shots 8 and 9, and the report. Not checked: how the scroll story feels when scrolled by hand.
