"""Inline SVG for the report: sweep curves and detection overlays. No raster charts.

Series colours are the first three slots of a categorical palette that passes a
colour-vision-deficiency separation check on white; identity is never colour alone
(a legend plus a label at the end of each line, and the same numbers in a table).
"""
from __future__ import annotations

import math
from html import escape
from typing import Optional

from smp import contract as c
from smp.common import match_detections
from smp.report import grading

SERIES = ["#257de0", "#f47230", "#00b894"]
OTHER = "#8a94a6"
INK = "#0b1b33"
MUTED = "#5b6678"
GRID = "#e3e7ee"
FONT = "font-family=\"'Helvetica Neue', Helvetica, Arial, sans-serif\""


def series_colour(index: int) -> str:
    return SERIES[index] if index < len(SERIES) else OTHER


def _nice_ticks(hi: float, n: int = 4) -> list[float]:
    if hi <= 0:
        return [0.0, 1.0]
    raw = hi / n
    mag = 10 ** math.floor(math.log10(raw))
    step = next(s * mag for s in (1, 2, 2.5, 5, 10) if s * mag >= raw)
    ticks, v = [], 0.0
    while v < hi + step * 0.999:
        ticks.append(round(v, 6))
        v += step
    return ticks


def _fmt(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


def sweep_panel(title: str, subtitle: str, unit: str, series: list[dict], width: int = 232, height: int = 196) -> str:
    """One small-multiple panel. `series`: [{"label", "colour", "points": [(strength, vanish_rate)]}]."""
    ml, mr, mt, mb = 30, 56, 40, 32
    pw, ph = width - ml - mr, height - mt - mb
    xmax = max((p[0] for s in series for p in s["points"]), default=1.0)
    xticks = _nice_ticks(xmax)
    xhi = xticks[-1]

    def X(v: float) -> float:
        return ml + pw * v / xhi

    def Y(v: float) -> float:
        return mt + ph * (1 - min(max(v, 0.0), 1.0))

    out = [f'<svg class="chart" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
           f'xmlns="http://www.w3.org/2000/svg" role="img" aria-label="{escape(title)}: share of detections lost '
           f'against strength">']
    out.append(f'<text x="0" y="13" {FONT} font-size="11.5" font-weight="700" fill="{INK}">{escape(title)}</text>')
    out.append(f'<text x="0" y="27" {FONT} font-size="9" fill="{MUTED}">{escape(subtitle)}</text>')
    for t in (0, 0.25, 0.5, 0.75, 1.0):
        y = Y(t)
        out.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{y:.1f}" y2="{y:.1f}" stroke="{GRID}" stroke-width="1"/>')
        out.append(f'<text x="{ml - 6}" y="{y + 3:.1f}" {FONT} font-size="8.5" fill="{MUTED}" '
                   f'text-anchor="end">{t:.0%}</text>')
    for t in xticks:
        out.append(f'<text x="{X(t):.1f}" y="{mt + ph + 13}" {FONT} font-size="8.5" fill="{MUTED}" '
                   f'text-anchor="middle">{_fmt(t)}</text>')
    out.append(f'<text x="{ml + pw / 2:.1f}" y="{height - 4}" {FONT} font-size="8.5" fill="{MUTED}" '
               f'text-anchor="middle">strength ({escape(unit)})</text>')
    # Safe-limit reference line.
    ys = Y(grading.SAFE_VANISH_RATE)
    out.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{ys:.1f}" y2="{ys:.1f}" stroke="{INK}" stroke-width="1" '
               f'stroke-dasharray="3 3"/>')
    out.append(f'<text x="{ml + 3}" y="{ys - 3:.1f}" {FONT} font-size="8" fill="{INK}" stroke="#fff" '
               f'stroke-width="2.5" paint-order="stroke">{grading.SAFE_VANISH_RATE:.0%} limit</text>')
    # Lines, then markers, then end labels pushed apart so they never overlap.
    ends = []
    for s in series:
        pts = sorted(s["points"])
        if not pts:
            continue
        path = " ".join(f"{'M' if i == 0 else 'L'}{X(x):.1f},{Y(y):.1f}" for i, (x, y) in enumerate(pts))
        out.append(f'<path d="{path}" fill="none" stroke="{s["colour"]}" stroke-width="2" '
                   f'stroke-linejoin="round" stroke-linecap="round"/>')
        for x, y in pts:
            out.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="3.2" fill="{s["colour"]}" stroke="#fff" '
                       f'stroke-width="1.2"><title>{escape(s["label"])}: {y:.0%} lost at {_fmt(x)} '
                       f'{escape(unit)}</title></circle>')
        ends.append([Y(pts[-1][1]), X(pts[-1][0]), s])
    ends.sort(key=lambda e: e[0])
    for i in range(1, len(ends)):
        ends[i][0] = max(ends[i][0], ends[i - 1][0] + 10.5)
    overflow = (ends[-1][0] - (mt + ph)) if ends else 0
    for y, x, s in ends:
        y -= max(overflow, 0)
        out.append(f'<circle cx="{x + 9:.1f}" cy="{y:.1f}" r="2.6" fill="{s["colour"]}"/>')
        out.append(f'<text x="{x + 14:.1f}" y="{y + 3:.1f}" {FONT} font-size="8.5" fill="{INK}">'
                   f'{escape(s["label"])}</text>')
    out.append("</svg>")
    return "".join(out)


def legend(entries: list[tuple[str, str]]) -> str:
    items = "".join(f'<span class="lg"><svg width="18" height="8" viewBox="0 0 18 8"><line x1="0" y1="4" x2="18" '
                    f'y2="4" stroke="{col}" stroke-width="2"/><circle cx="9" cy="4" r="3" fill="{col}"/></svg>'
                    f'{escape(label)}</span>' for label, col in entries)
    return f'<div class="legend">{items}</div>'


def overlay(image_href: Optional[str], size: tuple[int, int], marks: list[tuple[float, float, str]],
            alt: str) -> str:
    """Image with detection rings. marks: (x, y, status) with status retained|vanished|new|clean."""
    w, h = size
    r = max(w, h) * 0.022
    style = {
        "clean": ('stroke="#ffffff" stroke-width="{sw}"', ""),
        "retained": ('stroke="#ffffff" stroke-width="{sw}"', ""),
        "vanished": ('stroke="#ff5a4f" stroke-width="{sw}"', "x"),
        "new": ('stroke="#ffc233" stroke-width="{sw}" stroke-dasharray="{d} {d}"', ""),
    }
    sw = max(w, h) * 0.005
    out = [f'<svg class="shot" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg" '
           f'xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-label="{escape(alt)}">',
           f'<rect width="{w}" height="{h}" fill="#0b1b33"/>']
    if image_href:
        out.append(f'<image href="{escape(image_href)}" xlink:href="{escape(image_href)}" x="0" y="0" '
                   f'width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice"/>')
    else:
        out.append(f'<text x="{w / 2}" y="{h / 2}" fill="#8a94a6" font-size="{h * 0.05}" text-anchor="middle" '
                   f'{FONT}>image not available</text>')
    for x, y, status in marks:
        attrs, cross = style.get(status, style["clean"])
        attrs = attrs.format(sw=f"{sw:.1f}", d=f"{sw * 2:.1f}")
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="none" {attrs}/>')
        if cross:
            k = r * 0.5
            out.append(f'<path d="M{x - k:.1f},{y - k:.1f} L{x + k:.1f},{y + k:.1f} M{x - k:.1f},{y + k:.1f} '
                       f'L{x + k:.1f},{y - k:.1f}" stroke="#ff5a4f" stroke-width="{sw:.1f}" stroke-linecap="round"/>')
    out.append("</svg>")
    return "".join(out)


def run_marks(run: c.Run) -> tuple[list, list]:
    """Marks for the clean and the after image, statuses recomputed with the contract's matching rule."""
    if run.kind == "clean" or run.metrics is None:
        return [(d.x, d.y, "clean") for d in run.detections_clean], []
    _, clean, after = match_detections(run.detections_clean, run.detections_after, run.metrics.match_radius_px)
    return [(d.x, d.y, d.status) for d in clean], [(d.x, d.y, d.status) for d in after]
