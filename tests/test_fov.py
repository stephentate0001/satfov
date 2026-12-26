import math

import pytest

from satfov.fov import imaging_field, sampling_advice, visual_field


def test_build_plan_example():
    # Build plan: 23.5 x 15.7 mm sensor at 1000 mm -> about 1.35 x 0.90 deg.
    f = imaging_field(6250, 4175, 3.76, 1000)     # 23.5 x 15.7 mm
    assert f.width_deg == pytest.approx(1.346, abs=0.002)
    assert f.height_deg == pytest.approx(0.899, abs=0.002)
    assert f.scale_arcsec_px == pytest.approx(0.776, abs=0.001)


def test_reducer_and_binning():
    base = imaging_field(6248, 4176, 3.76, 2032, aperture_mm=203.2)
    red = imaging_field(6248, 4176, 3.76, 2032, factor=0.63, binning=2, aperture_mm=203.2)
    assert red.effective_focal_mm == pytest.approx(1280.16)
    assert red.f_ratio == pytest.approx(6.3)
    assert red.width_deg > base.width_deg * 1.55          # wider field
    assert red.scale_arcsec_px == pytest.approx(base.scale_arcsec_px * 2 / 0.63)
    assert (red.width_px, red.height_px) == (3124, 2088)


def test_circumscribed_radius_is_half_diagonal():
    f = imaging_field(6248, 4176, 3.76, 250)
    tw = math.tan(math.radians(f.width_deg / 2))
    th = math.tan(math.radians(f.height_deg / 2))
    assert f.circumscribed_radius_deg == pytest.approx(
        math.degrees(math.atan(math.hypot(tw, th))))
    assert f.circumscribed_radius_deg < f.diagonal_deg / 2 + 1e-9


def test_visual():
    v = visual_field(1000, 25, 52, aperture_mm=100)
    assert v.magnification == pytest.approx(40)
    assert v.true_field_deg == pytest.approx(1.3)
    assert v.exit_pupil_mm == pytest.approx(2.5)
    assert visual_field(1000, 25, 52, barlow=2).magnification == pytest.approx(80)


def test_sampling_bands():
    assert sampling_advice(0.4, 2.0).startswith("oversampled")
    assert sampling_advice(0.8, 2.0).startswith("well sampled")
    assert sampling_advice(1.5, 2.0).startswith("slightly undersampled")
    assert sampling_advice(3.5, 2.0).startswith("undersampled")


def test_rejects_bad_input():
    with pytest.raises(ValueError):
        imaging_field(100, 100, 3.76, 0)
