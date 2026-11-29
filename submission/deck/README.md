# SMP pitch deck

Ten animated slides, 16:9, for the 3-minute pitch. Plain HTML, CSS and JS; GSAP and the fonts are in `vendor/`, so it works offline.

## Open it

- Double-click `index.html` (uses `data.js`, a generated copy of `data.json`), or
- `npm run dev` in this folder, then open http://localhost:4173 (reads `data.json` directly).

Keys: `→` / `Space` next, `←` previous, `R` replay the slide, `F` full screen, `N` speaker notes, `T` timer, `1`–`9`, `0` jump to a slide. A click on the right three quarters of the window goes forward, on the left quarter back.

Each slide plays its animation once and holds on the final frame.

## Fill the placeholders

Everything that changes lives in **`data.json`**. A value that is still a placeholder is drawn with a dashed red outline, so it cannot be missed on screen.

1. **Results.** Generated, not typed:

   ```
   node submission/tools/fill-data.mjs
   ```

   | `data.json` field | Source in `artifacts/` |
   |---|---|
   | `provenance`, `headline_sentence` | `report/report.json` → `provenance`, `headline.sentence` |
   | `chip.a` (detector A) | the run in `report.headline.run_id`: `metrics.clean_count`, `metrics.vanished`; boxes from `detections_clean`, marked kept or lost with `detections_after` |
   | `chip.b` (detector B) | the other model's run of the same test on the same chip |
   | `chip.area`, `chip.date` | `scenes/<scene_id>/scene.json` → `aoi_label`, `acquired_at` |
   | `chip.image_clean`, `chip.image_after` | the headline run's `clean.webp` and `after.webp`, copied to `assets/chip-clean.webp`, `assets/chip-after.webp` |
   | `overall.a`, `overall.b` | sums of `metrics.clean_count`, `vanished`, `new_false` over every run of the headline test, per model; `overall.a.grade` from `report.scores` |
   | `sweep` | `sweep` of the two headline-chip runs; `safe_up_to` from `report.operating_limits` |
   | `other[]` | the same sums for the `gain` and `resolution` tests |
   | `counts` | `manifest.json` scenes, models, runs; distinct `chip_id`; distinct scene `aoi` |
   | `tests.*`, `card.*` | `run` when runs of that kind exist, otherwise `not run` (shown on slide 3 as "NOT RUN", never as a placeholder). `card.*` shows the grade from `report.scores` where the report gives one. Checksum from `defense/checksum.json` (`verified` true → VERIFIED, otherwise NOT VERIFIED) |
   | `test`, `full_access`, `sweep.a_full_access` | the headline test (for crafted noise: threat model, `eps_db`, stand-in model); the full-access sums per model and the full-access curve of detector A on the headline chip, drawn dashed on slide 7 |
   | `progress[]` | derived from the above; "Product site" is `done` when `web/src/app/dashboard/page.tsx` exists |

   The slide text and the speaker notes (in `index.html`) and `../pitch-script.md` quote some of these numbers in words (twenty-one, twelve, one, eighteen of fifty-five, thirty-three percent, a hundred and twelve; slide 7 says "B holds up to 2 dB"). If the numbers change, change the words too. Slides 1, 4 and 7 are written for a crafted-noise headline (the report's headline run); the script warns if the headline is natural stress instead.

2. **Team.** In `data.json` → `team`: change `name`, `role`, `line`. Put the photos at `assets/team/member-1.jpg`, `member-2.jpg`, `member-3.jpg` (portrait, about 4:5; they are shown in greyscale). Other file names work if you change `photo`.

3. **Demo clip.** Save it as `assets/demo.mp4` (H.264, 16:9, see `../demo-video-shotlist.md`). Only the first `demo.max_seconds` (20) play on slide 4. Without the file the slide shows a placeholder.

4. After any hand edit: `node submission/tools/sync-data.mjs` (refreshes `data.js` and lists what is still a placeholder).

## Rebuild the PPTX and PDFs

```
./submission/build_pptx.sh          # or: ./submission/build_pptx.sh --fill   to run fill-data first
```

It renders each slide frame by frame to `submission/build/slide-NN.mp4`, then writes `submission/SMP-pitch.pptx` (one auto-playing full-bleed video per slide; slide text and the spoken script in the notes), `submission/SMP-pitch-stills.pdf` and `submission/summary.pdf`. About 3 minutes.

## Change the look

Colours, fonts and base sizes are only in `tokens.css`; they follow the product site (`web/src/app/globals.css`). Slide text is in `index.html`; the motion of each slide is one function in `slides.js`.

## Files

| File | What |
|---|---|
| `index.html` | the ten slides and the speaker notes (`<aside class="notes">`) |
| `tokens.css` | design tokens |
| `deck.css` | layout |
| `slides.js` | one GSAP timeline per slide |
| `deck.js` | data binding, navigation, export hooks |
| `data.json` / `data.js` | results, team, demo (source / generated copy) |
| `assets/` | demo poster, team photos, demo clip, the real chip images for slide 1 |
| `vendor/` | GSAP 3.15 (GSAP standard no-charge licence); Archivo and JetBrains Mono (SIL OFL), the same files as the product site |
