"""Where the Sun is, and whether a satellite is in sunlight.

The Sun comes from the Astronomical Almanac's low-precision formula (about
0.01 deg, 1950-2050), so no ephemeris download is needed. It gives the Sun
in the equator and equinox of date, which matches SGP4's TEME frame closely
enough to rotate to ITRF with the same GMST.

Earth's shadow is a sharp-edged sphere test (as Skyfield's is_sunlit does):
penumbra and atmospheric refraction are ignored.
"""

from __future__ import annotations

import numpy as np

from .geometry import Observer, Times, teme_to_itrf

AU_KM = 149597870.7
EARTH_RADIUS_KM = 6378.137


def sun_itrf(times: Times) -> np.ndarray:
    """Geocentric Sun positions in km, shape (m, 3)."""
    n = (times.jd_whole - 2451545.0) + times.jd_frac
    mean_lon = np.radians(280.460 + 0.9856474 * n)
    g = np.radians(357.528 + 0.9856003 * n)
    lam = mean_lon + np.radians(1.915 * np.sin(g) + 0.020 * np.sin(2 * g))
    eps = np.radians(23.439 - 4e-7 * n)
    dist = (1.00014 - 0.01671 * np.cos(g) - 0.00014 * np.cos(2 * g)) * AU_KM
    r = np.stack((np.cos(lam), np.cos(eps) * np.sin(lam), np.sin(eps) * np.sin(lam)),
                 axis=-1) * dist[:, None]
    return teme_to_itrf(r, times.gmst_rad())


def sun_elevation_deg(observer: Observer, times: Times) -> np.ndarray:
    """Elevation of the Sun's centre at the observer, without refraction."""
    _, el, _ = observer.look_angles(sun_itrf(times))
    return el


def is_sunlit(r_km: np.ndarray, sun_km: np.ndarray) -> np.ndarray:
    """True where the line from the satellite to the Sun misses the Earth.

    Both arguments are geocentric positions (m, 3) in the same frame.
    """
    to_sun = sun_km - r_km
    to_sun = to_sun / np.linalg.norm(to_sun, axis=-1, keepdims=True)
    along = np.einsum("...k,...k->...", r_km, to_sun)
    off_axis_sq = np.einsum("...k,...k->...", r_km, r_km) - along * along
    return (along >= 0) | (off_axis_sq > EARTH_RADIUS_KM ** 2)
