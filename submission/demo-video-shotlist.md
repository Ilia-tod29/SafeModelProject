# Demo video: shot list (60 to 90 seconds)

One continuous screen recording of the product site, no voice needed: the captions carry it. Target length 75 s.

## Before recording

- Results frozen, site running on the real `artifacts/` (no "simulated" badge visible anywhere; if one shows, that part is mock: do not present it as real).
- Browser: Chrome, window 1920×1080, zoom 100%, bookmarks bar and extensions hidden, full screen (Ctrl+Cmd+F).
- Recorder: QuickTime, File → New Screen Recording (or Cmd+Shift+5), whole screen, no microphone, 30 fps or more.
- Do one dry run for the scroll speed. Move the pointer slowly and park it away from the text.
- Every frame that shows imagery must show "Contains modified Copernicus Sentinel data 2026".

## Shots

| # | Time | Screen | Action | Caption on screen |
|---|---|---|---|---|
| 1 | 0:00–0:12 | Landing page, 3D globe with Sentinel-1 swaths | Let it rest 2 s, then scroll slowly: the camera descends from orbit to the Black Sea scene | Free Copernicus radar imagery. An AI model reads it. |
| 2 | 0:12–0:26 | Landing, the scene with detected vessels | Keep scrolling: the noise is applied and vessels vanish. Stop when the counter stops; hold 2 s | Same image to the eye. The detector loses [N] of [N] vessels. |
| 3 | 0:26–0:44 | Dashboard, the headline run (realistic level) | Open the run; drag the before/after slider once across and back; point at the vanish rate and the noise strength | Realistic level: no access to the model. Noise survives the product format. |
| 4 | 0:44–0:52 | Dashboard, test list | Click the full-access run, then a stress run (speckle or another date), 3 s each | Full access is the upper bound. Speckle and another date are the natural tests. |
| 5 | 0:52–1:06 | Report page | Scroll from the headline through the scores and operating limits to the MITRE ATLAS mapping; stop on the recommendations | The report: where it breaks, safe limits, how to harden it. |
| 6 | 1:06–1:16 | Checksum defence | Show the product verified against the catalogue (match), then the tampered copy (mismatch) | Defence: the product is checked against the Copernicus catalogue. Tampering is caught. |
| 7 | 1:16–1:20 | Landing hero or logo | Hold still | SMP. Test your model before an adversary does. |

If the realistic test did not reduce detections, change the captions of shots 2 and 3 to say so ("At the realistic level the detector held. With full access: [N]%.") and show the full-access run in shot 2.

## Captions

Add them after recording (iMovie titles, or `ffmpeg` with `drawtext`): white text, lower left, at least 40 px at 1080p, on a dark band, each on screen for the whole shot. If the site already shows this text next to the visuals, extra captions are not needed.

## Two files from one recording

1. **Full video** (60 to 90 s): upload it (unlisted YouTube or a shared drive link) and paste the link into Taikai.
2. **Deck clip** (at most 20 s, for slide 4): shots 2 and 3 only. Save as `submission/deck/assets/demo.mp4`, H.264, 16:9:

   ```
   ffmpeg -ss 12 -t 20 -i full-demo.mov -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2" -an -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart submission/deck/assets/demo.mp4
   ```

   Then run `./submission/build_pptx.sh` to put it into the PPTX.
