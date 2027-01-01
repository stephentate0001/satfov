"""Checks on the visual planner (web/src/visualPlanner.js, web/src/contrast.js)."""

import json
import subprocess

import pytest

from .test_static_parity import NODE, ROOT, _build_script, _usable_node

pytestmark = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def _run(body):
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_visual.mjs")],
                          input=json.dumps(body), capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _plan(aperture=200, focal=1200, sqm=21.5, date="2027-01-07", **setup):
    ranked = _run(dict(targets=_build_script().target_rows(), date=date, sqm=sqm,
                       setup=dict(aperture_mm=aperture, focal_mm=focal, eyepieces="32/52, 10/52", **setup)))
    return {r["name"]: r for r in ranked}


def test_eye_model_matches_the_paper():
    got = _run(dict(model=True))
    assert got["naked"] == pytest.approx(6.18, abs=0.01)
    assert got["telescope"] == pytest.approx(12.7, abs=0.05)
    assert got["m33"] == pytest.approx(22.43, abs=0.05)


def _margin(plan, name):
    return plan[name]["best"]["margin"] if name in plan else -99


def test_aperture_and_dark_sky_help():
    small, large = _plan(aperture=60, focal=360), _plan(aperture=250, focal=1500)
    assert len(large) > len(small)
    assert _margin(large, "M81") > _margin(small, "M81")
    assert len(_plan(sqm=21.8)) > len(_plan(sqm=18.0))


def test_showpieces_and_hard_objects():
    city = _plan(aperture=100, focal=600, sqm=18.0)
    assert city["M42"]["best"]["difficulty"] == "Easy"
    assert "B33" not in city and "IC2118" not in city


def test_filter_helps_an_emission_nebula():
    plain, filtered = _plan(sqm=20.0, date="2026-09-10"), _plan(sqm=20.0, date="2026-09-10", visualFilter="OIII")
    assert _margin(filtered, "M27") > _margin(plain, "M27")


def test_globulars_and_galaxies_rank_above_nebulae():
    plan = _plan(date="2027-04-07", sqm=20.8)
    assert plan["M27"]["score"] < plan["M81"]["score"] < plan["M13"]["score"]
    assert {plan[n]["tier"] for n in ("M13", "M5", "M92")} == {"common"}
    assert {n: plan[n]["group"] for n in ("M81", "M27", "M13")} == {"M81": "galaxy", "M27": "nebula", "M13": "cluster"}
    # The Pleiades are stars to the eye, so they are not marked down as nebulosity.
    assert _plan()["M45"]["group"] == "cluster" and _plan()["M45"]["parts"]["weight"] == 1


def test_visual_score_parts_multiply_out_to_the_score():
    for r in _plan(sqm=20.8).values():
        if r.get("planet"):
            continue
        p = r["parts"]
        assert p["weight"] == (0.75 if r["group"] == "nebula" else 1)
        assert r["score"] == pytest.approx(
            100 * p["visibility"] * p["reward"] * p["height"] * p["fit"] * p["weight"], abs=1)
