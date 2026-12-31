import gzip
import json
from datetime import date, datetime, timezone

from weather import log_forecasts as log

AFTERNOON = datetime(2026, 12, 30, 20, 23, tzinfo=timezone.utc)  # 3:23 pm in Barrie


def read(folder):
    return json.loads(gzip.decompress((folder / "log" / "2026" / "2026-12-30.json.gz").read_bytes()))


def broken():
    raise OSError("no route")


def test_a_late_run_still_belongs_to_the_evening():
    assert log.night_of(datetime(2026, 12, 30, 15, 23)) == date(2026, 12, 30)
    assert log.night_of(datetime(2026, 12, 31, 1, 0)) == date(2026, 12, 30)


def test_night_hours_run_from_5pm_across_a_clock_change():
    hours = list(log.night_hours(date(2026, 3, 7), nights=2))
    assert len(hours) == 32
    assert hours[0].hour == 22  # 5 pm in winter
    assert hours[16].hour == 21  # 5 pm after the clocks go forward


def test_one_failed_source_keeps_the_others(tmp_path):
    code = log.main(tmp_path, AFTERNOON, {"a": lambda: {"x": 1}, "b": broken})
    record = read(tmp_path)
    assert code == 1
    assert record["sources"]["a"]["data"] == {"x": 1}
    assert "no route" in record["errors"]["b"]


def test_a_second_run_fetches_only_what_is_missing(tmp_path):
    log.main(tmp_path, AFTERNOON, {"a": lambda: {"x": 1}, "b": broken})
    code = log.main(tmp_path, AFTERNOON, {"a": broken, "b": lambda: {"x": 2}})
    record = read(tmp_path)
    assert code == 0
    assert record["sources"]["a"]["data"] == {"x": 1}
    assert record["sources"]["b"]["data"] == {"x": 2}
    assert record["errors"] == {}
