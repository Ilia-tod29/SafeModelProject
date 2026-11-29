"""HTML rendering: turns the build context into a view model and fills the template."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup

from smp import contract as c
from smp.report import atlas, charts, frameworks, grading
from smp.report.build import (AUDIENCES, DISPLAY_ORDER, TEST_LABELS, TEST_ROLES, Report, classify, fmt_num, pct,
                               sweep_unit)

HERE = Path(__file__).parent
STATUS = {"A": "good", "B": "good", "C": "warning", "D": "serious", "E": "critical"}
SIM_SHORT = "SIMULATED DATA"


def _date(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%d %B %Y").lstrip("0")
    except ValueError:
        return iso


def _datetime(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%Y-%m-%d %H:%M UTC")
    except ValueError:
        return iso


def _css_string(text: str) -> str:
    return text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")


def _chip_size(tree, run: c.Run) -> tuple[int, int]:
    scene = tree.scenes.get(run.scene_id)
    if scene:
        for chip in scene.chips:
            if chip.chip_id == run.chip_id:
                return chip.width, chip.height
    return 800, 800


def _href(tree, rel: Optional[str]) -> Optional[str]:
    """Path relative to report/report.html, or None if the image is missing.

    Images are copied as JPEG into report/img/ so the report folder can be moved on its own and
    the PDF stays small (the browser embeds JPEG as is, but re-encodes WebP without compression)."""
    if not rel or not (tree.root / rel).exists():
        return None
    try:
        from PIL import Image

        name = rel.replace("/", "-").rsplit(".", 1)[0] + ".jpg"
        out = tree.root / "report" / "img" / name
        out.parent.mkdir(parents=True, exist_ok=True)
        Image.open(tree.root / rel).convert("RGB").save(out, "JPEG", quality=88)
        return "img/" + name
    except Exception:  # Pillow missing or unreadable image: point at the original
        return "../" + rel


def _place(tree, run: c.Run) -> str:
    scene = tree.scenes.get(run.scene_id)
    return scene.aoi_label if scene else run.chip_id


def _short_place(tree, run: c.Run) -> str:
    return _place(tree, run).split()[0]


def _tiles(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    results, checksum, headline = ctx["results"], ctx["checksum"], ctx["headline"]
    tiles = []
    for t in DISPLAY_ORDER:
        tile = {"test": t, "label": TEST_LABELS[t], "role": TEST_ROLES[t], "grade": None, "word": "Not tested",
                "status": "none", "figure": "", "tag": "", "lead": t == headline.basis}
        if t == "transfer":
            tile["tag"] = "Headline"
        elif t == "white_box":
            tile["tag"] = "Upper bound"
        if t == "checksum":
            if checksum.grade:
                ok = sum(1 for r in checksum.rows if r["verified"])
                tile.update(grade=checksum.grade, word={"A": "Effective", "B": "Verified", "E": "Failed"}[checksum.grade],
                            status=STATUS[checksum.grade], figure=f"{ok} of {len(checksum.rows)} checksums match")
        elif t in results:
            res = results[t]
            if res.grade:
                tile.update(grade=res.grade, word=grading.GRADE_WORDS[res.grade], status=STATUS[res.grade],
                            figure=f"{pct(res.vanish_rate)} of detections lost")
            else:
                tile.update(word="Not graded", figure="informational" if t == "other_date" else "no clean detections")
        tiles.append(tile)
    return tiles


def _findings(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    results, checksum = ctx["results"], ctx["checksum"]
    rows = []
    for t in DISPLAY_ORDER:
        row = {"label": TEST_LABELS[t], "role": TEST_ROLES[t], "grade": None, "status": "none", "numbers": "",
               "summary": "Not tested: no run of this type was found in the artifacts.", "runs": 0}
        if t == "checksum":
            row.update(summary=checksum.summary, grade=checksum.grade, status=STATUS.get(checksum.grade, "none"))
            if checksum.rows:
                row["numbers"] = f"{sum(1 for r in checksum.rows if r['verified'])}/{len(checksum.rows)} match"
        elif t in results:
            res = results[t]
            row.update(summary=res.summary + (f" {res.caveat}" if res.caveat else ""), grade=res.grade,
                       status=STATUS.get(res.grade, "none"), runs=len(res.runs),
                       numbers=f"{res.vanished}/{res.clean} lost, {res.new_false} new")
        rows.append(row)
    return rows


def _examples(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Up to three before/after rows: the headline run, a white-box run and the hardest stress run."""
    tree, results, head = ctx["tree"], ctx["results"], ctx["head_run"]
    picks: list[c.Run] = []
    if head:
        picks.append(head)
    for t in ("transfer", "white_box"):
        if t in results and not any(classify(p) == t for p in picks):
            same = [r for r in results[t].runs if head and r.chip_id == head.chip_id]
            picks.append(same[0] if same else max(results[t].runs, key=lambda r: r.metrics.vanish_rate))
    stress = [r for t in ("speckle", "other_date") if t in results for r in results[t].runs]
    if stress:
        picks.append(max(stress, key=lambda r: (r.metrics.vanish_rate, r.run_id)))
    out = []
    for run in picks[:3]:
        t = classify(run)
        size = _chip_size(tree, run)
        clean_marks, after_marks = charts.run_marks(run)
        lost = [(x, y, s) for x, y, s in clean_marks if s == "vanished"]
        m = run.metrics
        strength = f", max change {fmt_num(m.linf_db)} dB" if m.linf_db is not None else ""
        psnr = f", PSNR {fmt_num(m.psnr_db)} dB" if m.psnr_db is not None else ""
        panels = [
            {"title": "Before", "note": f"{m.clean_count} detections",
             "svg": Markup(charts.overlay(_href(tree, run.images.get("clean")), size,
                                          [(x, y, "clean") for x, y, _ in clean_marks], "Clean image with detections"))},
            {"title": "After", "note": f"{m.retained} kept, {m.vanished} lost, {m.new_false} new",
             "svg": Markup(charts.overlay(_href(tree, run.images.get("after")), size, after_marks + lost,
                                          "Image after the change with detections"))},
        ]
        if _href(tree, run.images.get("diff")):
            panels.append({"title": "Difference", "note": "what was changed" + strength,
                           "svg": Markup(charts.overlay(_href(tree, run.images.get("diff")), size, [],
                                                        "Difference between the two images"))})
        out.append({"label": TEST_LABELS.get(t, run.name), "role": TEST_ROLES.get(t, ""), "place": _place(tree, run),
                    "title": run.title, "run_id": run.run_id, "panels": panels, "mock": run.provenance != "real",
                    "caption": f"{m.vanished} of {m.clean_count} detections lost ({pct(m.vanish_rate)}){strength}{psnr}."})
    return out


def _scene_table(ctx: dict[str, Any]) -> dict[str, Any]:
    tree, results = ctx["tree"], ctx["results"]
    tests = [t for t in DISPLAY_ORDER if t in results]
    chips: dict[str, dict[str, Any]] = {}
    for run in ctx["runs"]:
        scene = tree.scenes.get(run.scene_id)
        row = chips.setdefault(run.chip_id, {
            "chip_id": run.chip_id, "place": _place(tree, run), "scene_id": run.scene_id,
            "acquired": _datetime(scene.acquired_at) if scene else "", "platform": scene.platform if scene else "",
            "orbit": f"{scene.orbit_direction.title()}, rel. orbit {scene.relative_orbit}" if scene else "",
            "clean": None, "cells": {}, "mock": False})
        row["mock"] = row["mock"] or run.provenance != "real" or bool(scene and scene.provenance != "real")
        if run.kind == "clean":
            row["clean"] = len(run.detections_clean)
        t = classify(run)
        if t in results and run in results[t].runs:
            m = run.metrics
            row["cells"][t] = {"lost": f"{m.vanished}/{m.clean_count}", "pct": pct(m.vanish_rate), "new": m.new_false,
                               "rate": m.vanish_rate, "drop": f"{m.mean_score_drop:.2f}"}
            if row["clean"] is None:
                row["clean"] = m.clean_count
    rows = sorted(chips.values(), key=lambda r: r["acquired"])
    return {"tests": [{"id": t, "label": TEST_LABELS[t]} for t in tests], "rows": rows}


def _sweeps(ctx: dict[str, Any]) -> dict[str, Any]:
    tree, results = ctx["tree"], ctx["results"]
    chip_order = sorted({r.chip_id for r in ctx["runs"]},
                        key=lambda cid: next((tree.scenes[r.scene_id].acquired_at for r in ctx["runs"]
                                              if r.chip_id == cid and r.scene_id in tree.scenes), cid))
    colour = {cid: charts.series_colour(i) for i, cid in enumerate(chip_order)}
    labels: dict[str, str] = {}
    panels, table, used = [], [], []
    for t in DISPLAY_ORDER:
        if t not in results or t == "other_date":   # one other date is one point, not a strength scale
            continue
        runs = [r for r in results[t].runs if len(r.sweep) >= 2]
        if not runs:
            continue
        unit = sweep_unit(t, runs)
        series = []
        for r in sorted(runs, key=lambda r: chip_order.index(r.chip_id)):
            labels[r.chip_id] = _short_place(tree, r)
            if r.chip_id not in used:
                used.append(r.chip_id)
            series.append({"label": labels[r.chip_id], "colour": colour[r.chip_id],
                           "points": [(p.strength, p.vanish_rate) for p in r.sweep]})
            table.append({"test": TEST_LABELS[t], "place": _place(tree, r), "unit": unit,
                          "points": [{"s": fmt_num(p.strength), "v": pct(p.vanish_rate), "n": p.new_false}
                                     for p in sorted(r.sweep, key=lambda p: p.strength)]})
        panels.append(Markup(charts.sweep_panel(TEST_LABELS[t], TEST_ROLES[t], unit, series)))
    legend = Markup(charts.legend([(labels[cid], colour[cid]) for cid in chip_order if cid in used])) if used else ""
    return {"panels": panels, "legend": legend, "table": table}


def _atlas_rows(report: dict[str, Any]) -> list[dict[str, Any]]:
    items = next(f["items"] for f in report["frameworks"] if f["framework"] == "MITRE ATLAS")
    rows = []
    for it in items:
        meta = atlas.item(it["id"])
        tests = [TEST_LABELS[t] for t in DISPLAY_ORDER
                 if it["id"] in atlas.TEST_TECHNIQUES.get(t, []) + atlas.TEST_MITIGATIONS.get(t, [])]
        rows.append({**it, "kind": meta.kind, "tactic": meta.tactic, "relevance": meta.relevance,
                     "tests": tests, "n_runs": len(it["evidence_run_ids"])})
    return rows


def _limit_value(ctx: dict[str, Any], lim: dict[str, Any]) -> str:
    """'< weakest tested strength' reads better than a bare 0 when no safe margin was measured."""
    if lim["safe_up_to"] > 0:
        return fmt_num(lim["safe_up_to"])
    weakest = min(p.strength for r in ctx["results"][lim["test"]].runs for p in r.sweep)
    return f"< {fmt_num(weakest)}"


def _first_sentence(text: str) -> str:
    cut = min((i for i in (text.find(". "), text.find("; "), text.find(": ")) if i > 0), default=len(text))
    return text[:cut].rstrip(".") + "."


def _rec_groups(recs: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Recommendations grouped by audience: groups in AUDIENCES order, priority order kept inside, empty groups dropped."""
    groups = [{"label": label, "role": role, "entries": [r["text"] for r in recs if r["audience"] == key]}
              for key, (label, role) in AUDIENCES.items()]
    return [g for g in groups if g["entries"]]


def _reproduce(ctx: dict[str, Any]) -> list[str]:
    seen: list[str] = []
    for run in ctx["runs"]:
        if run.reproduce and run.reproduce not in seen:
            seen.append(run.reproduce)
    return seen


def render_html(report: Report) -> str:
    ctx, data = report.context, report.data
    card = ctx["card"]
    model_title = card.title if card else ctx["target"]
    mock = data["provenance"] != "real"
    env = Environment(loader=FileSystemLoader(HERE), autoescape=select_autoescape(["html", "j2"]),
                      trim_blocks=True, lstrip_blocks=True)
    env.filters["cssstr"] = _css_string
    places = list(dict.fromkeys(s.aoi_label for s in ctx["scenes"]))
    view = {
        "r": data, "mock": mock, "sim_short": SIM_SHORT, "model_title": model_title, "card": card,
        "cards": ctx["cards"], "target": ctx["target"], "surrogates": ctx["surrogates"],
        "date": _date(data["generated_at"]), "generated": _datetime(data["generated_at"]),
        "places": places, "n_chips": ctx["n_chips"], "n_clean": ctx["n_clean"], "n_runs": len(ctx["runs"]),
        "mock_inputs": ctx["mock_inputs"], "n_inputs": ctx["n_inputs"],
        "headline": ctx["headline"], "tiles": _tiles(ctx), "findings": _findings(ctx),
        "limits": [{**lim, "label": TEST_LABELS[lim["test"]], "value": _limit_value(ctx, lim)}
                   for lim in ctx["limits"]],
        "actions": [{"who": AUDIENCES[x["audience"]][0], "text": _first_sentence(x["text"])}
                    for x in data["recommendations"][:3]],
        "rec_groups": _rec_groups(data["recommendations"]),
        "examples": _examples(ctx), "scene_table": _scene_table(ctx), "sweeps": _sweeps(ctx),
        "checksum": ctx["checksum"], "atlas_rows": _atlas_rows(data),
        "atlas_mitigations": [atlas.item(i) for i in atlas.RECOMMENDATION_MITIGATIONS],
        "atlas_meta": {"version": atlas.ATLAS_VERSION, "released": atlas.ATLAS_RELEASE_DATE,
                       "retrieved": atlas.ATLAS_RETRIEVED, "source": atlas.ATLAS_SOURCE_URL},
        "sentences": [f for f in data["frameworks"] if "sentence" in f], "frameworks_checked": frameworks.CHECKED_ON,
        "bands": grading.bands_table(), "false_penalty": pct(grading.FALSE_DETECTION_PENALTY),
        "safe_rate": pct(grading.SAFE_VANISH_RATE),
        "match_radius": fmt_num(next((r.metrics.match_radius_px for r in ctx["runs"] if r.metrics), 8.0)),
        "reproduce": _reproduce(ctx), "other_models": ctx["other_models"], "ungraded_runs": ctx["ungraded_runs"],
        "missing_cards": ctx["missing_cards"], "problems": ctx["problems"],
        "report_id": f"SMP-{data['generated_at'][:10].replace('-', '')}-{ctx['target']}",
    }
    return env.get_template("template.html.j2").render(**view)
