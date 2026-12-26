"""Field-of-view calculator for imaging and visual setups.

Imaging
    effective focal length = telescope focal length x reducer/Barlow factor
    sensor size (mm)       = pixels x pixel size (um) / 1000
    field (each side)      = 2 * atan(sensor size / (2 * effective focal length))
    image scale ("/px)     = 206.265 * pixel size (um) * binning / effective FL (mm)
    Binning changes the image scale, not the field.

Visual
    magnification = telescope FL x Barlow / eyepiece FL
    true field    = eyepiece apparent field / magnification   (standard approximation)
    exit pupil    = aperture / magnification
"""

from __future__ import annotations

import math
from dataclasses import dataclass

ARCSEC_PER_RAD = 206264.806


@dataclass(frozen=True)
class ImagingField:
    width_deg: float
    height_deg: float
    effective_focal_mm: float
    scale_arcsec_px: float           # after binning
    f_ratio: float | None            # None if aperture unknown
    width_px: int                    # after binning
    height_px: int

    @property
    def diagonal_deg(self) -> float:
        return math.hypot(self.width_deg, self.height_deg)

    @property
    def circumscribed_radius_deg(self) -> float:
        """Radius of the smallest circle containing the whole frame.

        Uses the exact angular half-diagonal, not the flat approximation.
        """
        tw = math.tan(math.radians(self.width_deg) / 2)
        th = math.tan(math.radians(self.height_deg) / 2)
        return math.degrees(math.atan(math.hypot(tw, th)))

    def describe(self) -> str:
        def ang(d):
            return f"{d:.2f}°" if d >= 1 else f"{d * 60:.1f}′"
        parts = [f"{ang(self.width_deg)} × {ang(self.height_deg)}",
                 f"{self.scale_arcsec_px:.2f}″/px",
                 f"EFL {self.effective_focal_mm:.0f} mm"]
        if self.f_ratio:
            parts.append(f"f/{self.f_ratio:.1f}")
        return ", ".join(parts)


@dataclass(frozen=True)
class VisualField:
    true_field_deg: float
    magnification: float
    exit_pupil_mm: float | None


def _angle_deg(size_mm: float, focal_mm: float) -> float:
    return math.degrees(2 * math.atan(size_mm / (2 * focal_mm)))


def imaging_field(width_px: int, height_px: int, pixel_um: float, focal_mm: float,
                  factor: float = 1.0, binning: int = 1,
                  aperture_mm: float | None = None) -> ImagingField:
    """Field of a camera on a telescope (or lens)."""
    if min(width_px, height_px, pixel_um, focal_mm, factor, binning) <= 0:
        raise ValueError("all sizes, focal length, factor and binning must be positive")
    efl = focal_mm * factor
    w_mm = width_px * pixel_um / 1000
    h_mm = height_px * pixel_um / 1000
    return ImagingField(
        width_deg=_angle_deg(w_mm, efl),
        height_deg=_angle_deg(h_mm, efl),
        effective_focal_mm=efl,
        scale_arcsec_px=ARCSEC_PER_RAD * pixel_um * binning / 1000 / efl,
        f_ratio=efl / aperture_mm if aperture_mm else None,
        width_px=width_px // binning,
        height_px=height_px // binning,
    )


def visual_field(telescope_focal_mm: float, eyepiece_focal_mm: float,
                 apparent_field_deg: float, barlow: float = 1.0,
                 aperture_mm: float | None = None) -> VisualField:
    if min(telescope_focal_mm, eyepiece_focal_mm, apparent_field_deg, barlow) <= 0:
        raise ValueError("focal lengths, apparent field and Barlow must be positive")
    mag = telescope_focal_mm * barlow / eyepiece_focal_mm
    return VisualField(
        true_field_deg=apparent_field_deg / mag,
        magnification=mag,
        exit_pupil_mm=aperture_mm / mag if aperture_mm else None,
    )


def sampling_advice(scale_arcsec_px: float, seeing_arcsec: float = 2.0) -> str:
    """Rule-of-thumb sampling check against typical seeing (FWHM, arcsec).

    About seeing/3 to seeing/2 per pixel is usually considered well sampled.
    """
    lo, hi = seeing_arcsec / 3, seeing_arcsec / 2
    if scale_arcsec_px < lo:
        return (f"oversampled for {seeing_arcsec:g}″ seeing (aim for {lo:.2f}–{hi:.2f}″/px; "
                "consider binning or a reducer)")
    if scale_arcsec_px <= hi:
        return f"well sampled for {seeing_arcsec:g}″ seeing"
    if scale_arcsec_px <= seeing_arcsec:
        return (f"slightly undersampled for {seeing_arcsec:g}″ seeing "
                "(fine for wide fields; drizzle can help)")
    return (f"undersampled for {seeing_arcsec:g}″ seeing "
            "(stars may look blocky; drizzle can help)")
