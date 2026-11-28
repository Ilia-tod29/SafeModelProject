"""HTML -> PDF with a headless Chromium-family browser, or Playwright if it is installed."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
]
NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]


def find_browser() -> Optional[str]:
    override = os.environ.get("SMP_CHROME")
    if override:
        return override if Path(override).exists() else None
    for path in CANDIDATES:
        if Path(path).exists():
            return path
    for name in NAMES:
        found = shutil.which(name)
        if found:
            return found
    return None


def html_to_pdf(html: Path, pdf: Path, timeout: int = 120) -> tuple[bool, str]:
    """Returns (ok, how). Never raises: the HTML is print-ready on its own."""
    html, pdf = html.resolve(), pdf.resolve()
    browser = find_browser()
    if browser:
        with tempfile.TemporaryDirectory() as profile:
            cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                   f"--user-data-dir={profile}", "--no-pdf-header-footer", "--virtual-time-budget=8000",
                   f"--print-to-pdf={pdf}", html.as_uri()]
            try:
                pdf.unlink(missing_ok=True)
                subprocess.run(cmd, check=True, capture_output=True, timeout=timeout)
                if pdf.exists() and pdf.stat().st_size > 0:
                    return True, f"headless {Path(browser).name}"
            except (subprocess.SubprocessError, OSError) as exc:
                reason = f"{Path(browser).name} failed: {exc}"
            else:
                reason = f"{Path(browser).name} produced no file"
    else:
        reason = "no Chromium-family browser found (set SMP_CHROME to its path)"
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return False, f"{reason}; Playwright is not installed. Open report.html and print to PDF (A4)."
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            page = b.new_page()
            page.goto(html.as_uri())
            page.pdf(path=str(pdf), format="A4", print_background=True, prefer_css_page_size=True)
            b.close()
        return True, "Playwright"
    except Exception as exc:  # any browser failure leaves the HTML as the deliverable
        return False, f"{reason}; Playwright failed: {exc}"
