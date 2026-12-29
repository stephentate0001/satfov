"""The planning tools' arithmetic (season.js, drive.js) on made-up weather."""

import json
import subprocess

import pytest

from .test_static_parity import NODE, ROOT, _build_script, _usable_node

pytestmark = pytest.mark.skipif(
    not (_usable_node() and (ROOT / "web" / "node_modules" / "astronomy-engine").exists()),
    reason="needs Node 18+ and web/node_modules")


def test_replay_odds_and_drive():
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_season.mjs")],
                          input=json.dumps({"targets": _build_script().target_rows()}),
                          capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    out = json.loads(done.stdout)
    assert out["chances"] == [0.5] * 30
    clear, cloudy = sorted(out["trials"], key=lambda t: -t["done"])
    assert (clear["finish"], clear["shot"]) == (3, 4)
    assert (cloudy["finish"], cloudy["done"]) == (None, 0)
    assert max(t["finish"] or 0 for t in out["deep"]) == 7
    assert out["median"] == 3
    # A dark site helps broadband far more than narrowband.
    assert out["galaxy"] > 2 > out["narrow"] > 1
    listed, guessed = out["entries"]
    assert listed["name"] == "M31" and not listed["guessed"]
    assert guessed["kind"] == "galaxy" and guessed["guessed"]
