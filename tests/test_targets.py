import pytest

from satfov.targets import TargetNotFound, lookup


@pytest.mark.parametrize("query", ["M27", "m 27", "Messier 27", "NGC 6853", "ngc6853",
                                   "Dumbbell Nebula"])
def test_m27_aliases(query):
    t = lookup(query)
    assert t.name == "NGC6853" and t.messier == 27
    assert t.ra_deg == pytest.approx(299.9016, abs=1e-3)
    assert t.dec_deg == pytest.approx(22.7210, abs=1e-3)


@pytest.mark.parametrize("query,name", [
    ("NGC1272", "NGC1272"), ("NGC 0224", "NGC0224"), ("IC 434", "IC0434"),
    ("M45", "Mel022"), ("M40", "M040"), ("C 9", "C009"), ("Horsehead", "B033"),
    ("PGC 12384", "NGC1272"), ("NGC651", "NGC0650"),   # duplicate -> main entry
])
def test_lookup_forms(query, name):
    assert lookup(query).name == name


def test_labels():
    assert lookup("M27").label == "M27 (NGC 6853, Dumbbell Nebula)"
    assert lookup("M40").label == "M40"
    assert lookup("NGC 1272").label == "NGC 1272"


def test_unknown_gives_suggestions():
    with pytest.raises(TargetNotFound) as e:
        lookup("Dumbel nebula")
    assert any("M27" in s for s in e.value.suggestions)
