import math
from datetime import datetime, timezone

import numpy as np
import pytest

from satfov.fields import CircleField, RectField, as_field
from satfov.fov import imaging_field
from satfov.geometry import AzElPointing, Observer, RaDecPointing, Times, to_unix

OBS = Observer(43.65, -79.38, 100)
T = Times.from_unix([to_unix(datetime(2026, 12, 25, 3, tzinfo=timezone.utc))])


def radec_dir(ra, dec):
    """ITRF unit vector of a J2000 RA/Dec at time T (via the pointing code)."""
    return RaDecPointing(ra, dec).boresight_itrf(OBS, T)


def azel_dir(az, el):
    return OBS.azel_to_itrf(az, el)[None, :]


def test_radec_axes_point_north_and_east():
    b, up, side = RaDecPointing(83.8, -5.4).frame_axes(OBS, T)
    north = radec_dir(83.8, -5.3)      # 0.1 deg north
    east = radec_dir(83.9, -5.4)       # increasing RA = east
    f = RectField(1.0, 1.0, 0.0)
    x, y, _ = f.project(north, b, up, side)
    assert y[0] > 0 and abs(x[0]) < 1e-3 * abs(y[0]) * 50
    x, y, _ = f.project(east, b, up, side)
    assert x[0] > 0 and abs(y[0]) < abs(x[0]) * 0.05


def test_azel_axes_point_to_zenith_and_increasing_azimuth():
    b, up, side = AzElPointing(135, 40).frame_axes(OBS, T)
    f = RectField(1.0, 1.0, 0.0)
    x, y, _ = f.project(azel_dir(135, 40.2), b, up, side)
    assert y[0] > 0 and abs(x[0]) < 1e-9
    x, y, _ = f.project(azel_dir(135.3, 40), b, up, side)
    assert x[0] > 0


def test_azel_at_zenith_has_valid_axes():
    b, up, side = AzElPointing(0, 90).frame_axes(OBS, T)
    assert np.allclose(np.linalg.norm(up, axis=1), 1)
    assert abs(float(np.dot(up[0], b[0]))) < 1e-9


def test_rectangle_edges_match_fov_formula():
    """A star exactly at the frame edge is on the boundary (h == 0)."""
    cam = imaging_field(6248, 4176, 3.76, 250)
    f = RectField(cam.width_deg, cam.height_deg, 0.0)
    b, up, side = RaDecPointing(10.0, 41.0).frame_axes(OBS, T)
    half_w = math.radians(cam.width_deg / 2)
    for frac, sign in [(0.999, -1), (1.001, 1)]:
        # Point along the width axis at frac * half-width.
        d = math.cos(frac * half_w) * b + math.sin(frac * half_w) * side
        assert np.sign(f.h(d, b, up, side)[0]) == sign


def test_rotation_by_90_swaps_width_and_height():
    b, up, side = RaDecPointing(200.0, 20.0).frame_axes(OBS, T)
    rng = np.random.default_rng(1)
    pts = b + 0.05 * rng.normal(size=(500, 3))
    pts /= np.linalg.norm(pts, axis=1, keepdims=True)
    B, U, S = (np.repeat(v, 500, axis=0) for v in (b, up, side))
    a = RectField(3.0, 1.0, 0.0).h(pts, B, U, S) < 0
    c = RectField(1.0, 3.0, 90.0).h(pts, B, U, S) < 0
    assert (a == c).all() and a.any() and (~a).any()


def test_rectangle_inside_circumscribed_circle():
    f = RectField(2.0, 1.0, 30.0)
    b, up, side = RaDecPointing(50.0, 41.0).frame_axes(OBS, T)
    rng = np.random.default_rng(2)
    pts = b + 0.03 * rng.normal(size=(2000, 3))
    pts /= np.linalg.norm(pts, axis=1, keepdims=True)
    B, U, S = (np.repeat(v, 2000, axis=0) for v in (b, up, side))
    inside = f.h(pts, B, U, S) < 0
    in_circle = CircleField(f.coarse_radius_deg()).h(pts, B, U, S) <= 1e-9
    assert inside.any() and (in_circle[inside]).all()


def test_as_field():
    assert as_field(2) == CircleField(2.0)
    r = RectField(1, 1)
    assert as_field(r) is r
    with pytest.raises(ValueError):
        CircleField(0)
