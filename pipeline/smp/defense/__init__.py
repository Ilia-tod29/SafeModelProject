"""Stream A: defences. Integrity check of downloaded products against the CDSE catalogue."""
from .checksum import file_digests, tamper_demo, verify_file, verify_scene

__all__ = ["file_digests", "verify_file", "verify_scene", "tamper_demo"]
