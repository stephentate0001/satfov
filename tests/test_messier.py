"""All of Messier's list is offered by the target pages, each in its season."""

import json
import os
import subprocess

import pytest

from satfov import targets

from .test_static_parity import NODE, ROOT, _build_script, _usable_node

needs_node = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def test_m102_is_ngc_5866():
    assert targets.lookup("M102").name == "NGC5866"
    assert targets.lookup("M101").name == "NGC5457"


@pytest.fixture(scope="module")
def got():
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_messier.mjs")],
                          input=json.dumps(dict(targets=_build_script().target_rows())),
                          env={**os.environ, "TZ": "America/Toronto"}, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


@needs_node
def test_every_messier_object_is_listed_once(got):
    assert sorted(m for m, _ in got["listed"]) == list(range(1, 111))
    assert all(name == found for name, found in got["listed"])


@needs_node
def test_every_listed_object_can_be_judged_by_eye(got):
    assert got["noFigure"] == []


@needs_node
def test_every_messier_object_comes_up_during_a_year(got):
    assert got["missingInYear"] == []


@needs_node
def test_objects_below_the_altitude_limit_are_named(got):
    # July at 43.65° north: the southern summer objects never reach 30°.
    assert {"M6", "M7", "M8", "M20", "M22"} <= set(got["low"])
    assert "M13" in got["ranked"] and "M13" not in got["low"] + got["other"]
    assert not set(got["ranked"]) & set(got["low"] + got["other"])
    # A winter object is not up on a July night, so it is not named at all.
    assert "M42" not in got["ranked"] + got["low"] + got["other"]


@needs_node
def test_session_hours_with_no_darkness_are_noticed(got):
    assert got["darkAllNight"] is True and got["darkEarlyEvening"] is False
