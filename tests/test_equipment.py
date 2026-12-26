import pytest

from satfov import equipment as eq


@pytest.fixture
def db(tmp_path, monkeypatch):
    bundled = tmp_path / "bundled"
    bundled.mkdir()
    (bundled / "cameras.csv").write_text(
        "manufacturer,model,category,colour,sensor,width_px,height_px,pixel_um,"
        "sensor_w_mm,sensor_h_mm,source_url,notes\n"
        "ZWO,ASI2600MC Pro,astro_cmos,colour,Sony IMX571,6248,4176,3.76,23.5,15.7,u,\n"
        "ZWO,ASI2600MM Pro,astro_cmos,mono,Sony IMX571,6248,4176,3.76,23.5,15.7,u,\n"
        "ZWO,ASI533MC Pro,astro_cmos,colour,Sony IMX533,3008,3008,3.76,11.31,11.31,u,\n"
        "bad,row,,,,,notanumber,3.76,,,,\n")
    (bundled / "telescopes.csv").write_text(
        "manufacturer,model,category,aperture_mm,focal_length_mm,focal_ratio,source_url,notes\n"
        "William Optics,RedCat 51,refractor,51,250,4.9,u,\n"
        "Celestron,C8,sct,203.2,2032,10,u,\n")
    (bundled / "reducers.csv").write_text(
        "manufacturer,model,kind,factor,intended_for,source_url,notes\n"
        "Celestron,0.63x Reducer/Corrector,reducer,0.63,SCT,u,\n")
    user = tmp_path / "user"
    user.mkdir()
    (user / "telescopes.csv").write_text(
        "# my scopes\n"
        "manufacturer,model,category,aperture_mm,focal_length_mm\n"
        "Home,C8,sct,203,2000\n")
    monkeypatch.setattr(eq, "BUNDLED_DIR", bundled)
    monkeypatch.setattr(eq, "USER_DIR", tmp_path / "nonexistent")
    for f in (eq.cameras, eq.telescopes, eq.reducers):
        f.cache_clear()
    yield (str(user),)
    for f in (eq.cameras, eq.telescopes, eq.reducers):
        f.cache_clear()


def test_loads_and_skips_bad_rows(db):
    assert len(eq.cameras()) == 3
    cam = eq.find_camera("asi 2600mc pro")
    assert cam.sensor_mm == pytest.approx((23.49, 15.70), abs=0.01)


def test_partial_match_must_be_unique(db):
    assert eq.find_camera("533").model == "ASI533MC Pro"
    with pytest.raises(eq.EquipmentNotFound) as e:
        eq.find_camera("ASI2600")
    assert "ZWO ASI2600MC Pro" in e.value.suggestions
    assert "ZWO ASI2600MM Pro" in e.value.suggestions


def test_user_entries_win_exact_ties(db):
    assert eq.find_telescope("C8").focal_length_mm == 2032          # bundled only
    t = eq.find_telescope("C8", extra_dirs=db)
    assert t.user and t.focal_length_mm == 2000


def test_reducer_and_suggestions(db):
    assert eq.find_reducer("0.63").factor == 0.63
    with pytest.raises(eq.EquipmentNotFound) as e:
        eq.find_telescope("Redcat 15")
    assert e.value.suggestions == ["William Optics RedCat 51"]
