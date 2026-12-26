from datetime import timedelta

import numpy as np
import pytest

from satfov.__main__ import main
from satfov.geometry import Observer, RaDecPointing, to_unix
from satfov.search import find_crossings
from satfov.session import (TargetRequest, load_plan, search_target,
                            target_elevation, up_windows)
from satfov.targets import lookup

LONDON = Observer(51.5, -0.1, 30.0)


def test_up_window_edges_are_at_min_elevation(day_start):
    t = lookup("M27")
    p = RaDecPointing(t.ra_deg, t.dec_deg)
    windows, _ = up_windows(LONDON, p, day_start, day_start + timedelta(days=1), 20.0)
    assert len(windows) == 1
    a, b = windows[0]
    el = target_elevation(LONDON, p, [to_unix(a), to_unix(b)])
    assert np.allclose(el, 20.0, atol=0.01)
    inside = target_elevation(LONDON, p, np.linspace(to_unix(a), to_unix(b), 50)[1:-1])
    assert (inside > 20.0).all()


def test_circumpolar_and_never_rising(day_start):
    end = day_start + timedelta(hours=7)
    polaris_ish = RaDecPointing(0.0, 89.0)
    w, _ = up_windows(LONDON, polaris_ish, day_start, end, 0.0)
    assert w == [(day_start, end)]
    south = RaDecPointing(0.0, -80.0)
    w, el = up_windows(LONDON, south, day_start, end, 0.0)
    assert w == [] and el.max() < 0


def test_trimmed_search_matches_full_search(stations, day_start):
    """Crossings while the target is up are identical with or without trimming."""
    start = day_start + timedelta(hours=15)   # M27 is up in the evening, then sets
    end = start + timedelta(hours=7)
    t = lookup("M27")
    req = TargetRequest("M27", start, end, field=50.0, min_elevation_deg=10.0)
    trimmed = search_target(stations, LONDON, req)
    assert trimmed.up_windows[0][0] == start and trimmed.up_windows[0][1] < end
    full = find_crossings(stations, LONDON, RaDecPointing(t.ra_deg, t.dec_deg), 50.0,
                          start, end, min_elevation_deg=10.0)
    up_end = trimmed.up_windows[0][1]
    expected = [(c.norad_id, c.entry) for c in full.crossings if c.exit < up_end]
    got = [(c.norad_id, c.entry) for c in trimmed.crossings if c.exit < up_end]
    assert expected and len(got) == len(expected)
    for (n1, e1), (n2, e2) in zip(sorted(expected), sorted(got)):
        assert n1 == n2 and abs((e1 - e2).total_seconds()) < 0.01


def test_load_plan(tmp_path):
    plan = tmp_path / "night.csv"
    plan.write_text(
        "# comment\n"
        "target,start,end,radius,min_el\n"
        "M27,2026-12-25T17:30,2026-12-25T20:00,1.5,20\n"
        "NGC 1272,2026-12-25T20:00-05:00,2026-12-26T01:00-05:00,,\n")
    reqs = load_plan(plan, default_radius=0.7, default_min_el=15)
    assert [r.query for r in reqs] == ["M27", "NGC 1272"]
    assert reqs[0].field.radius_deg == 1.5 and reqs[0].min_elevation_deg == 20
    assert reqs[1].field.radius_deg == 0.7 and reqs[1].min_elevation_deg == 15
    assert reqs[1].start.utcoffset() == timedelta(hours=-5)


def test_load_plan_reports_bad_row(tmp_path):
    plan = tmp_path / "bad.csv"
    plan.write_text("target,start,end\nM27,not-a-time,2026-12-25T20:00\n")
    with pytest.raises(ValueError, match="row 2"):
        load_plan(plan, default_radius=1.0)


CLI = ["--omm", "tests/data/stations.json", "--lat", "51.5", "--lon", "-0.1",
       "--start", "2026-12-25T18:00"]


def test_cli_targets(capsys):
    assert main(CLI + ["--target", "M27", "--target", "NGC 1272", "--radius", "20"]) == 0
    out = capsys.readouterr().out
    assert "M27 (NGC 6853, Dumbbell Nebula)" in out and "Total for the night" in out


@pytest.mark.parametrize("extra,msg", [
    (["--target", "Dumbel nebula", "--radius", "1"], "Did you mean"),
    (["--target", "M27", "--az", "10", "--el", "10", "--radius", "1"], "pick exactly one"),
    (["--target", "M27", "--radius", "1", "--hours", "8"], "--max-hours"),
    (["--target", "M27"], "--radius is required"),
])
def test_cli_errors(capsys, extra, msg):
    assert main(CLI + extra) == 2
    assert msg in capsys.readouterr().err


def test_cli_max_hours_is_editable(capsys):
    assert main(CLI + ["--target", "M27", "--radius", "1", "--hours", "9",
                       "--max-hours", "10"]) == 0


def test_cli_window_header_is_utc_when_offset_given(capsys):
    args = ["--omm", "tests/data/stations.json", "--lat", "43.65", "--lon", "-79.38",
            "--target", "M42", "--radius", "0.5",
            "--start", "2026-12-24T19:00-05:00", "--end", "2026-12-24T23:00-05:00"]
    assert main(args) == 0
    out = capsys.readouterr().out
    assert "window 2026-12-25 00:00–04:00 UTC" in out
    assert "Above 0° for 4.0 h" in out


# --- Camera setups ----------------------------------------------------------

from satfov.fields import RectField  # noqa: E402
from satfov.rig import Rig, framing_note  # noqa: E402


def test_rig_from_camera_and_custom_sensor():
    a = Rig.build(camera="ASI2600MC Pro", focal_mm=250, angle_deg=30)
    b = Rig.build(sensor_px="6248x4176", pixel_um=3.76, focal_mm=250, angle_deg=30)
    assert a.field() == b.field()
    assert a.field().width_deg == pytest.approx(5.38, abs=0.01)
    r = Rig.build(camera="ASI2600MC Pro", focal_mm=250, reducer="0.8", binning=2)
    assert r.imaging.effective_focal_mm == pytest.approx(200)
    with pytest.raises(ValueError):
        Rig.build(camera="ASI2600MC Pro")                 # no focal length


def test_framing_note():
    rig = Rig.build(camera="ASI2600MC Pro", focal_mm=250)
    assert "fits" in framing_note(lookup("M42"), rig)
    long_fl = Rig.build(camera="ASI533MC Pro", focal_mm=2000)
    assert "larger than" in framing_note(lookup("M31"), long_fl)


def test_plan_with_camera_columns(tmp_path, capsys):
    plan = tmp_path / "night.csv"
    plan.write_text(
        "target,start,end,camera,focal_mm,angle,radius\n"
        "M27,2026-12-25T18:00,2026-12-25T20:00,,,45,\n"           # CLI rig + angle
        "M42,2026-12-25T20:00,2026-12-26T01:00,ASI533MC Pro,500,,\n"
        "M31,2026-12-25T18:00,2026-12-25T21:00,,,,2.0\n")          # circle
    assert main(CLI_BASE + ["--plan", str(plan), "--camera", "ASI2600MC Pro",
                            "--focal-mm", "250"]) == 0
    out = capsys.readouterr().out
    assert "angle 45°" in out
    assert "Setup ZWO ASI533MC Pro on 500 mm" in out
    assert "circle, radius 2°" in out


def test_cli_camera_errors(capsys):
    assert main(CLI_BASE + ["--target", "M27", "--camera", "ASI2600"]) == 2
    assert "ASI2600MC Pro" in capsys.readouterr().err        # ambiguous: suggestions
    assert main(CLI_BASE + ["--target", "M27", "--camera", "ASI2600MC Pro",
                            "--focal-mm", "250", "--radius", "1"]) == 2
    assert "not both" in capsys.readouterr().err


def test_cli_rectangle_search_runs(capsys):
    assert main(CLI_BASE + ["--target", "M27", "--camera", "ASI2600MC Pro",
                            "--focal-mm", "135", "--angle", "20"]) == 0
    out = capsys.readouterr().out
    assert "Setup      ZWO ASI2600MC Pro on 135 mm" in out
    assert "Framing: object" in out


CLI_BASE = ["--omm", "tests/data/stations.json", "--lat", "51.5", "--lon", "-0.1",
            "--start", "2026-12-25T18:00", "--hours", "7"]
