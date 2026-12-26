"""Field-of-view shapes: a circle, or a camera's rotated rectangle.

Every field is centred on the pointing direction b. Each pointing also
supplies two reference directions on the sky at b:

    RA/Dec pointing:  "up" = celestial north (J2000), "side" = east
    Alt-az pointing:  "up" = towards the zenith,      "side" = increasing azimuth

A rectangle's `angle_deg` is the position angle of the image's up axis
(its height direction), measured from "up" towards "side". For RA/Dec
this is the usual astronomical position angle (north through east), the
convention plate solvers report.

A satellite direction d is projected onto the focal plane (gnomonic
projection, as a camera does):
    x = d.w / d.b,  y = d.u / d.b
where u is the frame's up axis and w its width axis. It is inside the
frame when |x| <= tan(width/2) and |y| <= tan(height/2).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np


class Field:
    def coarse_radius_deg(self) -> float:
        """Radius of a circle that contains the whole field."""
        raise NotImplementedError

    def h(self, d: np.ndarray, b: np.ndarray, up: np.ndarray, side: np.ndarray) -> np.ndarray:
        """Signed 'outside-ness' in degrees: < 0 inside, > 0 outside.

        d: unit vectors to the satellite (m, 3); b, up, side: (m, 3).
        Must be continuous where d is near the field.
        """
        raise NotImplementedError

    def describe(self) -> str:
        raise NotImplementedError


@dataclass(frozen=True)
class CircleField(Field):
    radius_deg: float

    def __post_init__(self):
        if not 0 < self.radius_deg < 90:
            raise ValueError("radius_deg must be between 0 and 90")

    def coarse_radius_deg(self):
        return self.radius_deg

    def h(self, d, b, up, side):
        cosang = np.clip(np.einsum("mk,mk->m", d, b), -1.0, 1.0)
        return np.degrees(np.arccos(cosang)) - self.radius_deg

    def describe(self):
        return f"circle, radius {self.radius_deg:g}°"


@dataclass(frozen=True)
class RectField(Field):
    width_deg: float
    height_deg: float
    angle_deg: float = 0.0

    def __post_init__(self):
        if not (0 < self.width_deg < 170 and 0 < self.height_deg < 170):
            raise ValueError("width and height must be between 0 and 170 degrees")

    @property
    def _tans(self):
        return (math.tan(math.radians(self.width_deg) / 2),
                math.tan(math.radians(self.height_deg) / 2))

    def coarse_radius_deg(self):
        tw, th = self._tans
        return math.degrees(math.atan(math.hypot(tw, th)))

    def axes(self, up, side):
        """Frame's (up, width) unit axes from the reference directions."""
        a = math.radians(self.angle_deg)
        u = math.cos(a) * up + math.sin(a) * side
        w = math.cos(a) * side - math.sin(a) * up
        return u, w

    def project(self, d, b, up, side):
        """Focal-plane coordinates (x along width, y along height), tan units."""
        u, w = self.axes(up, side)
        z = np.einsum("mk,mk->m", d, b)
        with np.errstate(divide="ignore", invalid="ignore"):
            x = np.einsum("mk,mk->m", d, w) / z
            y = np.einsum("mk,mk->m", d, u) / z
        return x, y, z

    def h(self, d, b, up, side):
        tw, th = self._tans
        x, y, z = self.project(d, b, up, side)
        out = np.degrees(np.maximum(np.abs(x) - tw, np.abs(y) - th))
        # Behind the camera or at 90 deg: far outside (continuous enough,
        # since such points are never near the frame).
        return np.where(z > 1e-6, out, 180.0)

    def describe(self):
        def ang(v):
            return f"{v:.2f}°" if v >= 1 else f"{v * 60:.1f}′"
        return f"{ang(self.width_deg)} × {ang(self.height_deg)}, angle {self.angle_deg:g}°"


def as_field(value) -> Field:
    """Accept a Field, or a number meaning a circle radius in degrees."""
    if isinstance(value, Field):
        return value
    return CircleField(float(value))
