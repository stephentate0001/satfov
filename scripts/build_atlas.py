"""Turn the World Atlas of Artificial Night Sky Brightness into map data.

Source: Falchi et al. (2016), https://doi.org/10.5880/GFZ.1.4.2016.001,
CC BY-NC 4.0. Run once, when the atlas changes:

    uv run --with tifffile --with imagecodecs scripts/build_atlas.py World_Atlas_2015.tif

Writes web/public/atlas: a coarse world overview and 10-degree tiles at one
arcminute, each a gzipped array of bytes (see web/src/atlas.js for the scale).
"""

import gzip
import json
import sys
from pathlib import Path

import numpy as np
import tifffile

OUT = Path(__file__).parents[1] / "web" / "public" / "atlas"
LOW, HIGH = -3.0, 2.0  # log10 of artificial brightness in mcd/m2 for bytes 1-255
TILE = 600  # cells along one side of a tile: 10 degrees
COARSE = 10  # overview cell, in arcminutes


def encode(mcd):
    scaled = 1 + np.round(254 * (np.log10(np.maximum(mcd, 1e-9)) - LOW) / (HIGH - LOW))
    return np.where(mcd < 10**LOW, 0, np.clip(scaled, 1, 255)).astype(np.uint8)


def shrink(grid, k):
    rows, cols = grid.shape[0] // k * k, grid.shape[1] // k * k
    return grid[:rows, :cols].reshape(rows // k, k, cols // k, k).mean(axis=(1, 3))


def write(path, cells):
    path.write_bytes(gzip.compress(cells.tobytes(), 9, mtime=0))


def main(source):
    with tifffile.TiffFile(source) as tif:
        page = tif.pages[0]
        step = page.tags["ModelPixelScaleTag"].value[0]
        _, _, _, west, north, _ = page.tags["ModelTiepointTag"].value
        atlas = page.asarray()
    atlas = np.where(np.isfinite(atlas) & (atlas > 0), atlas, 0).astype(np.float32)
    minute = shrink(atlas, round(1 / 60 / step))
    del atlas

    OUT.mkdir(parents=True, exist_ok=True)
    tiles = []
    for row in range(-(-minute.shape[0] // TILE)):
        for col in range(-(-minute.shape[1] // TILE)):
            block = np.zeros((TILE, TILE), np.float32)
            part = minute[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE]
            block[:part.shape[0], :part.shape[1]] = part
            cells = encode(block)
            if cells.any():
                write(OUT / f"{row}_{col}.dat", cells)
                tiles.append(f"{row}_{col}")
    coarse = encode(shrink(minute, COARSE))
    write(OUT / "overview.dat", coarse)
    meta = {"north": north, "west": west, "tile": TILE, "cell": 1 / 60, "tiles": tiles,
            "overview": {"cell": COARSE / 60, "width": coarse.shape[1], "height": coarse.shape[0]}}
    (OUT / "meta.json").write_text(json.dumps(meta))
    print(f"{len(tiles)} tiles, {sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1])
