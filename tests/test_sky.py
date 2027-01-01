"""Checks on the Sky Explorer (web/src/sky*.js and web/public/stars)."""

import json
import math
import random
import subprocess
from datetime import datetime, timezone

import pytest
from skyfield.api import load, wgs84

from .test_static_parity import NODE, ROOT, _usable_node

pytestmark = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def _run(body):
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_sky.mjs")],
                          input=json.dumps(body), capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _vector(ra, dec):
    a, d = math.radians(ra), math.radians(dec)
    return [math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)]


def _apart(a, b):
    """Degrees between two unit vectors."""
    return math.degrees(math.acos(max(-1, min(1, sum(x * y for x, y in zip(a, b))))))


SITES = [dict(lat=44.0, lon=-80.0, alt_m=200), dict(lat=-33.9, lon=18.4, alt_m=0),
         dict(lat=78.2, lon=15.6, alt_m=0), dict(lat=0.0, lon=100.0, alt_m=0)]
MOMENTS = [datetime(1950, 3, 5, 2, tzinfo=timezone.utc), datetime(2000, 1, 1, 12, tzinfo=timezone.utc),
           datetime(2027, 4, 1, 3, tzinfo=timezone.utc), datetime(2027, 10, 20, 23, tzinfo=timezone.utc),
           datetime(2080, 7, 9, 4, tzinfo=timezone.utc)]


@pytest.mark.parametrize("when", MOMENTS)
@pytest.mark.parametrize("site", SITES)
def test_the_sky_agrees_with_skyfield(site, when):
    # Places in the observer's sky, including by the zenith and the horizon.
    wanted = [(alt, az) for alt in (-40, 0, 25, 60, 89.5) for az in (0, 95, 200, 310)]
    place = wgs84.latlon(site["lat"], site["lon"], elevation_m=site["alt_m"])
    # Universal Time for both: before 1972 Skyfield would read UTC with leap seconds
    # that did not yet exist.
    observer = place.at(load.timescale().ut1(when.year, when.month, when.day, when.hour))
    points = []
    for alt, az in wanted:
        ra, dec, _ = observer.from_altaz(alt_degrees=alt, az_degrees=az).radec()
        points.append([ra._degrees, dec.degrees])
    got = _run(dict(frame=dict(where=site, ms=when.timestamp() * 1000, points=points)))
    for (alt, az), point, result in zip(wanted, points, got):
        assert _apart(_vector(az, alt), _vector(result["az"], result["alt"])) < 0.02, (alt, az)
        assert _apart(_vector(*point), _vector(result["back"]["ra"], result["back"]["dec"])) < 1e-5


def _views(rng, count):
    sizes = [dict(w=1400, h=800), dict(w=360, h=560), dict(w=900, h=900)]
    views = [dict(az=0, alt=90, width=200), dict(az=180, alt=-90, width=60), dict(az=359.9, alt=0, width=1)]
    views += [dict(az=rng.uniform(0, 360), alt=rng.uniform(-90, 90), width=math.exp(rng.uniform(0, math.log(180))))
              for _ in range(count)]
    return [(v, sizes[i % len(sizes)]) for i, v in enumerate(views)]


def _spot(rng, size):
    return [rng.uniform(0, size["w"]), rng.uniform(0, size["h"])]


def test_screen_to_sky_and_back():
    rng = random.Random(4)
    asked = [dict(view=v, size=s, points=[_spot(rng, s) for _ in range(20)]) for v, s in _views(rng, 60)]
    for question, answers in zip(asked, _run(dict(screen=asked))):
        for point, answer in zip(question["points"], answers):
            assert answer["back"] == pytest.approx(point, abs=1e-5)
            assert math.hypot(*answer["local"]) == pytest.approx(1)


def test_dragging_keeps_hold_of_the_sky():
    rng = random.Random(5)
    asked = []
    for view, size in _views(rng, 300):
        view = {**view, "alt": max(-40, min(40, view["alt"])), "width": min(view["width"], 90)}
        start = [size["w"] / 2 + rng.uniform(-60, 60), size["h"] / 2 + rng.uniform(-60, 60)]
        end = [start[0] + rng.uniform(-40, 40), start[1] + rng.uniform(-40, 40)]
        asked.append({"view": view, "size": size, "from": start, "to": end})
    answers = _run(dict(drags=asked))
    # Looking well away from the zenith, every drag can be followed exactly.
    for question, answer in zip(asked, answers):
        assert answer["at"] == pytest.approx(question["to"], abs=1e-4), question
        assert -90 <= answer["view"]["alt"] <= 90 and 0 <= answer["view"]["az"] < 360


def test_dragging_near_the_zenith_stays_in_range():
    rng = random.Random(6)
    size = dict(w=1200, h=750)
    asked = [{"view": dict(az=rng.uniform(0, 360), alt=rng.uniform(75, 90), width=100), "size": size,
              "from": _spot(rng, size), "to": _spot(rng, size)} for _ in range(100)]
    for answer in _run(dict(drags=asked)):
        assert -90 <= answer["view"]["alt"] <= 90 and 0 <= answer["view"]["az"] < 360


def test_zooming_holds_the_point_under_the_pointer():
    size = dict(w=1200, h=750)
    asked = [dict(view=dict(az=az, alt=alt, width=80), size=size, at=[800, 300], width=width)
             for az in (0, 130, 275) for alt in (-10, 20, 50) for width in (2, 30, 79, 100)]
    for question, answer in zip(asked, _run(dict(zooms=asked))):
        assert answer["view"]["width"] == pytest.approx(question["width"])
        assert answer["at"] == pytest.approx(question["at"], abs=1e-4)


def test_zoom_stops_at_its_limits():
    size = dict(w=1200, h=750)
    view = dict(az=0, alt=30, width=60)
    near, far = _run(dict(zooms=[dict(view=view, size=size, at=[600, 375], width=w) for w in (0.01, 1000)]))
    assert near["view"]["width"] == 1 and far["view"]["width"] == pytest.approx(far["widest"])


def test_the_whole_horizon_fits_the_whole_sky_view():
    sizes = [dict(w=1600, h=700), dict(w=1200, h=750), dict(w=360, h=560), dict(w=800, h=800)]
    for size, points in zip(sizes, _run(dict(wholeSky=sizes))):
        for x, y in points:
            assert 0 < x < size["w"] and 0 < y < size["h"]
        # Held overhead: north at the top, east on the left.
        north, east = points[0], points[9]
        assert north[1] < size["h"] / 2 and north[0] == pytest.approx(size["w"] / 2)
        assert east[0] < size["w"] / 2 and east[1] == pytest.approx(size["h"] / 2)


def test_without_a_location_north_is_up_and_east_left():
    size = dict(w=1000, h=600)
    for ra, dec in [(83, -5), (10, 41), (250, 70)]:
        got = _run(dict(orientation=dict(ra=ra, dec=dec, size=size)))
        assert got["centre"] == pytest.approx([500, 300], abs=1e-6)
        assert got["north"][1] < got["centre"][1] and got["east"][0] < got["centre"][0]


def test_star_limits():
    widths = [250, 180, 90, 45, 20, 10, 4, 1]
    assert _run(dict(limits=[[w, None] for w in widths])) == pytest.approx([5, 5, 6, 7.5, 9, 10, 11, 11])
    sliding = _run(dict(limits=[[w, None] for w in range(180, 3, -1)]))
    assert all(a <= b for a, b in zip(sliding, sliding[1:]))
    wide, square, phone = _run(dict(limits=[[45, dict(w=1600, h=900)], [45, dict(w=1200, h=1200)],
                                            [45, dict(w=360, h=560)]]))
    assert wide == pytest.approx(7.5) and square < 7.5 and phone < 7.5


# Where the most stars crowd onto the screen: Carina, Cygnus, Sagittarius, Scutum.
CROWDED = [[167, -57], [129, -57], [305, 40], [271, -24], [282.8, -6.3]]


@pytest.mark.parametrize("size", [dict(w=1600, h=1000), dict(w=1000, h=1000), dict(w=1600, h=700)])
def test_no_view_is_crowded_with_stars(size):
    got = _run(dict(counts=dict(size=size, places=CROWDED, widths=[180, 90, 60, 45, 30, 20, 14, 10, 8, 4, 1])))
    worst = max(got, key=lambda c: c["stars"])
    assert 1000 < worst["stars"] <= 2500, worst


def _all_views():
    size = dict(w=1200, h=750)
    return [dict(ra=ra, dec=dec, width=width, size=size)
            for ra, dec in [(0.1, 0), (359.9, 45), (83.8, -5), (37.9, 89), (200, -88)]
            for width in (120, 45, 25, 8, 1)]


def test_the_page_draws_every_star_once():
    got = _run(dict(complete=dict(views=_all_views())))
    assert sum(v["every"] for v in got) > 5000
    assert [v["missed"] for v in got] == [0] * len(got)
    assert [v["twice"] for v in got] == [0] * len(got)


def test_while_tiles_load_the_bright_stars_stay():
    views = [v for v in _all_views() if v["width"] == 8]
    nothing, some = (_run(dict(complete=dict(views=views, loaded=files))) for files in (["mid"], ["mid", "some"]))
    for before, after in zip(nothing, some):
        assert 0 < before["drawn"] <= after["drawn"] <= after["every"] and after["twice"] == 0


def test_the_middle_file_holds_every_star_to_eight():
    got = _run(dict(mid=True))
    assert got["mid"] == got["below"] > 45000 and got["faintest"] == pytest.approx(8, abs=1e-6)


def _ms(*when):
    return datetime(*when, tzinfo=timezone.utc).timestamp() * 1000


def _bodies(where, ms):
    return {b["name"]: b for b in _run(dict(bodies=[dict(where=where, ms=ms)]))[0]}


# Dated events whose geometry is on record.
def test_the_moon_covers_the_sun_at_the_2017_eclipse():
    # Greatest eclipse, near Hopkinsville, Kentucky.
    at = _bodies(dict(lat=36.97, lon=-87.67, alt_m=150), _ms(2017, 8, 21, 18, 25, 30))
    assert _apart(at["Sun"]["at"], at["Moon"]["at"]) < 0.03
    assert at["Moon"]["radius"] > at["Sun"]["radius"] and at["Moon"]["lit"] < 0.001


def test_venus_and_mercury_cross_the_sun():
    venus = _bodies(dict(lat=21.3, lon=-157.8, alt_m=0), _ms(2012, 6, 6, 1, 30))
    assert _apart(venus["Sun"]["at"], venus["Venus"]["at"]) < 0.2 and venus["Venus"]["lit"] < 0.01
    mercury = _bodies(None, _ms(2019, 11, 11, 15, 20))
    assert _apart(mercury["Sun"]["at"], mercury["Mercury"]["at"]) < 0.05


def test_jupiter_meets_saturn_in_2020():
    at = _bodies(None, _ms(2020, 12, 21, 18))
    assert 0.08 < _apart(at["Jupiter"]["at"], at["Saturn"]["at"]) < 0.12


def test_rising_and_setting_come_in_order():
    where = dict(lat=45.0, lon=-75.0, alt_m=100)
    noon, night = _run(dict(riseSet=[dict(where=where, name="Sun", ms=_ms(2027, 1, 1, 17)),
                                     dict(where=where, name="Sun", ms=_ms(2027, 1, 2, 2))]))
    assert [label for label, _ in noon] == ["Sets", "Rises"]
    assert [label for label, _ in night] == ["Rises", "Sets"]


WIDTHS = [180, 90, 80, 45, 30, 15, 7, 3.5, 1]


def test_deep_sky_objects_come_in_with_zoom():
    got = _run(dict(objects=WIDTHS))
    # All of OpenNGC but stars, double stars, novae and "other", plus M40 and
    # M73, plus the Sharpless and Lynds nebulae the catalogue did not have.
    assert got["count"] == 13433
    assert got["messier"] == list(range(1, 111))
    assert got["lost"] == 0
    full = got["full"]
    assert [full[str(w)]["messier"] for w in WIDTHS[2:]] == [110] * 7
    assert 25 < full["180"]["all"] < 70
    assert full["1"]["all"] == full["3.5"]["all"] == got["count"]
    drawn = [full[str(w)]["all"] for w in WIDTHS]
    assert drawn == sorted(drawn)


def test_every_messier_object_has_a_pop_up():
    cards = _run(dict(objects=[]))["cards"]
    assert len(cards) == 110
    by_number = {c["number"]: c for c in cards}
    for card in cards:
        assert card["title"].startswith(f"M{card['number']}") and " in X" in card["kind"]
        assert dict(card["rows"])["Scored by"]
    assert dict(by_number[31]["rows"])["Scored by"] == "Imaging and Visual Targets"
    assert by_number[102]["title"] == "M102 (NGC 5866)"
    # Every Messier object is on the target list, so both pages can score it.
    assert {dict(c["rows"])["Scored by"] for c in cards} == {"Imaging and Visual Targets"}


# Crowded places: Virgo's galaxies, Sagittarius, Orion, the Large Magellanic Cloud.
def test_everything_drawn_can_be_clicked_and_described():
    size = dict(w=1400, h=800)
    asked = [dict(where=None, ms=_ms(2027, 1, 1), size=size, view=dict(az=360 - ra, alt=dec, width=width))
             for ra, dec in [(187, 12), (271, -24), (84, -5), (81, -69)] for width in (100, 40, 12, 5, 2)]
    got = _run(dict(drawn=asked))
    for view, result in zip(asked, got):
        assert result["missed"] == 0, view
        assert len(result["objects"]) <= 200, (view, len(result["objects"]))
        assert all(card["title"] and card["kind"] for card in result["cards"])
    assert sum(len(r["objects"]) for r in got) > 500


def test_the_sun_moon_and_planets_are_drawn():
    where = dict(lat=45.0, lon=-75.0, alt_m=100)
    got = _run(dict(drawn=[dict(where=where, ms=_ms(2027, 1, 2, 2), size=dict(w=1400, h=800),
                                view=dict(az=180, alt=90, width=250))]))[0]
    assert {"Jupiter", "Saturn"} <= set(got["bodies"]) and "Sun" not in got["bodies"]


def test_the_nearest_wins_after_a_start_by_importance():
    mark = lambda kind, key, x, y, r, **more: dict(kind=kind, key=key, x=x, y=y, r=r, strength=1, **more)
    galaxy = mark("object", "galaxy", 400, 300, 120)
    picks = [
        # On a planet, a planet; by a bright star, the star before an object.
        dict(at=[400, 300], stars=[[403, 300, 5]], marks=[mark("body", "Jupiter", 405, 300, 4)]),
        dict(at=[400, 300], stars=[[404, 300, 1]], marks=[mark("object", "cluster", 400, 300, 6)]),
        dict(at=[400, 300], stars=[[406, 300, 8]], marks=[mark("object", "cluster", 400, 300, 6)]),
        # Inside a large symbol: its middle is the object, a star elsewhere on it the star.
        dict(at=[400, 300], stars=[[403, 300, 9]], marks=[galaxy]),
        dict(at=[470, 300], stars=[[473, 300, 9]], marks=[galaxy]),
        dict(at=[470, 300], marks=[galaxy]),
        dict(at=[600, 300], marks=[galaxy]),
        # Nothing hidden by the ground, or too faint on screen to see.
        dict(at=[400, 300], marks=[mark("body", "Moon", 400, 300, 9, hidden=True)]),
        dict(at=[400, 300], marks=[{**mark("object", "faint", 400, 300, 6), "strength": 0.2}]),
        dict(at=[400, 300], stars=[[400, 300, 10.9]]),
    ]
    assert _run(dict(picks=picks)) == ["Jupiter", "star 1", "cluster", "galaxy", "star 9", "galaxy", None, None, None, None]


def test_daylight_hides_the_faint_things():
    light = _run(dict(light=[30, 0, -3, -6, -12, -18, -40]))
    caps = [s["cap"] for s in light]
    assert caps == sorted(caps) and caps[0] == -1 and caps[-1] == 11
    assert [s["dark"] for s in light][:2] == [0, 0] and light[-1]["dark"] == 1
    assert light[-1]["colour"] == "rgb(7, 10, 22)"


def test_which_names_show_at_each_zoom():
    vega = dict(mag=0.0, proper="Vega", bayer="α", flam="3")
    faint = dict(mag=5.5, proper="", bayer="", flam="17")
    asked = [[vega, w] for w in (180, 60, 30, 5)] + [[faint, w] for w in (60, 30, 15, 5)]
    assert _run(dict(starNames=asked)) == ["Vega"] * 4 + ["", "", "", "17"]
    m31, other = dict(messier=31, mag=3.4), dict(messier=None, mag=9.0)
    assert _run(dict(named=[[m31, 60, 1], [m31, 100, 1], [other, 60, 1], [other, 15, 1], [other, 15, 0.6],
                            [other, 3, 0.6]])) == [True, False, False, True, False, True]


def test_star_details_match_their_stars():
    got = _run(dict(details=["Sirius", "Vega", "Betelgeuse", "Polaris", "Deneb"]))
    assert got["wrong"] == []
    sirius, vega, betelgeuse, polaris, deneb = got["found"]
    # Catalogue numbers and distances (parsecs) as published for these stars.
    assert (sirius["hd"], sirius["hip"]) == (48915, 32349) and sirius["parsecs"] == pytest.approx(2.64, abs=0.01)
    assert (vega["hd"], vega["hip"]) == (172167, 91262) and vega["parsecs"] == pytest.approx(7.68, abs=0.05)
    assert (betelgeuse["hd"], betelgeuse["hip"]) == (39801, 27989) and betelgeuse["spectrum"].startswith("M")
    assert (polaris["hd"], polaris["hip"]) == (8890, 11767) and deneb["hip"] == 102098
    assert sirius["spectrum"].startswith("A") and vega["spectrum"].startswith("A0")
    rows = dict(sirius["card"]["rows"])
    assert sirius["card"]["title"] == "Sirius" and rows["Distance"] == "8.6 light years"
    assert dict(betelgeuse["card"]["rows"])["Colour"] in ("Orange", "Red")
