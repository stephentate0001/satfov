"""Checks on the star charts (web/src/chart*.js and web/public/stars)."""

import base64
import json
import math
import random
import re
import subprocess
import zlib
from datetime import datetime, timezone

import numpy as np
import pytest
from skyfield.api import load, wgs84

from satfov import targets

from .test_static_parity import NODE, ROOT, _usable_node

pytestmark = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def _run(body):
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_charts.mjs")],
                          input=json.dumps(body), capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


# Published J2000 positions and V magnitudes.
BRIGHT = {"Sirius": (101.2872, -16.7161, -1.44), "Vega": (279.2347, 38.7837, 0.03),
          "Polaris": (37.9546, 89.2641, 1.97)}


def _circles():
    rng = random.Random(1)
    awkward = [(0, 0, 9.5), (359.9, 40, 9.5), (0.1, -40, 3), (37.9, 89.3, 9.5), (200, -88, 2),
               (180, 80.5, 9.5), (90, 79, 11)]
    return awkward + [(rng.uniform(0, 360), math.degrees(math.asin(rng.uniform(-1, 1))),
                       rng.uniform(0.5, 30)) for _ in range(40)]


@pytest.fixture(scope="module")
def data():
    return _run(dict(find=[s[:2] for s in BRIGHT.values()], circles=_circles()))


def test_every_star_is_there(data):
    assert data["said"] == data["total"] == 869692
    # 44,939 to magnitude 8 in the source. Storing steps of 0.05 rounds those up to
    # 8.025 down to 8, about 2.5% more.
    assert data["to8"] == pytest.approx(44939, rel=0.03)


def test_bright_stars_are_where_published(data):
    for (name, (_, _, mag)), found in zip(BRIGHT.items(), data["found"]):
        assert found == pytest.approx(mag, abs=0.03), name


def test_no_star_is_missed_by_the_tiles(data):
    assert sum(c["inside"] for c in data["circles"]) > 100_000
    assert [c["missed"] for c in data["circles"]] == [0] * len(data["circles"])


def _vector(ra, dec):
    a, d = math.radians(ra), math.radians(dec)
    return np.array([math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)])


@pytest.mark.parametrize("ra0, dec0", [(283.4, 33.0), (0.2, -5.0), (37.9, 88.0), (120.0, -75.0)])
def test_projection_keeps_distance_and_bearing(ra0, dec0):
    rng = random.Random(2)
    points = [(ra0 + rng.uniform(-9, 9) / max(0.1, math.cos(math.radians(dec0))),
               max(-89.9, min(89.9, dec0 + rng.uniform(-9, 9)))) for _ in range(30)]
    got = _run(dict(project=dict(centre=dict(ra=ra0, dec=dec0, scale=15, cx=100, cy=120), points=points)))
    centre = _vector(ra0, dec0)
    a, d = math.radians(ra0), math.radians(dec0)
    east = np.array([-math.sin(a), math.cos(a), 0])
    north = np.array([-math.sin(d) * math.cos(a), -math.sin(d) * math.sin(a), math.cos(d)])
    for (ra, dec), result in zip(points, got):
        v = _vector(ra, dec)
        distance = math.degrees(2 * math.tan(math.acos(min(1, v @ centre)) / 2)) * 15
        bearing = math.atan2(v @ east, v @ north)
        # East is left, and y grows down the page.
        assert result["xy"] == pytest.approx([100 - distance * math.sin(bearing),
                                              120 - distance * math.cos(bearing)], abs=1e-6)
        assert _vector(*result["back"]) == pytest.approx(v, abs=1e-9)


def test_constellations_agree_with_the_catalogue():
    index, _ = targets._catalog()
    messier = [t for t in {t.name: t for t in index.values()}.values() if t.messier]
    got = _run(dict(constellations=[[t.ra_deg, t.dec_deg] for t in messier]))
    # OpenNGC splits Serpens into its two parts, Se1 and Se2.
    wanted = ["Ser" if t.constellation in ("Se1", "Se2") else t.constellation for t in messier]
    wrong = [(t.name, w, g) for t, w, g in zip(messier, wanted, got) if w != g]
    assert len(messier) > 100 and not wrong


def test_labels_never_overlap():
    rng = random.Random(3)
    wanted = [dict(x=rng.uniform(0, 60), y=rng.uniform(0, 60), gap=1, size=3, text=f"NGC {i}", priority=i)
              for i in range(200)]
    placed = _run(dict(labels=wanted, taken=[[20, 20, 40, 40]], frame=[0, 0, 60, 60]))
    boxes = [p["box"] for p in placed] + [[20, 20, 40, 40]]
    assert 10 < len(placed) < 200 and placed[0]["priority"] == 0
    for i, a in enumerate(boxes):
        assert 0 <= a[0] and 0 <= a[1] and a[2] <= 60 and a[3] <= 60
        for b in boxes[i + 1:]:
            assert not (a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3])


def test_a_companion_under_a_bright_star_is_not_drawn():
    dots = [dict(at=[10, 10], r=1.5), dict(at=[10.2, 10], r=0.5), dict(at=[12, 10], r=0.5)]
    assert [d["at"] for d in _run(dict(dots=dots))] == [[10, 10], [12, 10]]


def test_the_bright_file_holds_every_bright_star(data):
    assert data["bright"] == data["toBright"] > 4000


# A site, and an evening in each half of the year.
WHERE = dict(lat=44.39, lon=-79.69, alt_m=250)
NIGHTS = [datetime(2026, 9, 2, 3, tzinfo=timezone.utc), datetime(2027, 1, 1, tzinfo=timezone.utc)]


@pytest.mark.parametrize("when", NIGHTS)
def test_heights_and_directions_agree_with_skyfield(when):
    points = [(alt, az) for alt in (0, 30, 75, 90) for az in (0, 70, 180, 290)]
    got = _run(dict(sky=dict(where=WHERE, ms=when.timestamp() * 1000, points=points)))
    place = wgs84.latlon(WHERE["lat"], WHERE["lon"], elevation_m=WHERE["alt_m"])
    observer = place.at(load.timescale().from_datetime(when))
    for (alt, az), result in zip(points, got):
        ra, dec, _ = observer.from_altaz(alt_degrees=alt, az_degrees=az).radec()
        apart = math.degrees(math.acos(min(1, _vector(ra._degrees, dec.degrees) @ _vector(result["ra"], result["dec"]))))
        assert apart < 0.02, (alt, az)
        assert result["back"]["alt"] == pytest.approx(alt, abs=1e-5)
        if alt < 90:
            assert (result["back"]["az"] - az + 180) % 360 - 180 == pytest.approx(0, abs=1e-5)


SETUP = dict(finderType="raci", finderField=6, telescopeView="reflector")
FRAME = dict(width_deg=2.0, height_deg=1.3)


def _views(setup=None, use="visual", where=WHERE):
    got = _run(dict(views=dict(where=where, ms=NIGHTS[0].timestamp() * 1000, target=[283.4, 33.0],
                               setup={**SETUP, **(setup or {})}, use=use, frame=FRAME)))
    return {view["id"]: view for view in got}


def _clockwise(view):
    """Which way east lies from north on the page: negative is the way the sky looks."""
    (nx, ny), (ex, ey) = view["north"], view["east"]
    return nx * ey - ny * ex


def _up(point):
    return point[1] < 0 and abs(point[0]) < 1e-2 * abs(point[1])


def _down(point):
    return point[1] > 0 and abs(point[0]) < 1e-2 * abs(point[1])


def test_the_charts_turn_with_the_finder_and_telescope():
    views = _views()
    assert list(views) == ["wide", "finder", "eyepiece"]
    # Zenith up by eye and in a correct-image finder, upside down in a reflector.
    assert _up(views["wide"]["zenith"]) and _up(views["finder"]["zenith"]) and _down(views["eyepiece"]["zenith"])
    assert all(_clockwise(v) < 0 for v in views.values())
    assert _down(_views(dict(finderType="straight"))["finder"]["zenith"])
    mirrored = _views(dict(telescopeView="diagonal"))
    assert _up(mirrored["eyepiece"]["zenith"]) and _clockwise(mirrored["eyepiece"]) > 0
    assert _clockwise(mirrored["finder"]) < 0


def test_without_a_location_north_is_up():
    views = _views(where=None, setup=dict(telescopeView="upright"))
    for view in views.values():
        assert _up(view["north"]) and view["east"][0] < 0


def test_the_camera_chart_has_north_up_and_holds_the_frame():
    camera = _views(use="imaging")["camera"]
    assert _up(camera["north"]) and camera["width"] == 3.0 and camera["limit"] == 11


@pytest.mark.parametrize("angle", [0, 90, 215])
def test_frame_corners(angle):
    centre = _vector(120, 40)
    corners = [_vector(*c) for c in _run(dict(corners=[120, 40, 2.0, 1.0, angle]))]
    for i, side in enumerate([2.0, 1.0, 2.0, 1.0]):
        a, b = corners[i], corners[(i + 1) % 4]
        assert math.degrees(math.acos(a @ b)) == pytest.approx(side, abs=0.001)
    # The middle of the top edge lies at the given position angle from the centre.
    top = corners[0] + corners[1]
    a, d = math.radians(120), math.radians(40)
    east = np.array([-math.sin(a), math.cos(a), 0])
    north = np.array([-math.sin(d) * math.cos(a), -math.sin(d) * math.sin(a), math.cos(d)])
    top = top - (top @ centre) * centre
    off = math.degrees(math.atan2(top @ east, top @ north)) - angle
    assert (off + 180) % 360 - 180 == pytest.approx(0, abs=0.01)


def test_the_milky_way_is_shaded_the_same_from_every_chart():
    rng = random.Random(4)
    # In it: Cygnus, Cassiopeia, the centre, Sagitta. Out of it: both galactic
    # poles, the Square of Pegasus and the bowl of the Plough.
    known = [(305.0, 40.0), (15.0, 62.0), (266.4, -28.9), (298.0, 18.0),
             (192.9, 27.1), (12.9, -27.1), (355.0, 22.0), (170.0, 55.0)]
    points = known + [(rng.uniform(0, 360), math.degrees(math.asin(rng.uniform(-1, 1)))) for _ in range(300)]
    # Each known point's own neighbourhood, and places where it is on the far side.
    centres = known + [((ra + 180) % 360, -dec) for ra, dec in known] + points[8:40]
    got = _run(dict(region=dict(centres=centres, points=points, reach=45)))
    answers = [{row[i] for row in got if row[i] is not None} for i in range(len(points))]
    assert [a for a in answers[:8]] == [{True}] * 4 + [{False}] * 4
    disputed = [points[i] for i, a in enumerate(answers) if len(a) > 1]
    # Points right on an outline may fall either way as the projection bends it.
    assert len(disputed) <= 3, disputed


def test_star_hops_start_bright_and_take_short_steps():
    index, _ = targets._catalog()
    messier = [t for t in {t.name: t for t in index.values()}.values() if t.messier]
    field = 6.0
    got = _run(dict(hops=dict(field=field, targets=[[t.ra_deg, t.dec_deg] for t in messier])))
    for t, route in zip(messier, got):
        if not route:
            continue
        assert route[0]["mag"] <= 5 and all(s["mag"] <= 7.5 for s in route), t.name
        stops = [_vector(s["ra"], s["dec"]) for s in route] + [_vector(t.ra_deg, t.dec_deg)]
        for a, b in zip(stops, stops[1:]):
            assert math.degrees(math.acos(min(1, a @ b))) <= 0.4 * field + 1e-6, t.name
    # Some Messier objects are far from any naked-eye star, but most are not.
    assert sum(map(bool, got)) > 0.75 * len(messier), sum(map(bool, got))


@pytest.mark.parametrize("paper, size", [("letter", (612.0, 792.0)), ("a4", (595.28, 841.89))])
def test_the_downloaded_pdf_is_well_formed(paper, size):
    page = dict(width=30, height=40, widthMm=190, heightMm=250)
    pdf = base64.b64decode(_run(dict(pdf=dict(paper=paper, pages=[page] * 3))))
    assert pdf.startswith(b"%PDF-1.5") and pdf.endswith(b"%%EOF\n")
    # The table at the end says where every object starts.
    table = int(re.search(rb"startxref\n(\d+)", pdf).group(1))
    offsets = [int(x) for x in re.findall(rb"(\d{10}) 00000 n", pdf[table:])]
    assert pdf[table:].startswith(b"xref\n0 12\n") and len(offsets) == 11
    for number, at in enumerate(offsets, 1):
        assert pdf[at:].startswith(f"{number} 0 obj".encode()), number
    assert len(re.findall(rb"/Type /Page\b(?!s)", pdf)) == 3
    boxes = re.findall(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", pdf)
    assert [(float(a), float(b)) for a, b in boxes] == [size] * 3
    # Each image holds the pixels it says it does.
    for match in re.finditer(rb"/FlateDecode /Length (\d+) >>\nstream\n", pdf):
        stream = pdf[match.end():match.end() + int(match.group(1))]
        assert len(zlib.decompress(stream)) == 30 * 40 * 3
