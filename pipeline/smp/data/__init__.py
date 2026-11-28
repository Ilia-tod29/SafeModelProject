"""Stream A: Sentinel-1 catalogue search, download / windowed read, chips, swaths.

For other streams:
    from smp.data import pixel_to_lonlat, pixels_to_lonlat, lonlat_to_pixel, load_index
"""
from .catalogue import AOIS
from .geo import lonlat_to_pixel, pixel_to_lonlat, pixels_to_lonlat, scene_geo


def load_index() -> dict:
    """`DATA_DIR/chips/index.json`: every real chip on disk, with its earlier-pass counterparts."""
    from .chips import load_index as _load

    return _load()


__all__ = ["AOIS", "pixel_to_lonlat", "pixels_to_lonlat", "lonlat_to_pixel", "scene_geo", "load_index"]
