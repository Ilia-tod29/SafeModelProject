"""Copernicus Data Space Ecosystem (CDSE) OData catalogue: product search and swath footprints.

Catalogue search needs no login. Nothing personal is sent: a generic User-Agent only.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

CDSE_ODATA = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products"
HEADERS = {"User-Agent": "smp-pipeline/0.1"}
TIMEOUT = 90

AOIS: dict[str, dict] = {
    "varna": {"label": "Varna roadstead", "bbox": [27.95, 43.10, 28.25, 43.30]},
    "burgas": {"label": "Burgas roadstead", "bbox": [27.50, 42.40, 27.85, 42.60]},
    "bosphorus": {"label": "Bosphorus northern approaches", "bbox": [28.90, 41.20, 29.35, 41.45]},
}


@dataclass
class Product:
    name: str                       # full product name without ".SAFE"
    cdse_id: str
    platform: str                   # S1A / S1C / S1D
    acquired_at: str                # ISO 8601 UTC, sensing start
    orbit_direction: str            # ASCENDING / DESCENDING
    relative_orbit: int
    polarisations: list[str]
    footprint: dict                 # GeoJSON geometry
    checksums: list[dict] = field(default_factory=list)  # [{"algorithm": "MD5", "value": "..."}]
    online: bool = True
    size_bytes: int | None = None

    @property
    def start(self) -> datetime:
        return datetime.fromisoformat(self.acquired_at.replace("Z", "+00:00"))

    @property
    def mirror_id(self) -> str:
        """Datatake key = Planetary Computer STAC item id: the name without CRC and `_COG`."""
        return self.name.removesuffix("_COG").rsplit("_", 1)[0]

    @property
    def is_cog(self) -> bool:
        return self.name.endswith("_COG")

    def to_dict(self) -> dict:
        return asdict(self)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def bbox_wkt(bbox: list[float]) -> str:
    w, s, e, n = bbox
    return f"POLYGON(({w} {s},{e} {s},{e} {n},{w} {n},{w} {s}))"


def parse_product(p: dict) -> Product:
    """One OData `Products` entry (with `$expand=Attributes`) -> Product."""
    attrs = {a["Name"]: a["Value"] for a in p.get("Attributes", [])}
    name = p["Name"].removesuffix(".SAFE")
    pol = attrs.get("polarisationChannels") or ""
    pols = [x for x in pol.replace("&", ",").replace(" ", "").split(",") if x]
    if not pols:
        pols = {"DV": ["VV", "VH"], "DH": ["HH", "HV"], "SV": ["VV"], "SH": ["HH"]}.get(name[14:16], [])
    start = p["ContentDate"]["Start"]
    start = start.split(".")[0].rstrip("Z") + "Z"
    return Product(
        name=name,
        cdse_id=p["Id"],
        platform=name[:3],
        acquired_at=start,
        orbit_direction=str(attrs.get("orbitDirection", "")).upper(),
        relative_orbit=int(attrs.get("relativeOrbitNumber", -1)),
        polarisations=pols,
        footprint=p.get("GeoFootprint") or {},
        checksums=[{"algorithm": c["Algorithm"].upper(), "value": c["Value"]} for c in p.get("Checksum", [])
                   if c.get("Algorithm") and c.get("Value")],
        online=bool(p.get("Online", True)),
        size_bytes=p.get("ContentLength"),
    )


def _query(flt: str, top: int = 100, orderby: str = "ContentDate/Start desc", session=None) -> list[Product]:
    get = (session or requests).get
    r = get(CDSE_ODATA, params={"$filter": flt, "$orderby": orderby, "$top": top, "$expand": "Attributes"},
            headers=HEADERS, timeout=TIMEOUT)
    r.raise_for_status()
    return [parse_product(p) for p in r.json().get("value", [])]


# Every datatake is published twice: the classic SAFE (`..._<CRC>.SAFE`) and ESA's cloud-optimised
# variant (`..._<CRC2>_COG.SAFE`, tiled + compressed measurement GeoTIFFs). The Planetary Computer
# mirror hosts the COG variant, so that is the one we cut chips from: its catalogue checksums
# then describe the very product the pixels came from.
GRDH_ANY = "Collection/Name eq 'SENTINEL-1' and contains(Name,'_IW_GRDH_1SDV_')"
GRDH = GRDH_ANY + " and not contains(Name,'_COG')"


def search(bbox: list[float], start: datetime, end: datetime, relative_orbit: int | None = None,
           top: int = 200, variant: str = "cog") -> list[Product]:
    """Sentinel-1 IW GRDH dual-pol (VV+VH) products intersecting `bbox`, newest first, one per
    datatake. variant: "cog" (COG product if published, else classic), "safe" (classic only)
    or "all" (both variants listed)."""
    flt = (f"{GRDH if variant == 'safe' else GRDH_ANY} and OData.CSC.Intersects(area=geography'SRID=4326;{bbox_wkt(bbox)}') "
           f"and ContentDate/Start ge {_iso(start)} and ContentDate/Start lt {_iso(end)}")
    out = _query(flt, top=top)
    if relative_orbit is not None:
        out = [p for p in out if p.relative_orbit == relative_orbit]
    if variant == "cog":
        best: dict[str, Product] = {}
        for p in out:
            if p.mirror_id not in best or (p.is_cog and not best[p.mirror_id].is_cog):
                best[p.mirror_id] = p
        out = sorted(best.values(), key=lambda p: p.acquired_at, reverse=True)
    return out


def by_name(product_name: str) -> Product | None:
    name = product_name.removesuffix(".SAFE")
    out = _query(f"Name eq '{name}.SAFE'", top=1)
    return out[0] if out else None


def covers(product: Product, bbox: list[float]) -> bool:
    from shapely.geometry import box, shape

    try:
        return shape(product.footprint).contains(box(*bbox))
    except Exception:
        return False


# ---------- swaths for the globe ----------

EUROPE_BBOX = [-25.0, 30.0, 45.0, 72.0]


def recent_swaths(days: float = 3.0, cap: int = 400, now: datetime | None = None) -> dict:
    """GeoJSON FeatureCollection of real recent IW GRDH footprints. About half over Europe,
    the rest spread over the period worldwide (a few consecutive frames per 6 h window)."""
    now = now or datetime.now(timezone.utc)
    t0 = now - timedelta(days=days)
    seen: dict[str, Product] = {}
    europe = (f"{GRDH} and OData.CSC.Intersects(area=geography'SRID=4326;{bbox_wkt(EUROPE_BBOX)}') "
              f"and ContentDate/Start ge {_iso(t0)} and ContentDate/Start lt {_iso(now)}")
    for p in _query(europe, top=cap // 2):
        seen.setdefault(p.name, p)
    n_win = max(1, int(days * 4))
    per = max(1, (cap - len(seen)) // n_win + 4)
    for i in range(n_win):
        a, b = t0 + (now - t0) * i / n_win, t0 + (now - t0) * (i + 1) / n_win
        flt = f"{GRDH} and ContentDate/Start ge {_iso(a)} and ContentDate/Start lt {_iso(b)}"
        for p in _query(flt, top=per):
            if len(seen) < cap:
                seen.setdefault(p.name, p)
    feats = [{
        "type": "Feature",
        "geometry": p.footprint,
        "properties": {"product_name": p.name, "platform": p.platform, "acquired_at": p.acquired_at,
                       "orbit_direction": p.orbit_direction, "relative_orbit": p.relative_orbit},
    } for p in sorted(seen.values(), key=lambda p: p.acquired_at, reverse=True) if p.footprint]
    return {"type": "FeatureCollection", "features": feats[:cap]}


def write_swaths(path: Path, days: float = 3.0, cap: int = 400) -> int:
    fc = recent_swaths(days=days, cap=cap)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(fc, separators=(",", ":")))
    return len(fc["features"])
