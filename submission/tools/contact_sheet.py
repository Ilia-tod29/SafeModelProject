"""Contact sheets of captured stills, for a quick visual check. Usage: contact_sheet.py [suffix] (e.g. -mid)."""
import sys
from pathlib import Path
from PIL import Image

build = Path(__file__).resolve().parent.parent / "build"
suffix = sys.argv[1] if len(sys.argv) > 1 else ""
files = sorted(p for p in build.glob("slide-??%s.png" % suffix))
W, H, cols = 960, 540, 2
for n in range(0, len(files), 4):
    chunk = files[n:n + 4]
    sheet = Image.new("RGB", (W * cols, H * ((len(chunk) + 1) // 2)), "#333")
    for i, f in enumerate(chunk):
        sheet.paste(Image.open(f).convert("RGB").resize((W, H), Image.LANCZOS), ((i % cols) * W, (i // cols) * H))
    out = build / ("sheet%s-%d.png" % (suffix, n // 4 + 1))
    sheet.save(out)
    print(out)
