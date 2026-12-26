from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from satfov.__main__ import main
from satfov.geometry import AzElPointing, Observer, Times, to_unix
from satfov.search import find_crossings
from satfov.sun import AU_KM, is_sunlit, sun_elevation_deg

from .conftest import DATA

LONDON = (51.5, -0.1, 30.0)


# Reference elevations from Skyfield with the JPL DE421 ephemeris.
@pytest.mark.parametrize("hour,expected", [(0, -61.900), (8, -1.480), (12, 15.112), (17, -9.288)])
def test_sun_elevation(day_start, hour, expected):
    T = Times.from_unix(to_unix(day_start) + hour * 3600)
    assert sun_elevation_deg(Observer(*LONDON), T)[0] == pytest.approx(expected, abs=0.01)


def test_earth_shadow():
    sun = np.tile([AU_KM, 0.0, 0.0], (4, 1))
    r = np.array([[7000.0, 0, 0],      # day side
                  [-7000.0, 0, 0],     # directly behind the Earth
                  [-7000.0, 6500, 0],  # night side, clear of the shadow
                  [-7000.0, 6000, 0]])
    assert is_sunlit(r, sun).tolist() == [True, False, True, False]


def test_crossings_report_light(stations, day_start):
    res = find_crossings(stations, Observer(*LONDON), AzElPointing(0, 90), 89.0,
                         day_start, day_start + timedelta(days=1))
    assert all(0 <= c.sunlit_fraction <= 1 for c in res.crossings)
    # A day of passes includes both lit and shadowed ones.
    assert any(c.sunlit for c in res.crossings)
    assert any(not c.sunlit for c in res.crossings)
    # Low orbits above the horizon in daylight are always lit.
    day = [c for c in res.crossings if c.sun_el_deg > 0]
    assert day and all(c.sunlit_fraction == 1 for c in day)
    assert not any(c.sunlit_in_dark_sky(-12) for c in day)


def test_cli_shows_light(tmp_path, capsys):
    out = tmp_path / "x.csv"
    args = ["--lat", "51.5", "--lon", "-0.1", "--az", "0", "--el", "90", "--radius", "60",
            "--start", "2026-12-25T00:00", "--hours", "7",
            "--omm", str(DATA / "stations.json"), "--csv", str(out)]
    assert main(args) == 0
    assert "sunlit with the Sun at or below -12°" in capsys.readouterr().out
    assert out.read_text().splitlines()[0].endswith("sunlit_fraction,sun_el_deg")
