"""The browser search (web/src/staticSearch.js) must agree with the Python one.

Needs Node 18+ (set SATFOV_NODE to choose one) and `npm install` in web/.
"""

import importlib.util
import json
import math
import os
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path

import pytest

from satfov.fields import CircleField, RectField
from satfov.geometry import Observer, to_unix
from satfov.session import TargetRequest, custom_target, search_target

from .conftest import DATA

ROOT = Path(__file__).resolve().parents[1]
NODE = os.environ.get("SATFOV_NODE") or shutil.which("node")


def _usable_node() -> bool:
    if not NODE or not (ROOT / "web" / "node_modules" / "satellite.js").exists():
        return False
    version = subprocess.run([NODE, "--version"], capture_output=True, text=True).stdout
    return int(version.lstrip("v").split(".")[0] or 0) >= 18


pytestmark = pytest.mark.skipif(not _usable_node(), reason="needs Node 18+ and web/node_modules")


def _build_script():
    spec = importlib.util.spec_from_file_location(
        "build_static_data", ROOT / "scripts" / "build_static_data.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _browser(body):
    build = _build_script()
    payload = dict(body=body, catalog=build.catalog(DATA / "stations.json"),
                   targets=build.target_rows(), cameras=build.camera_rows())
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_static_search.mjs")],
                          input=json.dumps(payload), capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


@pytest.mark.parametrize("field,browser_field", [
    (CircleField(40.0), dict(kind="circle", radius_deg=40)),
    (RectField(60.0, 35.0, 37.0), dict(kind="camera", setup=dict(
        camera=None, sensor_px="6000x3274", pixel_um=4.0, focal_mm=20.7845,
        angle_deg=37, binning=1, seeing_arcsec=2))),
])
@pytest.mark.parametrize("dec", [20.0, 60.0])
def test_browser_matches_python(stations, day_start, field, browser_field, dec):
    observer = Observer(51.5, -0.1, 30.0)
    end = day_start + timedelta(hours=7)
    name = f"ra 60 dec {dec:g}"
    python = search_target(stations, observer,
                           TargetRequest(name, day_start, end, field, 10.0),
                           target=custom_target(60.0, dec))
    result = _browser(dict(
        observer=dict(lat=51.5, lon=-0.1, alt_m=30), field=browser_field,
        targets=[dict(name=name, start=day_start.isoformat(), end=end.isoformat(),
                      min_el_deg=10)]))
    browser = result["targets"][0]["crossings"]

    assert python.total_crossings > 0
    # Tracks for the picture stay inside the field and agree on sunlight.
    for c in browser:
        assert any(p[2] for p in c["track"]) == (c["sunlit_fraction"] > 0)
        for x, y, _ in c["track"]:
            if isinstance(field, CircleField):
                assert math.hypot(x, y) <= 1.01
            else:
                assert max(abs(x), abs(y)) <= 1.01
    key = lambda c: (c[0], c[1])
    mine = sorted(((c["norad_id"], _unix(c["entry"]), _unix(c["exit"]), c["sunlit_fraction"],
                    c["sun_el_deg"]) for c in browser), key=key)
    theirs = sorted(((c.norad_id, to_unix(c.entry), to_unix(c.exit), c.sunlit_fraction,
                      c.sun_el_deg) for c in python.crossings), key=key)
    assert [m[0] for m in mine] == [t[0] for t in theirs]
    for m, t in zip(mine, theirs):
        assert m[1] == pytest.approx(t[1], abs=0.5)
        assert m[2] == pytest.approx(t[2], abs=0.5)
        assert m[3] == pytest.approx(t[3], abs=0.05)
        assert m[4] == pytest.approx(t[4], abs=0.05)


def _unix(text):
    from datetime import datetime
    return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()
