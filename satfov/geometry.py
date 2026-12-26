"""Time handling, reference frames, observer and pointing geometry.

All internal times are float UNIX seconds (UTC). Positions are in km in the
Earth-fixed ITRF frame, where the observer and an alt-az pointing are fixed.

SGP4 output (TEME) is rotated to ITRF with GMST 1982 evaluated at UT1, the
same convention Skyfield and Vallado use. Polar motion (~10 m) is ignored.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np
from skyfield.api import load, wgs84
from skyfield.framelib import itrs
from skyfield.sgp4lib import theta_GMST1982

UNIX_EPOCH_JD = 2440587.5
DAY_S = 86400.0
EARTH_ROTATION_RAD_S = 7.2921150e-5

_ts = None


def timescale():
    global _ts
    if _ts is None:
        _ts = load.timescale()
    return _ts


def to_unix(dt: datetime) -> float:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def from_unix(seconds: float) -> datetime:
    return datetime.fromtimestamp(float(seconds), tz=timezone.utc)


@dataclass
class Times:
    """A batch of instants in the forms SGP4 and Skyfield need."""

    unix: np.ndarray       # (m,) UTC seconds
    jd_whole: np.ndarray   # (m,) UTC Julian date, split for SGP4 precision
    jd_frac: np.ndarray
    sf: object             # skyfield Time, shape (m,)

    @classmethod
    def from_unix(cls, unix) -> "Times":
        unix = np.atleast_1d(np.asarray(unix, dtype=float))
        days = np.floor(unix / DAY_S)
        jd_whole = UNIX_EPOCH_JD + days
        jd_frac = (unix - days * DAY_S) / DAY_S
        # Anchor on the first instant's calendar minute so Skyfield applies
        # the leap-second count for that date (not for 1970).
        base = datetime.fromtimestamp(np.floor(unix[0] / 60.0) * 60.0, tz=timezone.utc)
        sf = timescale().utc(
            base.year, base.month, base.day, base.hour, base.minute,
            unix - base.timestamp(),
        )
        return cls(unix, jd_whole, jd_frac, sf)

    def gmst_rad(self) -> np.ndarray:
        theta, _ = theta_GMST1982(self.sf.whole, self.sf.ut1_fraction)
        return np.atleast_1d(theta)


def teme_to_itrf(r_teme: np.ndarray, theta: np.ndarray) -> np.ndarray:
    """Rotate TEME positions (..., m, 3) to ITRF using GMST angles (m,)."""
    c, s = np.cos(theta), np.sin(theta)
    x, y, z = r_teme[..., 0], r_teme[..., 1], r_teme[..., 2]
    return np.stack((c * x + s * y, -s * x + c * y, z), axis=-1)


@dataclass
class Observer:
    lat_deg: float
    lon_deg: float
    elevation_m: float = 0.0

    def __post_init__(self):
        self.position_itrf = np.asarray(
            wgs84.latlon(self.lat_deg, self.lon_deg, self.elevation_m).itrs_xyz.km
        )
        phi, lam = np.radians(self.lat_deg), np.radians(self.lon_deg)
        east = np.array([-np.sin(lam), np.cos(lam), 0.0])
        north = np.array(
            [-np.sin(phi) * np.cos(lam), -np.sin(phi) * np.sin(lam), np.cos(phi)]
        )
        up = np.array([np.cos(phi) * np.cos(lam), np.cos(phi) * np.sin(lam), np.sin(phi)])
        self.enu = np.stack((east, north, up))  # rows: E, N, U in ITRF

    def azel_to_itrf(self, az_deg: float, el_deg: float) -> np.ndarray:
        az, el = np.radians(az_deg), np.radians(el_deg)
        local = np.array([np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el)])
        return local @ self.enu

    def look_angles(self, r_itrf: np.ndarray):
        """Return (az_deg, el_deg, range_km) for ITRF positions (..., 3)."""
        rel = r_itrf - self.position_itrf
        e, n, u = (rel @ self.enu.T)[..., 0], (rel @ self.enu.T)[..., 1], (rel @ self.enu.T)[..., 2]
        rng = np.sqrt(e * e + n * n + u * u)
        az = np.degrees(np.arctan2(e, n)) % 360.0
        el = np.degrees(np.arcsin(np.clip(u / rng, -1.0, 1.0)))
        return az, el, rng


class Pointing:
    """Where the field of view is centred."""

    tracks_sky = False

    def boresight_itrf(self, observer: Observer, times: Times) -> np.ndarray:
        """Unit vectors, shape (m, 3)."""
        raise NotImplementedError

    def frame_axes(self, observer: Observer, times: Times):
        """(b, up, side) unit vectors in ITRF, each (m, 3).

        b is the boresight; up and side are the reference directions on
        the sky used to orient a camera frame (see satfov.fields).
        """
        raise NotImplementedError


def _unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _tangent_up(b: np.ndarray, toward: np.ndarray) -> np.ndarray:
    """Direction from b towards `toward`, projected onto the sky at b."""
    return _unit(toward - np.einsum("mk,mk->m", toward, b)[:, None] * b)


@dataclass
class AzElPointing(Pointing):
    """Fixed to the ground, e.g. a camera on a tripod."""

    az_deg: float
    el_deg: float
    tracks_sky = False

    def boresight_itrf(self, observer, times):
        b = observer.azel_to_itrf(self.az_deg, self.el_deg)
        return np.broadcast_to(b, (len(times.unix), 3))

    def frame_axes(self, observer, times):
        m = len(times.unix)
        b = np.broadcast_to(observer.azel_to_itrf(self.az_deg, self.el_deg), (m, 3)).copy()
        if self.el_deg > 89.999:
            # At the zenith "towards the zenith" is undefined; use the
            # direction the azimuth points to instead.
            up = np.broadcast_to(observer.azel_to_itrf(self.az_deg, 0.0), (m, 3)).copy()
        else:
            zen = np.broadcast_to(observer.enu[2], (m, 3))
            up = _tangent_up(b, zen)
        side = np.cross(b, up)          # towards increasing azimuth
        return b, up, side


@dataclass
class RaDecPointing(Pointing):
    """Fixed to the stars (ICRS / J2000), e.g. a tracking mount.

    Annual aberration (up to ~20 arcsec) is ignored.
    """

    ra_deg: float
    dec_deg: float
    tracks_sky = True

    def boresight_itrf(self, observer, times):
        ra, dec = np.radians(self.ra_deg), np.radians(self.dec_deg)
        b_gcrs = np.array([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
        rot = itrs.rotation_at(times.sf)  # (3, 3, m) GCRS -> ITRS
        rot = rot.reshape(3, 3, -1)
        return np.einsum("ijm,j->mi", rot, b_gcrs)

    def frame_axes(self, observer, times):
        rot = itrs.rotation_at(times.sf).reshape(3, 3, -1)
        ra, dec = np.radians(self.ra_deg), np.radians(self.dec_deg)
        b_gcrs = np.array([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
        b = np.einsum("ijm,j->mi", rot, b_gcrs)
        pole = np.einsum("ijm,j->mi", rot, np.array([0.0, 0.0, 1.0]))  # J2000 north
        if abs(self.dec_deg) > 89.999:
            # At a celestial pole "north" is undefined; use RA 0h as up.
            ref = np.einsum("ijm,j->mi", rot, np.array([1.0, 0.0, 0.0]))
            up = _tangent_up(b, ref)
        else:
            up = _tangent_up(b, pole)
        side = np.cross(up, b)          # east
        return b, up, side
