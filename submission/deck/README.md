# SMP pitch deck

Ten animated slides, 16:9, for the 3-minute pitch. Plain HTML, CSS and JS; GSAP and the fonts are in `vendor/`, so it works offline.

## Open it

- Double-click `index.html` (uses `data.js`, a generated copy of `data.json`), or
- `npm run dev` in this folder, then open http://localhost:4173 (reads `data.json` directly).

Keys: `→` / `Space` next, `←` previous, `R` replay the slide, `F` full screen, `N` speaker notes, `T` timer, `1`–`9`, `0` jump to a slide. A click on the right three quarters of the window goes forward, on the left quarter back.

Each slide plays its animation once and holds on the final frame.

## Fill the placeholders

Everything that changes lives in **`data.json`**. A value that is still `TBD` is drawn with a dashed amber outline, so it cannot be missed on screen.

1. **Results.** After the pipeline has written `artifacts/report/report.json`:

   ```
   node submission/tools/fill-data.mjs
   ```

   | `data.json` field | Source |
   |---|---|
   | `provenance` | `report.json` → `provenance`. If it is `mock`, the deck shows a "SIMULATED DATA" badge |
   | `headline_sentence` | `report.json` → `headline.sentence` |
   | `realistic.*` | the run in `headline.run_id` if its `threat_model` is `transfer`, otherwise the first run of `scores[test=transfer].run_ids`; from its `run.json`: `metrics.vanish_rate` × 100 (rounded), `metrics.clean_count`, `metrics.vanished`, `metrics.linf_db` |
   | `full_access.vanish_rate_pct` | the `white_box` run on the same chip (from `scores[test=white_box].run_ids`), `metrics.vanish_rate` × 100 |
   | `counts.scenes` | `manifest.json` → `scenes` (count) |
   | `counts.models` | distinct `model_id` and `surrogate_model_id` over all runs in `manifest.json` |
   | `counts.tests` | runs in `manifest.json` whose `kind` is not `clean` |
   | `grades.*` | `report.json` → `scores[].grade` by `test` |
   | `hook.image`, `hook.detections` | `runs/<realistic run>/clean.webp` copied to `assets/hook.webp`; boxes from `detections_clean`, marked vanished or retained using `detections_after` |
   | `progress[].status` | inferred: `done` when the matching runs exist and provenance is real. **Set "Product site" by hand** (`done`, `mock`, or `cut` to drop the line) |

   The script warns if the percentage in the headline sentence differs from the realistic run's vanish rate, and if the realistic run was not written back to the product format. Read its output.

2. **Team.** In `data.json` → `team`: change `name`, `role`, `line`. Put the photos at `assets/team/member-1.jpg`, `member-2.jpg`, `member-3.jpg` (portrait, about 4:5; they are shown in greyscale). Other file names work if you change `photo`.

3. **Demo clip.** Save it as `assets/demo.mp4` (H.264, 16:9, see `../demo-video-shotlist.md`). Only the first `demo.max_seconds` (20) play on slide 4. Without the file the slide shows a placeholder.

4. After any hand edit: `node submission/tools/sync-data.mjs` (refreshes `data.js` and lists what is still a placeholder).

## Rebuild the PPTX and PDFs

```
./submission/build_pptx.sh          # or: ./submission/build_pptx.sh --fill   to run fill-data first
```

It renders each slide frame by frame to `submission/build/slide-NN.mp4`, then writes `submission/SMP-pitch.pptx` (one auto-playing full-bleed video per slide; slide text and the spoken script in the notes), `submission/SMP-pitch-stills.pdf` and `submission/summary.pdf`. About 3 minutes.

## Change the look

Colours, fonts and base sizes are only in `tokens.css`. Slide text is in `index.html`; the motion of each slide is one function in `slides.js`.

## Files

| File | What |
|---|---|
| `index.html` | the ten slides and the speaker notes (`<aside class="notes">`) |
| `tokens.css` | design tokens |
| `deck.css` | layout |
| `slides.js` | one GSAP timeline per slide |
| `deck.js` | data binding, navigation, export hooks |
| `data.json` / `data.js` | results, team, demo (source / generated copy) |
| `assets/` | demo poster, team photos, demo clip, opening image |
| `vendor/` | GSAP 3.15 (GSAP standard no-charge licence), IBM Plex fonts (SIL OFL) |
