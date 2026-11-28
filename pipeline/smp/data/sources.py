"""Where the pixels come from.

1. CDSE OData download of the full SAFE zip (needs `CDSE_USER` / `CDSE_PASSWORD`, read from the
   environment or the repo-root `.env`). The zip is kept in `DATA_DIR/products/<name>/` so the
   defence stream can verify it against the catalogue checksums.
2. Anonymous mirror: Microsoft Planetary Computer `sentinel-1-grd`. It hosts the unpacked files of
   ESA's COG variant of each product (`..._<CRC>_COG.SAFE` in the CDSE catalogue; the mirror's
   `s1:product_identifier` is that name without `_COG`, which `mpc_paths` checks). Measurement
   GeoTIFFs are read by window over HTTP. The catalogue checksums are of the whole SAFE zip,
   which the mirror does not serve, so they cannot be compared on this path.
"""
from __future__ import annotations

import json
import os
import time
import zipfile
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

from smp.contract import DATA_DIR

from .catalogue import HEADERS, TIMEOUT, Product

SOURCE_CDSE = "CDSE OData (full SAFE zip)"
SOURCE_MPC = ("Microsoft Planetary Computer sentinel-1-grd (anonymous mirror of the ESA COG product, "
              "windowed read of the measurement GeoTIFFs)")

CDSE_TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
CDSE_DOWNLOAD = "https://download.dataspace.copernicus.eu/odata/v1/Products({id})/$value"
MPC_ITEM = "https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-1-grd/items/{id}"
MPC_TOKEN = "https://planetarycomputer.microsoft.com/api/sas/v1/token/{account}/{container}"

ENV_FILE = Path(os.environ.get("SMP_ENV_FILE", DATA_DIR.parent / ".env"))


@dataclass
class Opened:
    paths: dict[str, str]           # "vv"/"vh" -> path rasterio can open
    source: str


# ---------- CDSE ----------

def cdse_credentials() -> tuple[str, str] | None:
    user, pw = os.environ.get("CDSE_USER"), os.environ.get("CDSE_PASSWORD")
    if not (user and pw) and ENV_FILE.is_file():
        vals = {}
        for line in ENV_FILE.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                vals[k.strip().removeprefix("export ").strip()] = v.strip().strip("'\"")
        user, pw = user or vals.get("CDSE_USER"), pw or vals.get("CDSE_PASSWORD")
    return (user, pw) if user and pw else None


def cdse_token() -> str:
    creds = cdse_credentials()
    if not creds:
        raise RuntimeError(f"No CDSE credentials (CDSE_USER / CDSE_PASSWORD in env or {ENV_FILE})")
    r = requests.post(CDSE_TOKEN_URL, data={"client_id": "cdse-public", "grant_type": "password",
                                            "username": creds[0], "password": creds[1]},
                      headers=HEADERS, timeout=TIMEOUT)
    if r.status_code != 200:
        raise RuntimeError(f"CDSE token request failed: HTTP {r.status_code}")
    return r.json()["access_token"]


def product_zip(product_name: str) -> Path:
    name = product_name.removesuffix(".SAFE")
    return DATA_DIR / "products" / name / f"{name}.zip"


def download_cdse(product: Product, progress=None) -> Path:
    """Download the full SAFE zip. Resumable into `.part`, moved into place when complete."""
    dest = product_zip(product.name)
    if dest.is_file():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(".zip.part")
    session = requests.Session()
    session.headers.update(HEADERS)
    session.headers["Authorization"] = f"Bearer {cdse_token()}"
    url = CDSE_DOWNLOAD.format(id=product.cdse_id)
    # The download host answers with redirects; follow them by hand so the token is kept.
    for _ in range(5):
        r = session.get(url, stream=True, allow_redirects=False, timeout=TIMEOUT)
        if r.status_code in (301, 302, 303, 307, 308):
            url = r.headers["Location"]
            r.close()
            continue
        break
    r.raise_for_status()
    done = 0
    with open(part, "wb") as fh:
        for block in r.iter_content(1 << 20):
            fh.write(block)
            done += len(block)
            if progress:
                progress(done, product.size_bytes)
    os.replace(part, dest)
    return dest


def measurement_paths_in_zip(zip_path: Path) -> dict[str, str]:
    out = {}
    with zipfile.ZipFile(zip_path) as zf:
        for n in zf.namelist():
            low = n.lower()
            if "/measurement/" in low and low.endswith((".tiff", ".tif")):
                for pol in ("vv", "vh"):
                    if f"-{pol}-" in low.rsplit("/", 1)[-1]:
                        out[pol] = f"/vsizip/{zip_path}/{n}"
    return out


# ---------- Planetary Computer mirror ----------

def mpc_paths(product: Product) -> dict[str, str]:
    try:
        r = _get_retry(MPC_ITEM.format(id=product.mirror_id))
    except requests.HTTPError as exc:
        if exc.response is not None and exc.response.status_code == 404:
            raise FileNotFoundError(f"{product.mirror_id} is not on the Planetary Computer mirror") from None
        raise
    item = r.json()
    ident = item.get("properties", {}).get("s1:product_identifier")
    if ident and ident != product.name.removesuffix("_COG"):
        raise RuntimeError(f"mirror item is {ident}, catalogue product is {product.name}")
    return {pol: "/vsicurl/" + _sign(item["assets"][pol]["href"]) for pol in ("vv", "vh")}


def _get_retry(url: str, **kw) -> requests.Response:
    for attempt in range(6):
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT, **kw)
        if r.status_code not in (429, 500, 502, 503):
            break
        time.sleep(min(60, float(r.headers.get("Retry-After", 0) or 0) or 3 * 2 ** attempt))
    r.raise_for_status()
    return r


def _sign(href: str) -> str:
    """Append the anonymous read-only SAS token of the blob container. One token covers the
    whole container for about an hour, so it is cached (the signing API is rate limited)."""
    host, container = href.split("//", 1)[1].split("/")[:2]
    account = host.split(".")[0]
    cache = DATA_DIR / "cache" / f"mpc_sas_{account}_{container}.json"
    tok = None
    if cache.is_file():
        try:
            doc = json.loads(cache.read_text())
            exp = datetime.fromisoformat(doc["msft:expiry"].replace("Z", "+00:00"))
            if exp - datetime.now(timezone.utc) > timedelta(minutes=10):
                tok = doc["token"]
        except Exception:
            tok = None
    if tok is None:
        doc = _get_retry(MPC_TOKEN.format(account=account, container=container)).json()
        tok = doc["token"]
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(doc))
    return f"{href}?{tok}"


# ---------- common ----------

def locate(product: Product, prefer: str = "auto") -> Opened:
    """prefer: "auto" (local zip, else CDSE if credentials, else mirror), "cdse" or "mirror"."""
    z = product_zip(product.name)
    if prefer != "mirror":
        if not z.is_file() and (prefer == "cdse" or (prefer == "auto" and cdse_credentials())):
            try:
                download_cdse(product)
            except Exception as exc:
                if prefer == "cdse":
                    raise
                print(f"[data] CDSE download of {product.name} failed ({exc!r}); using the mirror", flush=True)
        if z.is_file():
            paths = measurement_paths_in_zip(z)
            if {"vv", "vh"} <= set(paths):
                return Opened(paths, SOURCE_CDSE)
            if prefer == "cdse":
                raise RuntimeError(f"no VV/VH measurement rasters in {z}")
    return Opened(mpc_paths(product), SOURCE_MPC)


@contextmanager
def gdal_env():
    import rasterio

    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tiff,.tif",
                      GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="2", GDAL_HTTP_USERAGENT=HEADERS["User-Agent"]):
        yield
