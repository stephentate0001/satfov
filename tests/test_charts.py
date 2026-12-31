"""Checks on the star charts (web/src/chart*.js and web/public/stars)."""

import json
import math
import random
import subprocess

import numpy as np
import pytest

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
