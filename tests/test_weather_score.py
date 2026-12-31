from datetime import date

import numpy as np

from weather import airports, benchmark, blend, checks, forecasts, goes, subs


def test_view_angles_match_the_goes_users_guide():
    x, y = goes.scan_angles(33.846162, -84.690932, 0, 6378137, 6356752.31414, 42164160, -75)
    assert abs(x - -0.024052) < 1e-5 and abs(y - 0.095340) < 1e-5


def test_a_high_cloud_is_read_north_of_the_site():
    args = 6378137, 6356752.31414, 42164160, -75
    ground = goes.scan_angles(44.39, -79.69, 0, *args)
    cloud = goes.scan_angles(44.39, -79.69, 4000, *args)
    assert cloud[1] > ground[1]


def test_box_share_ignores_bad_pixels():
    values, good = np.zeros((15, 15)), np.ones((15, 15), bool)
    values[6:9, 6:9] = 1
    assert goes.box_share(values, good, 3) == (1.0, 9)
    assert goes.box_share(values, good, 15) == (9 / 225, 225)
    good[:] = False
    assert goes.box_share(values, good, 7) == (None, 0)


def test_dark_hours_are_at_night():
    hours = goes.dark_hours(date(2026, 12, 29), date(2026, 12, 29))
    assert all(altitude <= -12 for _, altitude in hours)
    assert {when.hour for when, _ in hours} >= {0, 1, 2, 3, 4, 5}


def test_quarters_cover_the_range_without_gaps():
    parts = list(forecasts.quarters(date(2024, 1, 1), date(2024, 8, 15)))
    assert parts == [(date(2024, 1, 1), date(2024, 3, 31)), (date(2024, 4, 1), date(2024, 6, 30)),
                     (date(2024, 7, 1), date(2024, 8, 15))]


def test_weights_find_the_mix_that_made_the_truth():
    x = np.random.default_rng(0).random((500, 3))
    w = blend.fit_weights(x, x @ [0.7, 0.3, 0.0])
    assert np.allclose(w, [0.7, 0.3, 0.0], atol=0.01)


def test_the_calibration_curve_never_falls():
    rng = np.random.default_rng(0)
    x = rng.random(2000)
    xs, ys = blend.isotonic(x, (rng.random(2000) < x ** 2).astype(float))
    assert np.all(np.diff(xs) > 0) and np.all(np.diff(ys) > 0)


def test_score_reweights_when_a_model_is_missing():
    recipe = {"weights": {"a": 0.75, "b": 0.25}}
    assert blend.score([{"a": 1.0, "b": 0.0}], recipe) == 25
    assert blend.score([{"a": None, "b": 0.0}], recipe) == 100
    assert blend.score([{"a": None}], recipe) is None


def test_measures_and_the_go_line():
    seen = np.array([1.0, 0.8, 0.3, 0.1])
    said = np.array([0.9, 0.5, 0.7, 0.2])
    found = benchmark.measures(said, seen)
    assert found["false_go"] == 0.5 and found["caught"] == 0.5
    assert benchmark.line_catching(said, seen, 1.0) == 0.5


def test_report_codes_become_the_most_cloud_seen():
    assert airports.cover({"skyc1": "FEW", "skyc2": "BKN", "skyc3": "M", "skyc4": "M"}) == 0.875
    assert airports.cover({"skyc1": "CLR"}) == 0
    assert airports.cover({"skyc1": "M"}) is None


def test_star_count_ignores_hot_pixels():
    rng = np.random.default_rng(0)
    image = rng.normal(1000, 10, (512, 512))
    yy, xx = np.mgrid[-4:5, -4:5]
    star = 2000 * np.exp(-(xx ** 2 + yy ** 2) / 8)
    for row in range(150, 390, 40):
        for col in range(150, 390, 60):
            image[row - 4:row + 5, col - 4:col + 5] += star
    for row in range(141, 380, 12):  # hot pixels in the gaps between stars
        for col in (181, 241, 301):
            image[row, col] += 5000
    assert 22 <= subs.count_stars(image) <= 26  # 6 rows of 4 stars


def test_frames_are_judged_against_their_own_setup():
    frames = [{"setup": "a", "stars": n} for n in (200, 190, 210, 195, 40, 120)]
    assert [f["state"] for f in subs.judge(frames)] == ["clear"] * 4 + ["cloudy", "partly"]
    assert subs.judge(frames[:3]) == []


def test_the_live_rule_shares_out_a_missing_model_only_while_half_remains():
    recipe = {"weights": {"a": 0.6, "b": 0.4}}
    cloud = {"a": np.array([1.0, 0.5, np.nan]), "b": np.array([0.0, np.nan, 0.5])}
    said = checks.as_live(cloud, recipe)
    assert np.allclose(said[:2], [0.6, 0.5]) and np.isnan(said[2])
