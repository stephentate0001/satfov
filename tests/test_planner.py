"""Sanity checks on the browser target planner (web/src/planner.js)."""

import json
import subprocess

import pytest

from .test_static_parity import NODE, ROOT, _build_script, _usable_node

pytestmark = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def _plan(date, sqm=21.5, camera_type="mono", filters=("L", "RGB", "Ha", "OIII", "SII"), window=None, extra=None, focal=250):
    body = dict(targets=_build_script().target_rows(), observer=dict(lat=43.65, lon=-79.38),
                date=date, sqm=sqm, cameraType=camera_type, filters=list(filters), window=window or {}, extraLines=extra or {}, focal=focal)
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_planner.mjs")],
                          input=json.dumps(body), capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _best(plan, name):
    return next(r for r in plan["ranked"] if r["name"] == name)


def test_moon_and_light_pollution_lower_broadband_targets():
    full = _plan("2026-12-24")   # full Moon
    new = _plan("2027-01-07")    # new Moon
    assert full["night"]["moonPercent"] > 95 and new["night"]["moonPercent"] < 5
    assert _best(full, "M33")["score"] < _best(new, "M33")["score"]
    assert _best(_plan("2027-01-07", sqm=18), "M33")["score"] < _best(new, "M33")["score"]
    assert "H-alpha" in _best(full, "NGC1499")["filters"]


def test_colour_camera_uses_only_its_filters():
    plan = _plan("2027-01-07", camera_type="osc", filters=("colour", "HaOIII"))
    used = {f for r in plan["ranked"] for f in r["filters"]}
    assert used and used <= {"No filter", "Dual-band Ha+OIII"}
    assert {r["tier"] for r in plan["ranked"]} == {"common", "less", "rare"}


def test_imaging_plan_fits_the_window_and_suits_the_sky():
    plan = _plan("2027-01-07")
    for r in plan["ranked"]:
        p = r["plan"]
        assert p["tonightHours"] <= r["hours"] + 1e-6
        assert all(row["count"] > 0 and 30 <= row["seconds"] <= 600 for row in p["rows"])
    # Narrow filters pass far less sky, so need longer subs than broad ones.
    rows = {row["key"]: row["seconds"] for r in plan["ranked"] for row in r["plan"]["rows"]}
    assert rows["Ha"] > rows["L"]


def test_narrowband_plans_add_colour_stars():
    rows = _best(_plan("2026-12-24"), "NGC1499")["plan"]["rows"]
    assert {r["key"] for r in rows} >= {"R-stars", "G-stars", "B-stars"}
    no_rgb = _plan("2026-12-24", filters=("Ha",))
    assert [r["key"] for r in _best(no_rgb, "NGC1499")["plan"]["rows"]] == ["Ha"]


def test_imaging_hours_limit_the_targets():
    whole = _plan("2027-01-07")
    short = _plan("2027-01-07", window={"start": "23:00", "end": "01:00"})
    assert len(short["ranked"]) < len(whole["ranked"])
    assert all(r["hours"] <= 2 for r in short["ranked"])


def test_short_session_sticks_to_fewer_filters():
    short = _plan("2027-01-07", window={"start": "23:00", "end": "01:00"})
    for r in short["ranked"]:
        groups = {row["key"].replace("-stars", "") for row in r["plan"]["rows"] if not row["key"].endswith("-stars")}
        groups = {"RGB" if k in "RGB" else k for k in groups}
        assert len(groups) <= 2


def test_project_plan_uses_clear_nights_only():
    nights = [_plan(f"2027-01-0{d}", window={"start": "23:00", "end": "01:00"}) for d in (7, 8, 9)]
    entries = [dict(_best(p, "NGC1499")["project"], date=str(i), clear=c)
               for i, (p, c) in enumerate(zip(nights, [0.9, 0.3, 0.7]))]
    script = ("import { projectPlan } from './web/src/schedule.js';"
              "const n = JSON.parse(require('fs').readFileSync(0));"
              "n.forEach((x) => x.steps.forEach((s) => { s.time = new Date(s.time) }));"
              "process.stdout.write(JSON.stringify(projectPlan(n, 10)))")
    script = script.replace("require('fs').readFileSync(0)", "readFileSync(0, 'utf8')")
    script = "import { readFileSync } from 'node:fs';" + script
    done = subprocess.run([NODE, "--input-type=module", "-e", script], input=json.dumps(entries),
                          capture_output=True, text=True, cwd=ROOT)
    assert done.returncode == 0, done.stderr
    plan = json.loads(done.stdout)
    assert [n["date"] for n in plan["nights"]] == ["0", "2"]
    assert 0 < plan["hours"] <= plan["wantedHours"] + 1
    for night in plan["nights"]:
        for row in night["rows"]:
            assert row["start"] < row["end"]


def test_weak_lines_are_skipped_unless_asked_for():
    def keys(plan, name):
        return [r["key"] for r in _best(plan, name)["plan"]["rows"]]
    plan = _plan("2027-01-07")
    # NGC1491's SII is weak against H-alpha; NGC1499's is not.
    assert "SII" not in keys(plan, "NGC1491") and "SII" in keys(plan, "NGC1499")
    assert [w["key"] for w in _best(plan, "NGC1491")["weak"]] == ["SII"]
    assert "SII" in keys(_plan("2027-01-07", extra={"NGC1491": ["SII"]}), "NGC1491")


def test_more_aperture_at_the_same_f_ratio_needs_less_time():
    small, large = _plan("2027-01-07", focal=250), _plan("2027-01-07", focal=500)
    a, b = _best(small, "M33"), _best(large, "M33")
    assert b["score"] > a["score"]
    assert a["plan"]["wantedHours"] == pytest.approx(4 * b["plan"]["wantedHours"])
    assert [r["seconds"] for r in a["plan"]["rows"]] == [r["seconds"] for r in b["plan"]["rows"]]


def test_longest_exposure_is_respected():
    script = ("import { idealSub, subLength } from './web/src/schedule.js';"
              "const o = { scale: 0.73, focalMm: 1056, fRatio: 7, readNoise: 1.5, maxSub: 120 };"
              "process.stdout.write(JSON.stringify([subLength('Ha', 100, o), idealSub('Ha', 100, o)]))")
    done = subprocess.run([NODE, "--input-type=module", "-e", script], capture_output=True, text=True, cwd=ROOT)
    assert done.returncode == 0, done.stderr
    shot, ideal = json.loads(done.stdout)
    assert shot == 120 and ideal > 120


def test_star_clipping_limits_the_larger_aperture_sooner():
    script = ("import { starFillSeconds } from './web/src/schedule.js';"
              "import { usableWell } from './web/src/sensors.js';"
              "const wellE = usableWell('Sony IMX571');"
              "process.stdout.write(JSON.stringify([wellE,"
              " starFillSeconds('L', { scale: 0.73, focalMm: 1056, fRatio: 1056 / 151, wellE }),"
              " starFillSeconds('L', { scale: 3.1, focalMm: 250, fRatio: 5, wellE })]))")
    done = subprocess.run([NODE, "--input-type=module", "-e", script.replace("'./web/src/sensors.js'", "'./web/src/sensors.js'")],
                          capture_output=True, text=True, cwd=ROOT)
    assert done.returncode == 0, done.stderr
    well, big, small = json.loads(done.stdout)
    assert 14000 < well < 18000
    assert big < small


def test_score_parts_multiply_out_to_the_score():
    for r in _plan("2026-12-28")["ranked"]:
        p = r["parts"]
        hours = p["time"] * p["pollution"] * p["moon"] * p["altitude"] * p["signal"]
        assert hours == pytest.approx(p["hours"])
        assert r["score"] == pytest.approx(p["points"] * p["framing"], abs=0.51)
