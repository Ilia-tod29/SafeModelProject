"""Builds SMP-pitch.pptx (one full-bleed, auto-playing video per slide, slide text + script in the notes)
and SMP-pitch-stills.pdf (final frame of every slide) from submission/build/ (written by capture.mjs).

    conda run -n smp python submission/tools/build_pptx.py
"""
import copy
import json
import sys
from pathlib import Path

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Emu

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
OUT_PPTX = ROOT / "SMP-pitch.pptx"
OUT_PDF = ROOT / "SMP-pitch-stills.pdf"

P = "http://schemas.openxmlformats.org/presentationml/2006/main"

# "Start: Automatically" for a media shape, exactly as PowerPoint writes it: a main-sequence effect
# (After Previous, delay 0) that calls playFrom(0) on the shape, plus the media node itself.
TIMING = """<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>
<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>
<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
<p:par><p:cTn id="5" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="afterEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="6" dur="{DUR}" fill="hold"/><p:tgtEl><p:spTgt spid="{SPID}"/></p:tgtEl></p:cBhvr></p:cmd>
</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>
</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>
<p:video><p:cMediaNode vol="80000"><p:cTn id="7" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{SPID}"/></p:tgtEl></p:cMediaNode></p:video>
</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>"""


def main() -> int:
    meta_path = BUILD / "slides.json"
    if not meta_path.exists():
        print("Run tools/capture.mjs first (no build/slides.json).", file=sys.stderr)
        return 1
    meta = json.loads(meta_path.read_text())
    if meta.get("stills_only"):
        print("build/ holds stills only; run capture.mjs without --stills.", file=sys.stderr)
        return 1

    prs = Presentation()
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)  # 16:9
    blank = prs.slide_layouts[6]
    stills = []

    for i, s in enumerate(meta["slides"], 1):
        video, still = BUILD / s["video"], BUILD / s["still"]
        poster = BUILD / (still.stem + ".jpg")
        img = Image.open(still).convert("RGB")
        img.save(poster, quality=90)  # final frame: if the video does not start, the slide still reads
        stills.append(img)

        slide = prs.slides.add_slide(blank)
        bg = slide.background.fill
        bg.solid()
        bg.fore_color.rgb = RGBColor(0x06, 0x08, 0x0B)
        pic = slide.shapes.add_movie(str(video), 0, 0, prs.slide_width, prs.slide_height,
                                     poster_frame_image=str(poster), mime_type="video/mp4")
        pic.name = "SMP slide %02d video" % i

        sld = slide._element
        for old in sld.findall("{%s}timing" % P):
            sld.remove(old)
        dur_ms = int(round((s["duration"] + meta.get("hold", 0)) * 1000))
        timing = etree.fromstring(TIMING.format(P=P, DUR=dur_ms, SPID=pic.shape_id))
        ext = sld.find("{%s}extLst" % P)  # schema order: ... transition, timing, extLst
        (ext.addprevious if ext is not None else sld.append)(timing)

        notes = slide.notes_slide.notes_text_frame
        notes.text = "%02d %s\n\nSAY:\n%s\n\nON SLIDE:\n%s" % (i, s["title"], s["notes"], s["text"])

    prs.core_properties.title = "SMP (SafeModelProject) pitch"
    prs.core_properties.subject = "12th CASSINI Hackathon, challenge #1"
    prs.core_properties.comments = "Contains modified Copernicus Sentinel data 2026"
    prs.save(OUT_PPTX)
    stills[0].save(OUT_PDF, save_all=True, append_images=stills[1:], resolution=160)

    prov = meta.get("data_provenance")
    print("%s  %.1f MB, %d slides" % (OUT_PPTX.name, OUT_PPTX.stat().st_size / 1e6, len(stills)))
    print("%s  %.1f MB" % (OUT_PDF.name, OUT_PDF.stat().st_size / 1e6))
    if prov != "real":
        print("NOTE: deck data provenance is '%s', not 'real'. This build is not for submission." % prov)
    return 0


if __name__ == "__main__":
    sys.exit(main())
