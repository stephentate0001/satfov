"""An imaging setup (camera + optics) and the field it produces."""

from __future__ import annotations

from dataclasses import dataclass, replace

from .equipment import Camera, find_camera, find_reducer
from .fields import RectField
from .fov import ImagingField, imaging_field, sampling_advice


@dataclass(frozen=True)
class Rig:
    camera_name: str
    width_px: int
    height_px: int
    pixel_um: float
    focal_mm: float
    factor: float = 1.0
    reducer_name: str = ""
    binning: int = 1
    aperture_mm: float | None = None
    angle_deg: float = 0.0

    @classmethod
    def build(cls, camera: str | None = None, sensor_px: str | None = None,
              pixel_um: float | None = None, focal_mm: float | None = None,
              reducer: str | None = None, binning: int = 1,
              aperture_mm: float | None = None, angle_deg: float = 0.0,
              extra_dirs: tuple = ()) -> "Rig":
        """Build from user input. `reducer` is a factor ("0.8") or a name."""
        if camera:
            cam: Camera = find_camera(camera, tuple(extra_dirs))
            name, w, h, px = cam.name, cam.width_px, cam.height_px, cam.pixel_um
            if pixel_um or sensor_px:
                raise ValueError("give either --camera or --sensor-px/--pixel-um, not both")
        elif sensor_px and pixel_um:
            try:
                w, h = (int(v) for v in sensor_px.lower().replace(" ", "").split("x"))
            except ValueError:
                raise ValueError("--sensor-px must look like 6248x4176") from None
            name, px = f"custom {w}×{h} @ {pixel_um:g} µm", float(pixel_um)
        else:
            raise ValueError("give --camera NAME, or both --sensor-px and --pixel-um")

        if focal_mm is None:
            raise ValueError("a camera setup needs --focal-mm (telescope focal length)")
        factor, rname = 1.0, ""
        if reducer:
            try:
                factor = float(reducer)
                rname = f"×{factor:g}"
            except ValueError:
                r = find_reducer(reducer, tuple(extra_dirs))
                factor, rname = r.factor, r.name
        return cls(name, w, h, px, float(focal_mm), factor, rname, int(binning),
                   aperture_mm, float(angle_deg))

    def with_overrides(self, **kw) -> "Rig":
        return replace(self, **{k: v for k, v in kw.items() if v is not None})

    @property
    def imaging(self) -> ImagingField:
        return imaging_field(self.width_px, self.height_px, self.pixel_um, self.focal_mm,
                             self.factor, self.binning, self.aperture_mm)

    def field(self) -> RectField:
        f = self.imaging
        return RectField(f.width_deg, f.height_deg, self.angle_deg)

    def describe(self, seeing_arcsec: float = 2.0) -> str:
        f = self.imaging
        optics = f"{self.focal_mm:g} mm"
        if self.factor != 1.0:
            optics += f" {self.reducer_name or f'×{self.factor:g}'} → {f.effective_focal_mm:.0f} mm"
        if f.f_ratio:
            optics += f" f/{f.f_ratio:.1f}"
        binning = f", bin {self.binning}" if self.binning > 1 else ""
        return (f"{self.camera_name} on {optics}{binning}: {f.describe().split(', EFL')[0]}"
                f" — {sampling_advice(f.scale_arcsec_px, seeing_arcsec)}")


def framing_note(target, rig_or_field) -> str | None:
    """Does the object fit in the frame? Uses OpenNGC major/minor axes."""
    if target.major_axis_arcmin is None:
        return None
    if isinstance(rig_or_field, Rig):
        f = rig_or_field.imaging
        long_, short = max(f.width_deg, f.height_deg) * 60, min(f.width_deg, f.height_deg) * 60
    else:
        return None
    maj = target.major_axis_arcmin
    mnr = target.minor_axis_arcmin or maj
    size = f"{maj:g}′ × {mnr:g}′" if target.minor_axis_arcmin else f"{maj:g}′"
    if maj <= long_ and mnr <= short:
        pct = 100 * maj / long_
        return f"object {size} fits in the {long_:.0f}′ × {short:.0f}′ frame ({pct:.0f}% of its length)"
    return f"object {size} is larger than the {long_:.0f}′ × {short:.0f}′ frame (consider a mosaic or reducer)"
