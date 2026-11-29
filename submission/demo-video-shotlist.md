# Demo video: shot list (60 to 90 seconds)

One continuous screen recording of the product site. No voice needed: the site's own headings carry the story. Target length 80 s.

The site: `cd web && npm run build && npm start -- -p 3111`, then http://localhost:3111. Pages: `/` (scroll story), `/dashboard`, `/report`, `/connect`.

## Before recording

- Chrome, window 1920×1080, zoom 100%, bookmarks bar and extensions hidden, full screen (Ctrl+Cmd+F).
- QuickTime → File → New Screen Recording (or Cmd+Shift+5), whole screen, no microphone.
- The landing page is driven by scroll. Scroll slowly and evenly with the trackpad, about 3 seconds per screen, and pause for 2 seconds on each heading. Do one dry run first.
- Park the pointer at the right edge while scrolling.
- "Contains modified Copernicus Sentinel data 2026" is already under every image on the site; keep it in frame.
- Do not narrate or caption anything as an attack. Nothing on the site is one: the test shown is heavier radar speckle, with no adversary.

## Shots

| # | Time | Page and what is on screen | Action | What it shows |
|---|---|---|---|---|
| 1 | 0:00–0:08 | `/` hero: globe with Sentinel-1 footprints, "Test your Earth-observation AI before an adversary does." | Hold 3 s, then start scrolling | Real Copernicus acquisition footprints |
| 2 | 0:08–0:16 | `/` "Models are frozen targets." Black Sea, the three areas listed | Keep scrolling; the camera descends to the Black Sea | Varna, Burgas, Bosphorus approaches; real scene dates |
| 3 | 0:16–0:24 | `/` "One radar image. 9 vessels." | Pause 2 s on the image with the boxes | The clean detection: 9 vessels, Bosphorus northern approaches, 6 Nov 2026 |
| 4 | 0:24–0:36 | `/` "Then the radar noise gets heavier. Nothing else." | Scroll slowly through the sweep; stop when the counter reads 9 → 4 and 56%; hold 3 s | **The key shot.** Speckle rises, boxes turn red, the count drops |
| 5 | 0:36–0:42 | `/` "Not every failure needs an adversary." | Pause 2 s | Gain offset 0%; another date listed as natural variation |
| 6 | 0:42–0:48 | `/` "Check the bytes before the model sees them." | Pause 2 s | The checksum defence: catalogue value and downloaded-file value with "match" (Varna product), then the altered copy that does not match |
| 7 | 0:48–0:52 | `/` "A grade for every test." | Pause, then click **Open the dashboard** (or the nav link) | Grade C for speckle |
| 8 | 0:52–1:06 | `/dashboard?run=ai2-vds-frcnn__bosphorus-002__speckle` (detector A, 55.6%, 5 of 9 vessels) | Drag the before/after divider across and back once. Point at "55.6%" and at the curve with the operating limit | Before and after on the real chip; vanish rate by strength |
| 9 | 1:06–1:14 | `/dashboard?run=ai2-rslearn-s1__bosphorus-002__speckle` (detector B, 0.0%, 0 of 9 vessels) | Open this address in a second tab beforehand and switch to it (Ctrl+Tab); hold 3 s; switch back | **Same image, same test, the other model holds** |
| 10 | 1:14–1:26 | `/report` | Scroll at a steady pace: headline → Grades → Headline evidence → Operating limits → Integrity defence → Framework mapping → Recommendations | The generated report |
| 11 | 1:26–1:30 | `/connect` "Bring the detector. Keep the weights if you prefer." | Hold 3 s | The next step for a customer. The page is a labelled mock-up; do not click through it as if it worked |

If you are short on time, cut shots 5, 6 and 11. Never cut 4, 8 and 9.

## Optional captions

The site already shows the text. If you add captions (iMovie titles or `ffmpeg drawtext`), use white text, lower left, at least 40 px at 1080p, and only these:

- Shot 4: "Heavier radar noise only. No attacker. Detector A loses 5 of 9 ships."
- Shot 9: "Same image, same test. Detector B loses none."
- Shot 10: "The report: where it breaks, the safe limit, how to harden it."

## Two files from one recording

1. **Full video** (60 to 90 s): upload it (unlisted YouTube or a shared drive link) and paste the link into Taikai.
2. **Deck clip** (at most 20 s, for slide 4): shots 8 and 9, the dashboard. Slide 1 of the deck already shows the vessels vanishing, so the clip should show the product, not repeat it. Save as `submission/deck/assets/demo.mp4`, H.264, 16:9:

   ```
   ffmpeg -ss 52 -t 20 -i full-demo.mov -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2" -an -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart submission/deck/assets/demo.mp4
   ```

   Then run `./submission/build_pptx.sh` to put it into the PPTX.

## Checked against the running site

The headings and numbers above were read from the site on port 3111 on 28 Nov 2026 (`node submission/tools/site-shots.mjs` saves screenshots of every page to `submission/build/site/`). Both dashboard addresses in shots 8 and 9 were opened and show the figures given. Not checked: how the scroll story feels when scrolled by hand.
