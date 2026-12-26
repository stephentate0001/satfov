from datetime import timedelta

import numpy as np
import pytest
from skyfield.api import EarthSatellite, wgs84
from sgp4.api import SatrecArray

from satfov.geometry import (
    AzElPointing, Observer, RaDecPointing, Times, teme_to_itrf, timescale, to_unix,
)
from satfov.search import find_crossings

LONDON = (51.5, -0.1, 30.0)


def test_look_angles_match_skyfield(stations, day_start):
    obs = Observer(*LONDON)
    T = Times.from_unix(to_unix(day_start) + np.arange(0, 86400, 300.0))
    _, r, _ = stations.array.sgp4(T.jd_whole, T.jd_frac)
    az, el, rng = obs.look_angles(teme_to_itrf(r[0], T.gmst_rad()))
    sat = EarthSatellite.from_satrec(stations.satrecs[0], timescale())
    alt2, az2, d2 = (sat - wgs84.latlon(*LONDON)).at(T.sf).altaz()
    assert np.allclose(el, alt2.degrees, atol=1e-6)
    assert np.allclose(rng, d2.km, atol=1e-4)


def test_zenith_cap_matches_skyfield_rise_set(stations, day_start):
    """A 60 deg field at the zenith is exactly 'elevation above 30 deg'."""
    obs = Observer(*LONDON)
    end = day_start + timedelta(days=1)
    res = find_crossings(stations, obs, AzElPointing(0, 90), 60.0, day_start, end)
    ts = timescale()
    i = 0  # ISS
    sat = EarthSatellite.from_satrec(stations.satrecs[i], ts)
    t, ev = sat.find_events(wgs84.latlon(*LONDON), ts.from_datetime(day_start),
                            ts.from_datetime(end), altitude_degrees=30.0)
    rises = [tt.utc_datetime() for tt, e in zip(t, ev) if e == 0]
    sets = [tt.utc_datetime() for tt, e in zip(t, ev) if e == 2]
    mine = [c for c in res.crossings if c.norad_id == stations.norad_ids[i]]
    assert len(mine) == len(rises) == len(sets)
    for c, r, s in zip(mine, rises, sets):
        assert abs((c.entry - r).total_seconds()) < 0.5
        assert abs((c.exit - s).total_seconds()) < 0.5


def _brute_force(catalog, obs, pointing, radius, start, end, dt=0.1):
    """Dense direct scan; returns {norad_id: [(entry, exit), ...]}."""
    arr = SatrecArray(catalog.satrecs)
    out = {}
    t0 = to_unix(start)
    total = to_unix(end) - t0
    chunk = 3600.0
    for c0 in np.arange(0, total, chunk):
        T = Times.from_unix(t0 + np.arange(c0, min(c0 + chunk, total), dt))
        e, r, _ = arr.sgp4(T.jd_whole, T.jd_frac)
        rel = teme_to_itrf(r, T.gmst_rad()) - obs.position_itrf
        b = pointing.boresight_itrf(obs, T)
        cosang = np.einsum("nmk,mk->nm", rel, b) / np.linalg.norm(rel, axis=-1)
        up = np.einsum("nmk,k->nm", rel, obs.enu[2])
        inside = (cosang >= np.cos(np.radians(radius))) & (up > 0) & (e == 0)
        for s in np.flatnonzero(inside.any(axis=1)):
            row = np.r_[False, inside[s], False].astype(int)
            d = np.diff(row)
            for a, b_ in zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1) - 1):
                out.setdefault(int(catalog.norad_ids[s]), []).append(
                    (T.unix[a], T.unix[b_]))
    return out


def _compare(res, brute, dt=0.1):
    mine = {}
    for c in res.crossings:
        mine.setdefault(c.norad_id, []).append(
            (to_unix(c.entry), to_unix(c.exit)))
    # Every brute-force crossing is found, with matching times.
    # Brute-force runs touching a chunk boundary may be split, so match by overlap.
    for nid, spans in brute.items():
        for a, b in spans:
            assert any(m0 - dt <= a and b <= m1 + dt for m0, m1 in mine.get(nid, [])), \
                (nid, a, b)
    # Anything we found that brute force missed must be shorter than its step.
    for nid, spans in mine.items():
        for m0, m1 in spans:
            hit = any(a <= m1 + dt and b >= m0 - dt for a, b in brute.get(nid, []))
            assert hit or (m1 - m0) < 2 * dt, (nid, m0, m1)
    return sum(len(v) for v in brute.values())


HOUSTON = (29.8, -95.4, 15.0)


@pytest.mark.parametrize("site,az,el,radius", [
    (HOUSTON, 0.0, 35.0, 5.0),     # field straddles azimuth 0/360
    (HOUSTON, 359.5, 15.0, 5.0),
    (HOUSTON, 0.5, 15.0, 1.0),     # narrow field
    (LONDON, 200.0, 35.0, 3.0),
])
def test_narrow_altaz_field_matches_brute_force(stations, day_start, site, az, el, radius):
    obs = Observer(*site)
    pointing = AzElPointing(az, el)
    end = day_start + timedelta(hours=24)
    res = find_crossings(stations, obs, pointing, radius, day_start, end)
    assert res.total_crossings > 0
    n = _compare(res, _brute_force(stations, obs, pointing, radius, day_start, end))
    assert abs(n - res.total_crossings) <= 1


def test_radec_field_matches_brute_force(stations, day_start):
    obs = Observer(*LONDON)
    # Pick the RA/Dec the ISS passes through, so there is at least one crossing.
    first = find_crossings(stations.subset([0]), obs, AzElPointing(0, 90), 60.0,
                           day_start, day_start + timedelta(days=1)).crossings[0]
    t = timescale().from_datetime(first.entry + (first.exit - first.entry) / 2)
    sat = EarthSatellite.from_satrec(stations.satrecs[0], timescale())
    ra, dec, _ = (sat - wgs84.latlon(*LONDON)).at(t).radec()
    pointing = RaDecPointing(ra._degrees, dec.degrees)
    end = day_start + timedelta(hours=12)
    res = find_crossings(stations, obs, pointing, 2.0, day_start, end)
    assert stations.norad_ids[0] in {c.norad_id for c in res.crossings}
    _compare(res, _brute_force(stations, obs, pointing, 2.0, day_start, end))


def test_window_starting_mid_crossing_is_clipped(stations, day_start):
    obs = Observer(*LONDON)
    full = find_crossings(stations.subset([0]), obs, AzElPointing(0, 90), 60.0,
                          day_start, day_start + timedelta(days=1)).crossings[0]
    mid = full.entry + (full.exit - full.entry) / 2
    res = find_crossings(stations.subset([0]), obs, AzElPointing(0, 90), 60.0,
                         mid, mid + timedelta(hours=1))
    c = res.crossings[0]
    assert c.entry_clipped and c.entry == mid
    assert abs((c.exit - full.exit).total_seconds()) < 0.01


def test_invalid_inputs(stations, day_start):
    obs = Observer(*LONDON)
    with pytest.raises(ValueError):
        find_crossings(stations, obs, AzElPointing(0, 90), 95.0, day_start,
                       day_start + timedelta(hours=1))
    with pytest.raises(ValueError):
        find_crossings(stations, obs, AzElPointing(0, 90), 5.0, day_start, day_start)


# --- Rectangular (camera) fields -------------------------------------------

from satfov.fields import RectField  # noqa: E402


def _brute_force_field(catalog, obs, pointing, field, start, end, dt=0.1):
    """Dense scan using the field's own inside test."""
    arr = SatrecArray(catalog.satrecs)
    out = {}
    t0 = to_unix(start)
    total = to_unix(end) - t0
    for c0 in np.arange(0, total, 1800.0):
        T = Times.from_unix(t0 + np.arange(c0, min(c0 + 1800.0, total), dt))
        e, r, _ = arr.sgp4(T.jd_whole, T.jd_frac)
        rel = teme_to_itrf(r, T.gmst_rad()) - obs.position_itrf
        d = rel / np.linalg.norm(rel, axis=-1, keepdims=True)
        b, up, side = pointing.frame_axes(obs, T)
        upv = np.einsum("nmk,k->nm", rel, obs.enu[2])
        for s in range(len(catalog)):
            inside = (field.h(d[s], b, up, side) < 0) & (upv[s] > 0) & (e[s] == 0)
            if not inside.any():
                continue
            row = np.diff(np.r_[False, inside, False].astype(int))
            for a, b_ in zip(np.flatnonzero(row == 1), np.flatnonzero(row == -1) - 1):
                out.setdefault(int(catalog.norad_ids[s]), []).append((T.unix[a], T.unix[b_]))
    return out


@pytest.mark.parametrize("field", [
    RectField(20.0, 8.0, 0.0),
    RectField(20.0, 8.0, 37.0),
    RectField(3.0, 1.0, 120.0),
])
def test_rectangle_altaz_matches_brute_force(stations, day_start, field):
    obs = Observer(*HOUSTON)
    pointing = AzElPointing(0.0, 35.0)
    end = day_start + timedelta(hours=24)
    res = find_crossings(stations, obs, pointing, field, day_start, end)
    brute = _brute_force_field(stations, obs, pointing, field, day_start, end)
    assert res.total_crossings > 0 or not brute
    n = _compare(res, brute)
    assert abs(n - res.total_crossings) <= 1


def test_rectangle_radec_matches_brute_force(stations, day_start):
    obs = Observer(*LONDON)
    first = find_crossings(stations.subset([0]), obs, AzElPointing(0, 90), 60.0,
                           day_start, day_start + timedelta(days=1)).crossings[0]
    t = timescale().from_datetime(first.entry + (first.exit - first.entry) / 2)
    sat = EarthSatellite.from_satrec(stations.satrecs[0], timescale())
    ra, dec, _ = (sat - wgs84.latlon(*LONDON)).at(t).radec()
    pointing = RaDecPointing(ra._degrees, dec.degrees)
    field = RectField(6.0, 2.0, 60.0)
    end = day_start + timedelta(hours=12)
    res = find_crossings(stations, obs, pointing, field, day_start, end)
    assert stations.norad_ids[0] in {c.norad_id for c in res.crossings}
    _compare(res, _brute_force_field(stations, obs, pointing, field, day_start, end))


def test_rectangle_is_subset_of_circumscribed_circle(stations, day_start):
    obs = Observer(*HOUSTON)
    pointing = AzElPointing(0.0, 35.0)
    end = day_start + timedelta(hours=24)
    for angle in (0.0, 37.0):
        rect = RectField(20.0, 8.0, angle)
        r = find_crossings(stations, obs, pointing, rect, day_start, end)
        c = find_crossings(stations, obs, pointing, rect.coarse_radius_deg(), day_start, end)
        # Every moment inside the rectangle is also inside the circle.
        for x in r.crossings:
            assert any(y.norad_id == x.norad_id
                       and y.entry <= x.entry + timedelta(milliseconds=5)
                       and x.exit <= y.exit + timedelta(milliseconds=5)
                       for y in c.crossings), x
        assert r.total_crossings <= c.total_crossings
    # Unrotated, this frame misses passes the circle catches.
    r0 = find_crossings(stations, obs, pointing, RectField(20.0, 8.0, 0.0), day_start, end)
    assert r0.total_crossings < c.total_crossings
