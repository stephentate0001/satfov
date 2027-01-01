"""The Sharpless and Lynds nebulae, and how they join the rest of the catalogue."""

import csv

import pytest

from satfov.targets import NEBULA_DIR, _nebulae, lookup


@pytest.fixture(scope="module")
def rows():
    with (NEBULA_DIR / "nebulae.csv").open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh, delimiter=";"))


def test_both_catalogues_are_whole(rows):
    sharpless = [r for r in rows if r["scale"] == "sharpless"]
    lynds = [r for r in rows if r["scale"] == "lynds"]
    assert len(sharpless) == 313     # Sharpless (1959)
    assert len(lynds) == 1125        # Lynds bright nebulae (1965)
    numbers = sorted(int(r["name"].removeprefix("Sh2-")) for r in sharpless)
    assert numbers == list(range(1, 314))


def test_every_nebula_has_a_place_and_a_constellation(rows):
    for r in rows:
        assert -360 < float(r["ra_deg"]) < 360
        assert -90 <= float(r["dec_deg"]) <= 90
        assert len(r["constellation"]) == 3, r["name"]


@pytest.mark.parametrize("query,name", [
    ("Sh2-101", "Sh2-101"), ("Sh2 101", "Sh2-101"), ("Sharpless 101", "Sh2-101"),
    ("Tulip Nebula", "Sh2-101"), ("sh2-106", "Sh2-106"),
    ("LBN 552", "LBN552"), ("LBN552", "LBN552"),
    ("Spaghetti Nebula", "Sh2-240"), ("Barnard's Loop", "Sh2-276"),
])
def test_the_new_nebulae_are_found(query, name):
    assert lookup(query).name == name


@pytest.mark.parametrize("query,name", [
    ("Sh2-155", "C009"),        # the Cave, which the catalogue had as a Caldwell
    ("Sh2-275", "NGC2237"),     # the Rosette
    ("Sh2-190", "IC1805"),      # the Heart
    ("Sh2-281", "NGC1976"),     # M42
])
def test_a_nebula_the_catalogue_already_had_keeps_its_own_entry(query, name):
    """The Sharpless name is another way to ask for it, not a second copy."""
    assert lookup(query).name == name


def test_names_read_the_way_they_are_written():
    assert lookup("Sh2-101").label == "Sh2-101 (Tulip Nebula)"
    assert lookup("Sh2-106").label == "Sh2-106"
    assert lookup("LBN 552").label == "LBN 552"


def test_the_nebulae_carry_a_size_and_no_brightness():
    """Neither catalogue gives a magnitude, so nothing may invent one."""
    tulip = lookup("Sh2-101")
    assert tulip.v_mag is None and tulip.b_mag is None
    assert tulip.major_axis_arcmin == 20
    assert tulip.type_name == "HII region"
    assert lookup("LBN 552").type_name == "nebula"


def test_the_objects_already_there_are_undisturbed():
    assert lookup("M42").name == "NGC1976"
    assert lookup("IC 1805").name == "IC1805"
    assert lookup("M27").label == "M27 (NGC 6853, Dumbbell Nebula)"
