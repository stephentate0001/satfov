import pytest
from fastapi.testclient import TestClient

from satfov import web
from satfov.catalog import load_omm_json

from .conftest import DATA


@pytest.fixture(scope="module")
def client():
    web.CATALOG.set(load_omm_json(DATA / "stations.json"))
    return TestClient(web.app)


OBS = {"lat": 51.5, "lon": -0.1, "alt_m": 30}
SETUP = {"camera": "ASI2600MC Pro", "focal_mm": 135, "aperture_mm": 54, "angle_deg": 20}


def test_status_and_cameras(client):
    assert client.get("/api/status").json()["objects"] == 17
    cams = client.get("/api/cameras").json()
    assert any(c["model"] == "ASI2600MC Pro" for c in cams) and len(cams) >= 90


def test_target_typeahead(client):
    labels = [t["label"] for t in client.get("/api/targets", params={"q": "m 4"}).json()]
    assert labels[0].startswith("M4") and any(l.startswith("M42") for l in labels)


def test_fov(client):
    r = client.post("/api/fov", json=SETUP).json()
    assert r["width_deg"] == pytest.approx(9.94, abs=0.02)
    assert r["f_ratio"] == pytest.approx(2.5)
    bad = client.post("/api/fov", json={"camera": "ASI2600", "focal_mm": 100})
    assert bad.status_code == 400 and "ASI2600MC Pro" in bad.json()["detail"]


def test_search_camera_frames(client):
    body = {"observer": OBS, "field": {"kind": "camera", "setup": SETUP}, "targets": [
        {"name": "M27", "start": "2026-12-25T18:00:00+00:00",
         "end": "2026-12-26T01:00:00+00:00", "min_el_deg": 10},
        {"name": "NGC 1272", "start": "2026-12-25T13:00:00-05:00",
         "end": "2026-12-25T20:00:00-05:00", "angle_deg": 90},
    ]}
    r = client.post("/api/search", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    a, b = out["targets"]
    assert a["target"]["messier"] == 27 and a["up_windows"]
    assert "angle 20°" in a["field"] and "angle 90°" in b["field"]
    assert a["framing"].startswith("object")
    assert len(a["elevation"]) > 10
    assert out["night"]["total_crossings"] == a["total_crossings"] + b["total_crossings"]


def test_search_circle_and_radec(client):
    body = {"observer": OBS, "field": {"kind": "circle", "radius_deg": 20}, "targets": [
        {"ra_deg": 84.05, "dec_deg": -1.2, "start": "2026-12-25T18:00:00Z",
         "end": "2026-12-26T01:00:00Z"}]}
    r = client.post("/api/search", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["targets"][0]["fov"] is None


@pytest.mark.parametrize("target,msg", [
    ({"name": "Dumbel nebula", "start": "2026-12-25T18:00:00Z", "end": "2026-12-25T19:00:00Z"},
     "Did you mean"),
    ({"name": "M27", "start": "2026-12-25T18:00:00Z", "end": "2026-12-26T03:00:00Z"},
     "longer than"),
    ({"name": "M27", "start": "2026-12-25T18:00:00", "end": "2026-12-25T19:00:00"},
     "time-zone"),
])
def test_search_errors(client, target, msg):
    body = {"observer": OBS, "field": {"kind": "camera", "setup": SETUP}, "targets": [target]}
    r = client.post("/api/search", json=body)
    assert r.status_code == 400 and msg in r.json()["detail"]
