"""The prepared light pollution data (web/public/atlas)."""

import gzip
import json
import math
from pathlib import Path

ATLAS = Path(__file__).parents[1] / "web" / "public" / "atlas"


def _sqm(lat, lon):
    meta = json.loads((ATLAS / "meta.json").read_text())
    y = int((meta["north"] - lat) / meta["cell"])
    x = int((lon - meta["west"]) / meta["cell"])
    name = f"{y // meta['tile']}_{x // meta['tile']}"
    byte = 0
    if name in meta["tiles"]:
        cells = gzip.decompress((ATLAS / f"{name}.dat").read_bytes())
        byte = cells[(y % meta["tile"]) * meta["tile"] + x % meta["tile"]]
    mcd = 10 ** (-3 + (byte - 1) / 254 * 5) if byte else 0
    return math.log10((mcd + 0.171168465) / 108e6) / -0.4


def test_cities_are_bright_and_remote_places_dark():
    assert 17 < _sqm(43.65, -79.38) < 18.5  # Toronto
    assert 17 < _sqm(51.51, -0.13) < 18.5  # London
    assert _sqm(45.9, -78.4) > 21.8  # Algonquin Park
    assert _sqm(-24.6, -70.4) > 21.9  # Atacama
