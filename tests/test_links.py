"""Clicking through from the Sky Explorer to the pages that plan a target."""

import json
import os
import subprocess

import pytest

from .test_static_parity import NODE, ROOT, _build_script, _usable_node

needs_node = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")

ASK = dict(addresses=True, messier=True, noFigure=True, outlook=True,
           today=["2027-01-05T14:30:00", "2027-01-06T01:00:00", "2027-01-06T12:00:00"],
           visits=[dict(page="visual", name="IC0166", date="2027-01-08"),
                   dict(page="imaging", name="IC0166", date="2027-01-08"),
                   dict(page="imaging", name="Zorblax", date="2027-01-08"),
                   dict(page="visual", name="M7", date="2027-01-08"),
                   dict(page="visual", name="M42", date="2027-01-08"),
                   dict(page="imaging", name="M42", date="2027-01-08")])


@pytest.fixture(scope="module")
def got():
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_links.mjs"), json.dumps(ASK)],
                          input=json.dumps(dict(targets=_build_script().target_rows())),
                          env={**os.environ, "TZ": "America/Toronto"}, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def _visit(got, page, name):
    return next(v for v in got["visits"] if v["page"] == page and v["name"] == name)


@needs_node
def test_an_address_names_the_object_and_the_night_it_was_seen(got):
    a = got["addresses"]
    assert a["messier"] == "M42" and a["plain"] == "NGC7000"
    assert a["imaging"] == "#/targets?mode=imaging&o=M42&night=2027-01-01"
    assert a["visual"] == "#/targets?mode=visual&o=Saturn&night=2027-01-01"
    # 9am on 2 January still belongs to the night that began on the 1st.
    assert a["morning"] == "#/targets?mode=visual&o=M42&night=2027-01-01"
    # An unknown page, and a moment that was not given.
    assert a["nowhere"] == "#/targets?mode=visual&o=M42"
    assert a["chart"] == "#/charts/M42?t=1798855200000"
    assert a["chartNight"] == "#/charts/NGC%207000?night=1798855200000"
    assert a["opens"] == "visual"


@needs_node
def test_an_address_is_read_back_and_rubbish_in_it_ignored(got):
    assert got["addresses"]["read"] == [
        {"mode": None, "object": "M42", "night": "2027-01-01"},
        {"mode": None, "object": "Saturn", "night": None},
        {"mode": None, "object": None, "night": "2027-01-01"},
        {"mode": None, "object": None, "night": None},
        {"mode": None, "object": "M42", "night": None},
        {"mode": None, "object": None, "night": None},
        {"mode": "imaging", "object": "M42", "night": None},
        {"mode": "visual", "object": None, "night": None},
        {"mode": None, "object": None, "night": None},
    ]


@needs_node
def test_a_night_belongs_to_the_day_its_noon_began(got):
    # Afternoon, then one in the morning, then noon the next day.
    assert got["today"] == ["2027-01-05", "2027-01-05", "2027-01-06"]


@needs_node
@pytest.mark.parametrize("page", ["imaging", "visual"])
def test_every_messier_object_arrives_ranked_or_says_why_not(got, page):
    rows = got["messier"][page]
    assert sorted((int(r["name"][1:]) for r in rows)) == list(range(1, 111))
    silent = [r["name"] for r in rows if not r["ranked"] and not r["reason"]]
    assert silent == []
    # Most are ranked on one of the six nights tried; the rest are named above
    # the list as too low from here.
    assert len([r for r in rows if r["ranked"]]) >= 75
    for r in rows:
        if not r["ranked"] and "reaches only" in r["reason"]:
            assert r["darkAlt"] < 30


@needs_node
def test_showpieces_are_ranked_on_both_pages(got):
    for page in ("imaging", "visual"):
        scored = {r["name"]: r["score"] for r in got["messier"][page] if r["ranked"]}
        assert {"M42", "M31", "M13", "M51", "M45"} <= set(scored)
        assert all(s > 0 for s in scored.values())


@needs_node
def test_an_object_with_no_brightness_figure_is_explained_not_dropped(got):
    # Visual Targets needs a figure; Imaging Targets can still plan it.
    assert got["noFigure"], "no object without a figure was found to check"
    assert _visit(got, "visual", "IC0166")["reason"] == "it has no brightness figure to judge it by"
    assert _visit(got, "visual", "IC0166")["facts"]["darkAlt"] > 30
    assert _visit(got, "imaging", "IC0166")["score"] > 0


@needs_node
def test_an_object_too_low_that_night_is_explained(got):
    m7 = _visit(got, "visual", "M7")
    assert m7["reason"] == "it is up only in daylight that night"
    assert m7["facts"]["darkAlt"] < 0 < m7["facts"]["maxAlt"]


@needs_node
def test_a_name_no_object_answers_to_is_explained(got):
    assert _visit(got, "imaging", "Zorblax")["reason"] == "no deep-sky object is known by that name"


@needs_node
def test_a_target_both_pages_can_plan_arrives_selected(got):
    for page in ("imaging", "visual"):
        assert _visit(got, page, "M42")["score"] > 0


@needs_node
def test_a_night_long_past_is_not_given_a_forecast(got):
    assert got["outlook"] is None
