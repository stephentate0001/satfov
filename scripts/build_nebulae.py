"""Turn the Sharpless and Lynds bright-nebula catalogues into one CSV.

Both come from NASA's HEASARC, which serves them as pipe-separated text:

  https://heasarc.gsfc.nasa.gov/xamin/QueryServlet?table=hiiregion&fields=all&resultmax=10000
  https://heasarc.gsfc.nasa.gov/xamin/QueryServlet?table=lbn&fields=all&resultmax=10000

Save those as raw_hiiregion.txt and raw_lbn.txt, then:

  python scripts/build_nebulae.py <folder with the two files>

It writes satfov/data/nebulae/nebulae.csv. Many of these nebulae are already in
OpenNGC under an NGC or IC number; those rows carry `same_as`, so the catalogue
gains the Sharpless or Lynds name as another way to ask for the object it
already has, instead of a second copy of it.

Needs only the standard library.
"""

import csv
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "satfov" / "data" / "nebulae" / "nebulae.csv"
BOUNDS = ROOT / "web" / "public" / "stars" / "constellations.json"
OPENNGC = ROOT / "satfov" / "data" / "openngc"

# A nebula counts as one the catalogue already has when it sits this close, in
# units of its own radius, and is within this factor of the same size. Sharpless
# and Lynds positions are 1960s work and can be a few arcminutes out.
NEAR = 0.5
NEAREST_ARCMIN = 3.0
SIZE_FACTOR = 4.0


# Popular names in wide use for Sharpless nebulae that have no NGC or IC number
# of their own. Only ones the books and the forums agree on.
POPULAR = {
    "Sh2-101": "Tulip Nebula", "Sh2-129": "Flying Bat Nebula",
    "Sh2-132": "Lion Nebula", "Sh2-157": "Lobster Claw Nebula",
    "Sh2-240": "Spaghetti Nebula", "Sh2-276": "Barnard's Loop",
}


def table(path: Path) -> list[dict]:
    """Read one of HEASARC's pipe-separated files."""
    lines = [l.rstrip("\n") for l in path.open(encoding="utf-8") if l.strip()]
    head = [h.strip() for h in lines[0].split("|")]
    # The file ends with "Number of rows: ..." lines, which carry no separators.
    return [dict(zip(head, [c.strip() for c in l.split("|")]))
            for l in lines[1:] if len(l.split("|")) == len(head)]


def _sex(text: str) -> list[float]:
    return [float(x) for x in text.replace(":", " ").split()]


def hours(text: str) -> float:
    """'17 19 48.5' or '17 36.3' (hours) to degrees."""
    p = _sex(text)
    return 15 * (p[0] + (p[1] if len(p) > 1 else 0) / 60 + (p[2] if len(p) > 2 else 0) / 3600)


def degrees(text: str) -> float:
    """'-39 20 20' or '-32 22' to degrees."""
    sign = -1.0 if text.strip().startswith("-") else 1.0
    p = [abs(v) for v in _sex(text.strip().lstrip("+-"))]
    return sign * (p[0] + (p[1] if len(p) > 1 else 0) / 60 + (p[2] if len(p) > 2 else 0) / 3600)


def number(text: str):
    if text in ("", "null", "NULL"):
        return None
    try:
        return float(text)
    except ValueError:
        return None


def apart(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    """Angle between two places on the sky, in arcminutes."""
    r = math.radians
    cos = (math.sin(r(dec1)) * math.sin(r(dec2))
           + math.cos(r(dec1)) * math.cos(r(dec2)) * math.cos(r(ra1 - ra2)))
    return math.degrees(math.acos(max(-1.0, min(1.0, cos)))) * 60


def constellations():
    """{abbreviation: prepared rings}, from the chart data."""
    bounds = json.loads(BOUNDS.read_text())["bounds"]
    return {abbr: prepare(rings) for abbr, rings in bounds.items()}


def constellation_at(bounds, ra: float, dec: float) -> str:
    """Which constellation a place falls in, by the IAU boundaries."""
    for abbr, ready in bounds.items():
        if inside(ready, ra, dec):
            return abbr
    return ""


STEP = 2.0  # degrees: how finely a boundary's long sides are cut up


def densify(ring):
    """A ring with no long sides.

    The IAU boundaries run along lines of constant right ascension and constant
    declination, so a side is cut up in those coordinates, not along a great
    circle. Without this, one long side of a sprawling constellation such as
    Hydra can fool the winding count below.
    """
    out = []
    for i, (ra1, dec1) in enumerate(ring):
        ra2, dec2 = ring[(i + 1) % len(ring)]
        across = (ra2 - ra1 + 180) % 360 - 180   # the shorter way round
        steps = max(1, math.ceil(max(abs(across), abs(dec2 - dec1)) / STEP))
        for s in range(steps):
            out.append(((ra1 + across * s / steps) % 360, dec1 + (dec2 - dec1) * s / steps))
    return out


def winding(ring, ra: float, dec: float) -> float:
    """How far the bearings to each corner of the ring turn, seen from a place.

    A whole turn either way means the place is on one side of the ring; nearly
    nothing means it is on the other.
    """
    r = math.radians
    lat, lon = r(dec), r(ra)
    sin_lat, cos_lat = math.sin(lat), math.cos(lat)

    def bearing(point):
        lat2, d = r(point[1]), r(point[0]) - lon
        return math.atan2(math.sin(d) * math.cos(lat2),
                          cos_lat * math.sin(lat2) - sin_lat * math.cos(lat2) * math.cos(d))

    turn = 0.0
    was = bearing(ring[-1])
    for point in ring:
        now = bearing(point)
        step = now - was
        # The shorter way round, so a step never counts as nearly a whole turn.
        turn += step - 2 * math.pi * round(step / (2 * math.pi))
        was = now
    return turn


def middle(ring):
    """The place a ring sits around. It need not be inside it."""
    r = math.radians
    x = sum(math.cos(r(d)) * math.cos(r(a)) for a, d in ring) / len(ring)
    y = sum(math.cos(r(d)) * math.sin(r(a)) for a, d in ring) / len(ring)
    z = sum(math.sin(r(d)) for a, d in ring) / len(ring)
    return math.degrees(math.atan2(y, x)) % 360, math.degrees(math.atan2(z, math.hypot(x, y)))


def prepare(rings):
    """Each ring cut up fine, with the place it sits around."""
    return [(fine, middle(fine)) for fine in (densify(ring) for ring in rings)]


def inside(ready, ra: float, dec: float) -> bool:
    """Whether a place falls inside one of a constellation's prepared rings."""
    for fine, (mid_ra, mid_dec) in ready:
        # A ring winds a whole turn around the place opposite it as well as
        # around its own inside, so only the near side of the sky can count.
        if apart(ra, dec, mid_ra, mid_dec) < 90 * 60 and abs(winding(fine, ra, dec)) > math.pi:
            return True
    return False


def openngc():
    """The objects already in the catalogue, and the LBN numbers they answer to."""
    rows, lbn = [], {}
    for name in ("NGC.csv", "addendum.csv"):
        with (OPENNGC / name).open(newline="", encoding="utf-8") as fh:
            for r in csv.DictReader(fh, delimiter=";"):
                if not r["RA"] or not r["Dec"] or r["Type"] in ("Dup", "NonEx"):
                    continue
                size = number(r["MajAx"]) or 0.0
                rows.append((r["Name"], hours(r["RA"]), degrees(r["Dec"]), size))
                for ident in r["Identifiers"].split(","):
                    key = ident.strip().upper().replace(" ", "")
                    if key.startswith("LBN"):
                        lbn[key] = r["Name"]
    return rows, lbn


def already(rows, ra: float, dec: float, size: float) -> str:
    """The catalogue's own name for this nebula, or '' if it does not have it."""
    if not size:
        return ""
    reach = max(NEAREST_ARCMIN, size * NEAR)
    best, best_gap = "", None
    for name, r, d, s in rows:
        if abs(d - dec) * 60 > reach or not s:
            continue
        if not 1 / SIZE_FACTOR < s / size < SIZE_FACTOR:
            continue
        gap = apart(ra, dec, r, d)
        if gap <= reach and (best_gap is None or gap < best_gap):
            best, best_gap = name, gap
    return best


def main(folder: Path) -> None:
    bounds = constellations()
    known, lbn_ids = openngc()
    out = []

    for r in table(folder / "raw_hiiregion.txt"):
        number_ = r["name"].replace("S", "").strip()
        ra, dec = hours(r["ra"]), degrees(r["dec"])
        size = number(r["diameter"]) or 0.0
        out.append(dict(
            name=f"Sh2-{number_}", common=POPULAR.get(f"Sh2-{number_}", ""),
            ra_deg=round(ra, 5), dec_deg=round(dec, 5),
            type="HII", constellation=constellation_at(bounds, ra, dec),
            major_axis_arcmin=size or "", minor_axis_arcmin="",
            # Sharpless brightness class: 1 faintest, 3 brightest.
            bright_class=r["bright"] or "", scale="sharpless",
            same_as=already(known, ra, dec, size)))

    for r in table(folder / "raw_lbn.txt"):
        number_ = r["name"].replace("LBN", "").strip()
        ra, dec = hours(r["ra"]), degrees(r["dec"])
        major = number(r["large_dimension"]) or 0.0
        minor = number(r["small_dimension"]) or 0.0
        same = lbn_ids.get(f"LBN{number_}") or already(known, ra, dec, major)
        out.append(dict(
            name=f"LBN{number_}", common="", ra_deg=round(ra, 5), dec_deg=round(dec, 5),
            type="Neb", constellation=constellation_at(bounds, ra, dec),
            major_axis_arcmin=major or "", minor_axis_arcmin=minor or "",
            # Lynds brightness class: 1 brightest, 6 faintest.
            bright_class=r["brightness"] or "", scale="lynds",
            same_as=same))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(out[0]), delimiter=";")
        writer.writeheader()
        writer.writerows(out)

    same = sum(1 for r in out if r["same_as"])
    sharp = [r for r in out if r["name"].startswith("Sh2-")]
    print(f"{OUT.relative_to(ROOT)}: {len(out)} nebulae "
          f"({len(sharp)} Sharpless, {len(out) - len(sharp)} Lynds); "
          f"{same} are objects the catalogue already has, {len(out) - same} are new")
    missing = [r["name"] for r in out if not r["constellation"]]
    if missing:
        print(f"  no constellation for {len(missing)}: {', '.join(missing[:8])}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
