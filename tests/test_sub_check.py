"""The sub checker (web/src/subFile.js, subStats.js) on made-up frames."""

import json
import subprocess

import numpy as np
import pytest

from .test_static_parity import NODE, ROOT, _usable_node

pytestmark = pytest.mark.skipif(not _usable_node(), reason="needs Node 18+")


def _fits(path, data, **extra):
    cards = dict(SIMPLE="T", BITPIX=16, NAXIS=2, NAXIS1=data.shape[1], NAXIS2=data.shape[0],
                 BZERO=32768, BSCALE=1, **extra)
    head = "".join(f"{k:<8}= {v!s:>20}".ljust(80) for k, v in cards.items()) + "END".ljust(80)
    body = (data.astype(np.int32) - 32768).astype(">i2").tobytes()
    path.write_bytes(head.ljust(2880).encode() + body)
    return str(path)


def _run(*paths):
    done = subprocess.run([NODE, str(ROOT / "tests" / "run_sub.mjs"), *paths],
                          capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_measures_sky_gain_and_read_noise(tmp_path):
    rng = np.random.default_rng(1)
    shape, egain, read_e, sky_e, bias = (600, 800), 0.5, 3.0, 90.0, 500
    dark = bias + rng.normal(0, read_e, shape) / egain
    # A gradient and some stars, which the noise figure should ignore.
    sky = dark.mean() + (rng.poisson(sky_e, shape) + rng.normal(0, read_e, shape)) / egain
    sky += np.linspace(0, 20, shape[1])
    sky[::40, ::40] = 65535
    out = _run(_fits(tmp_path / "sub.fits", np.rint(sky), EXPTIME=60.0, FILTER="'L'"),
               _fits(tmp_path / "dark.fits", np.rint(dark)))
    result = out["results"][0]
    assert out["info"]["seconds"] == 60 and out["info"]["filter"] == "L"
    assert result["ratio"] == pytest.approx(sky_e / read_e**2, rel=0.05)
    assert result["egain"] == pytest.approx(egain, rel=0.07)
    assert result["readNoise"] == pytest.approx(read_e, rel=0.08)
    assert out["stats"]["clipped"] == pytest.approx(300 / (600 * 800))


def test_stacked_images_are_refused(tmp_path):
    path = _fits(tmp_path / "s.fits", np.zeros((10, 10)), IMAGETYP="'Master Light'")
    assert "stacked" in _run(path, path)["error"]


def test_reports_the_step_and_cut_off_frames(tmp_path):
    rng = np.random.default_rng(2)
    stepped = 4 * np.rint(rng.normal(300, 6, (200, 200)))
    cut = np.clip(np.rint(rng.normal(-20, 8, (200, 200))), 0, None)
    out = _run(_fits(tmp_path / "a.fits", stepped), _fits(tmp_path / "b.fits", cut))
    assert out["stats"]["step"] == 4
    assert out["stats"]["planes"][0]["noise"] == pytest.approx(24, rel=0.05)
    assert _run(str(tmp_path / "b.fits"), str(tmp_path / "b.fits"))["stats"]["zeros"] > 0.9
