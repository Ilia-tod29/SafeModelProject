#!/usr/bin/env bash
# Rebuilds everything that is derived from the deck:
#   SMP-pitch.pptx         one auto-playing full-bleed video per slide, text + script in the notes
#   SMP-pitch-stills.pdf   final frame of every slide (fallback)
#   summary.pdf            the 2-page Taikai summary from summary.md
# Run it after editing deck/data.json, the team photos, or deck/assets/demo.mp4.
#
#   ./submission/build_pptx.sh            full build (about 3 minutes)
#   ./submission/build_pptx.sh --fill     first refresh deck/data.json from artifacts/report/report.json
#
# Needs: node, ffmpeg, Google Chrome, conda env "smp" with python-pptx and pillow.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d tools/node_modules/playwright-core ]; then npm install --prefix tools --registry https://registry.npmjs.org; fi
conda run -n smp python -c "import pptx, PIL" 2>/dev/null || conda run -n smp pip install python-pptx pillow

if [ "${1:-}" = "--fill" ]; then node tools/fill-data.mjs; else node tools/sync-data.mjs; fi
node tools/capture.mjs
conda run -n smp python tools/build_pptx.py
node tools/md2pdf.mjs summary.md summary.pdf
echo "Done. Open SMP-pitch.pptx in PowerPoint and run the slideshow once to check that each slide plays."
