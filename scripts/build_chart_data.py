"""Turn AT-HYG and the d3-celestial constellation files into star chart data.

Sources (run once, when they change):
  AT-HYG v3.2, data/subsets/athyg_32_reduced_m11.csv.gz from
  https://github.com/astronexus/ATHYG-Database (CC BY-SA 4.0)
  constellations.json, constellations.lines.json, constellations.borders.json,
  constellations.bounds.json and LICENSE from
  https://github.com/ofrohn/d3-celestial (BSD-3)

    python3 scripts/build_chart_data.py athyg_32_reduced_m11.csv.gz d3-celestial/

Writes web/public/stars. Each tile is gzipped and holds, for its n stars sorted
brightest first: n x-positions and n y-positions (uint16, across the tile) and
n magnitudes (uint8). web/src/chartData.js reads it. bright.dat is the same for
the whole sky at once.

Needs only the standard library.
"""

import csv
import gzip
import json
import math
import struct
import sys
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "stars"
LIMIT = 11.0       # faintest star kept
NAMED = 6.5        # faintest star whose names are kept
BRIGHT = 6.0       # stars to here are also in one file, for the wide chart
BAND = 10          # degrees of Dec in a row of tiles
MAG_ZERO, MAG_STEP = -1.5, 0.05   # a byte covers Sirius (-1.44) to 11.25

# Columns in each row, so that tiles stay roughly square towards the poles.
COLUMNS = [max(1, round(360 * math.cos(math.radians(-90 + (row + 0.5) * BAND)) / BAND))
           for row in range(180 // BAND)]


def read_stars(path):
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            # The file also holds the Sun and fainter nearby stars.
            if r["proper"] != "Sol" and r["mag"] and float(r["mag"]) <= LIMIT:
                yield float(r["ra"]) * 15, float(r["dec"]), float(r["mag"]), r


def mag_byte(mag):
    return round((mag - MAG_ZERO) / MAG_STEP)


def write_cells(name, found):
    """found: (magnitude byte, x, y) for each star."""
    found.sort()
    n = len(found)
    cells = (struct.pack(f"<{n}H", *[s[1] for s in found])
             + struct.pack(f"<{n}H", *[s[2] for s in found])
             + bytes(s[0] for s in found))
    (OUT / f"{name}.dat").write_bytes(gzip.compress(cells, 9, mtime=0))


def write_tiles(stars):
    tiles = defaultdict(list)
    for ra, dec, mag, _ in stars:
        row = min(len(COLUMNS) - 1, int((dec + 90) / BAND))
        width = 360 / COLUMNS[row]
        col = min(COLUMNS[row] - 1, int(ra / width))
        x = round((ra - col * width) / width * 65535)
        y = round((dec + 90 - row * BAND) / BAND * 65535)
        tiles[f"{row}_{col}"].append((mag_byte(mag), x, y))
    for name, found in tiles.items():
        write_cells(name, found)
    return sorted(tiles)


def names(stars):
    """[ra, dec, mag, proper name, Bayer letter, Flamsteed number, constellation]"""
    return [[round(ra, 4), round(dec, 4), mag, r["proper"], r["bayer"], r["flam"], r["con"]]
            for ra, dec, mag, r in stars
            if mag <= NAMED and (r["proper"] or r["bayer"] or r["flam"])]


def constellations(folder):
    def features(name):
        return json.loads((folder / f"constellations{name}.json").read_text("utf-8"))["features"]

    def sky(points):
        return [[round(lon % 360, 3), round(lat, 3)] for lon, lat in points]

    bounds = defaultdict(list)
    for f in features(".bounds"):
        g = f["geometry"]
        rings = g["coordinates"] if g["type"] == "Polygon" else [p[0] for p in g["coordinates"]]
        bounds[f["id"]] += [sky(ring) for ring in rings]
    return {
        "lines": [sky(line) for f in features(".lines") for line in f["geometry"]["coordinates"]],
        "borders": [sky(line) for f in features(".borders") for line in f["geometry"]["coordinates"]],
        "bounds": bounds,
        "names": {f["id"]: f["properties"]["name"] for f in features("")},
    }


NOTICE = """# Star chart data

Made by `scripts/build_chart_data.py`.

## Stars (`*.dat`, `names.json`)

From **AT-HYG v3.2** by David Nash (astronexus),
<https://github.com/astronexus/ATHYG-Database>, licensed under
**CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>). Changes:
stars to magnitude 11 only, positions and magnitudes (and, to magnitude 6.5,
names) repacked. These files are shared under the same licence. AT-HYG draws on
Tycho-2, Hipparcos (Credit: ESA), Gaia DR3 (Credit: ESA/Gaia/DPAC) and others.

## Constellations (`constellations.json`)

From **d3-celestial**, <https://github.com/ofrohn/d3-celestial>, repacked.

"""


def write_json(name, data):
    (OUT / name).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False),
                            encoding="utf-8")


def main(athyg, d3):
    OUT.mkdir(parents=True, exist_ok=True)
    stars = list(read_stars(athyg))
    tiles = write_tiles(stars)
    write_cells("bright", [(mag_byte(mag), round(ra / 360 * 65535), round((dec + 90) / 180 * 65535))
                           for ra, dec, mag, _ in stars if mag_byte(mag) <= mag_byte(BRIGHT)])
    write_json("names.json", names(stars))
    write_json("constellations.json", constellations(Path(d3)))
    write_json("meta.json", {"band": BAND, "columns": COLUMNS, "tiles": tiles,
                             "magZero": MAG_ZERO, "magStep": MAG_STEP,
                             "limit": LIMIT, "bright": BRIGHT, "stars": len(stars)})
    licence = (Path(d3) / "LICENSE").read_text("utf-8")
    (OUT / "NOTICE.md").write_text(f"{NOTICE}```\n{licence.strip()}\n```\n", encoding="utf-8")
    size = sum(f.stat().st_size for f in OUT.iterdir())
    print(f"{len(stars)} stars in {len(tiles)} tiles, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
