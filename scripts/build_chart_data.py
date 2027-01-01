"""Turn star catalogues and the d3-celestial sky files into star chart data.

Sources (run once, when they change):
  AT-HYG v3.2, data/subsets/athyg_32_reduced_m11.csv.gz from
  https://github.com/astronexus/ATHYG-Database (CC BY-SA 4.0)
  constellations.json, constellations.lines.json, constellations.borders.json,
  constellations.bounds.json, mw.json and LICENSE from
  https://github.com/ofrohn/d3-celestial (BSD-3)
  wdsweb_summ2.txt, the Washington Double Star Catalog summary, from
  https://www.astro.gsu.edu/wds/Webtextfiles/
  The General Catalogue of Variable Stars as a VOTable, from NASA HEASARC:
  https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync?REQUEST=doQuery&LANG=ADQL
  &MAXREC=50000&QUERY=SELECT name, ra, dec, variability_type, max_mag_limit,
  max_mag, min_mag_limit, min_mag, period FROM gcvs
  WHERE max_mag <= 8.5 AND max_mag > -2

    python3 scripts/build_chart_data.py athyg_32_reduced_m11.csv.gz d3-celestial/ \
        wdsweb_summ2.txt gcvs.xml

To remake only the star files, which need AT-HYG alone:

    python3 scripts/build_chart_data.py --stars athyg_32_reduced_m11.csv.gz

Writes web/public/stars. Each tile is gzipped and holds, for its n stars sorted
brightest first: n x-positions and n y-positions (uint16, across the tile) and
n magnitudes (uint8). web/src/chartData.js reads it. bright.dat and mid.dat are
the same for the whole sky at once, to magnitude 6 and 8.

Two more folders serve the Sky Explorer, their stars in the same order:
colour/ has a byte of B-V colour for each, and info/ has each tile's catalogue
numbers, distances and spectral types (see write_info).

Needs only the standard library.
"""

import base64
import csv
import gzip
import json
import math
import re
import struct
import sys
import xml.etree.ElementTree as ElementTree
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "stars"
LIMIT = 11.0       # faintest star kept
NAMED = 6.5        # faintest star whose names are kept
BRIGHT = 6.0       # stars to here are also in one file, for the wide chart
MID = 8.0          # and to here in another, for the Sky Explorer's middle zooms
BAND = 10          # degrees of Dec in a row of tiles
MAG_ZERO, MAG_STEP = -1.5, 0.05   # a byte covers Sirius (-1.44) to 11.25
CI_ZERO, CI_STEP = -0.5, 0.02     # a byte of B-V colour; 255 means not known
DIST_SCALE, DIST_ZERO = 4000, 2800   # distances are kept as a logarithm, to 0.03%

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


def write_gzip(name, data):
    path = OUT / f"{name}.dat"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(data, 9, mtime=0))


def colour_byte(r):
    return min(254, max(0, round((float(r["ci"]) - CI_ZERO) / CI_STEP))) if r["ci"] else 255


def write_cells(name, found):
    """found: (magnitude byte, x, y, catalogue row) for each star. Returns the
    rows in the order written."""
    found.sort(key=lambda s: s[:3])
    n = len(found)
    write_gzip(name, struct.pack(f"<{n}H", *[s[1] for s in found])
               + struct.pack(f"<{n}H", *[s[2] for s in found])
               + bytes(s[0] for s in found))
    rows = [s[3] for s in found]
    write_gzip(f"colour/{name}", bytes(colour_byte(r) for r in rows))
    return rows


def distance_code(r):
    """0 where there is no distance (the catalogue then gives 100000 parsecs)."""
    dist = float(r["dist"] or 0)
    if r["dist_src"] == "N" or not 0.5 < dist < 100000:
        return 0
    return round(math.log(dist) * DIST_SCALE) + DIST_ZERO


def write_info(name, rows, types):
    """For n stars, column by column: HD and HIP numbers (3 bytes each), distance
    (uint16, see distance_code), spectral type (uint16, a place in spect.json)
    and the three parts of the Tycho number (uint16, uint16, uint8). 0 is none."""
    n = len(rows)
    tycho = [[int(v) for v in r["tyc"].split("-")] if r["tyc"] else [0, 0, 0] for r in rows]
    write_gzip(f"info/{name}",
               b"".join(int(r["hd"] or 0).to_bytes(3, "little") for r in rows)
               + b"".join(int(r["hip"] or 0).to_bytes(3, "little") for r in rows)
               + struct.pack(f"<{n}H", *[distance_code(r) for r in rows])
               + struct.pack(f"<{n}H", *[types.get(r["spect"], 0) for r in rows])
               + struct.pack(f"<{n}H", *[v[0] for v in tycho])
               + struct.pack(f"<{n}H", *[v[1] for v in tycho])
               + bytes(v[2] for v in tycho))


def spectral_types(stars):
    """Every spectral type in the stars, commonest first, and "" at place 0."""
    count = Counter(r["spect"] for _, _, _, r in stars if r["spect"])
    return [""] + sorted(count, key=lambda s: (-count[s], s))


def write_tiles(stars, types):
    tiles = defaultdict(list)
    for ra, dec, mag, r in stars:
        row = min(len(COLUMNS) - 1, int((dec + 90) / BAND))
        width = 360 / COLUMNS[row]
        col = min(COLUMNS[row] - 1, int(ra / width))
        x = round((ra - col * width) / width * 65535)
        y = round((dec + 90 - row * BAND) / BAND * 65535)
        tiles[f"{row}_{col}"].append((mag_byte(mag), x, y, r))
    for name, found in tiles.items():
        write_info(name, write_cells(name, found), types)
    return sorted(tiles)


def names(stars, bright=-99.0, faint=NAMED):
    """[ra, dec, mag, proper name, Bayer letter, Flamsteed number, constellation]"""
    return [[round(ra, 4), round(dec, 4), mag, r["proper"], r["bayer"], r["flam"], r["con"]]
            for ra, dec, mag, r in stars
            if bright < mag <= faint and (r["proper"] or r["bayer"] or r["flam"])]


def write_whole_sky(name, stars, limit):
    write_cells(name, [(mag_byte(mag), round(ra / 360 * 65535), round((dec + 90) / 180 * 65535), r)
                       for ra, dec, mag, r in stars if mag_byte(mag) <= mag_byte(limit)])


def write_stars(stars):
    """The tiles, the whole-sky files, their colour and detail files, the names
    only the Sky Explorer uses, and meta.json."""
    types = spectral_types(stars)
    tiles = write_tiles(stars, {text: i for i, text in enumerate(types)})
    write_whole_sky("bright", stars, BRIGHT)
    write_whole_sky("mid", stars, MID)
    write_json("spect.json", types)
    write_json("faintnames.json", names(stars, NAMED, LIMIT))
    write_json("meta.json", {"band": BAND, "columns": COLUMNS, "tiles": tiles,
                             "magZero": MAG_ZERO, "magStep": MAG_STEP,
                             "colourZero": CI_ZERO, "colourStep": CI_STEP, "distanceScale": DIST_SCALE, "distanceZero": DIST_ZERO,
                             "limit": LIMIT, "bright": BRIGHT, "mid": MID, "stars": len(stars)})
    return tiles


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


def apart(a, b):
    """Degrees between two (RA, Dec) points."""
    (ra1, dec1), (ra2, dec2) = [(math.radians(x), math.radians(y)) for x, y in (a, b)]
    h = math.sin((dec2 - dec1) / 2) ** 2 + math.cos(dec1) * math.cos(dec2) * math.sin((ra2 - ra1) / 2) ** 2
    return math.degrees(2 * math.asin(math.sqrt(min(1, h))))


def milky_way(folder):
    """Five brightness levels, faintest first, each a list of closed outlines."""
    levels = []
    for f in json.loads((folder / "mw.json").read_text("utf-8"))["features"]:
        rings = []
        for polygon in f["geometry"]["coordinates"]:
            for ring in polygon:
                thin = ring[:1]
                for point in ring[1:]:
                    if apart(thin[-1], point) >= 0.3:
                        thin.append(point)
                if len(thin) >= 8:  # drop specks
                    rings.append([[round(lon % 360, 2), round(lat, 2)] for lon, lat in thin])
        levels.append(rings)
    return levels


def doubles(path):
    """[ra, dec, brighter mag, fainter mag, separation in arcsec, position angle]:
    one pair for each system that a small telescope can show."""
    best = {}
    with open(path, encoding="latin-1") as fh:
        for line in fh:
            precise = line[112:130]
            if not re.match(r"\d{6}\.\d\d[+-]\d{6}", precise):
                continue
            try:
                seen, angle, sep = int(line[33:37]), int(line[42:45]), float(line[52:57])
                bright, faint = sorted((float(line[58:63]), float(line[64:69])))
            except ValueError:
                continue
            # Notes X and I mark doubtful pairs.
            if bright > 8 or faint > 10 or not 1.5 <= sep <= 240 or seen < 20 or set(line[107:111]) & {"X", "I"}:
                continue
            ra = 15 * (int(precise[0:2]) + int(precise[2:4]) / 60 + float(precise[4:9]) / 3600)
            dec = int(precise[10:12]) + int(precise[12:14]) / 60 + float(precise[14:18]) / 3600
            pair = [round(ra, 4), round(-dec if precise[9] == "-" else dec, 4), bright, faint, sep, angle]
            system = line[:10]
            if system not in best or pair[2:4] < best[system][2:4]:
                best[system] = pair
    return sorted(best.values())


def votable(path):
    """The rows of a VOTable in its binary form, holding text and doubles."""
    ns = "{http://www.ivoa.net/xml/VOTable/v1.3}"
    root = ElementTree.parse(path).getroot()
    fields = [(f.get("name"), f.get("datatype")) for f in root.iter(ns + "FIELD")]
    data = base64.b64decode(next(root.iter(ns + "STREAM")).text)
    at = 0
    while at < len(data):
        row = {}
        for name, kind in fields:
            if kind == "char":
                n = struct.unpack_from(">i", data, at)[0]
                row[name] = data[at + 4:at + 4 + n].decode("utf-8").strip()
                at += 4 + n
            elif kind == "double":
                value = struct.unpack_from(">d", data, at)[0]
                row[name] = None if math.isnan(value) else value
                at += 8
            else:
                raise ValueError(f"unexpected column type {kind}")
        yield row


def variables(path):
    """[ra, dec, brightest mag, faintest mag, letters] for stars that change
    enough to notice. letters: R, RR, V0640 and so on, or '' for a Greek letter."""
    found = []
    for r in votable(path):
        high, low = r["max_mag"], r["min_mag"]
        # Novae, supernovae, dwarf and X-ray novae and flare stars are bright only
        # in rare outbursts: nothing to watch for.
        rare = r["variability_type"].startswith(("N", "SN", "UG", "XN", "UV"))
        if high is None or low is None or r["ra"] is None or rare:
            continue
        if r["min_mag_limit"] == "(":  # the column holds the amplitude
            low += high
        if high > 8 or low - high < 0.4:
            continue
        first = r["name"].split()[0]
        found.append([round(r["ra"], 4), round(r["dec"], 4), round(high, 1), round(low, 1),
                      first if re.match(r"[A-Z]", first) else ""])
    return sorted(found)


NOTICE = """# Star chart data

Made by `scripts/build_chart_data.py`.

## Stars (`*.dat`, `colour/`, `info/`, `names.json`, `faintnames.json`, `spect.json`)

From **AT-HYG v3.2** by David Nash (astronexus),
<https://github.com/astronexus/ATHYG-Database>, licensed under
**CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>). Changes:
stars to magnitude 11 only; positions, magnitudes, B-V colours, distances,
spectral types, names and HD, HIP and Tycho numbers repacked and rounded. These
files are shared under the same licence. AT-HYG draws on
Tycho-2, Hipparcos (Credit: ESA), Gaia DR3 (Credit: ESA/Gaia/DPAC) and others.

## Constellations and Milky Way (`constellations.json`, `milkyway.json`)

From **d3-celestial**, <https://github.com/ofrohn/d3-celestial>, repacked; the
Milky Way outlines are thinned.

## Double stars (`doubles.json`)

From the **Washington Double Star Catalog** maintained at the U.S. Naval
Observatory, copy at <https://www.astro.gsu.edu/wds/>. One pair per system,
brighter star to magnitude 8, companion to magnitude 10.

## Variable stars (`variables.json`)

From the **General Catalogue of Variable Stars** (Samus et al. 2017, Astronomy
Reports 61, 80), copy at NASA's HEASARC, <https://heasarc.gsfc.nasa.gov/>.
Stars to magnitude 8 at their brightest that vary by 0.4 magnitude or more.

"""


def write_json(name, data):
    (OUT / name).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False),
                            encoding="utf-8")


def main(athyg, d3, wds, gcvs):
    OUT.mkdir(parents=True, exist_ok=True)
    stars = list(read_stars(athyg))
    tiles = write_stars(stars)
    write_json("names.json", names(stars))
    write_json("constellations.json", constellations(Path(d3)))
    write_json("milkyway.json", milky_way(Path(d3)))
    write_json("doubles.json", doubles(wds))
    write_json("variables.json", variables(gcvs))
    licence = (Path(d3) / "LICENSE").read_text("utf-8")
    (OUT / "NOTICE.md").write_text(f"{NOTICE}```\n{licence.strip()}\n```\n", encoding="utf-8")
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{len(stars)} stars in {len(tiles)} tiles, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--stars"]:
        found = list(read_stars(sys.argv[2]))
        print(f"{len(found)} stars in {len(write_stars(found))} tiles")
    else:
        main(*sys.argv[1:])
