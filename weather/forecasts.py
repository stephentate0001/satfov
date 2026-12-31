"""Download what the models said, as they said it, for Barrie.

Open-Meteo's Previous Runs API gives the cloud forecast made 1 to 7 days before
each hour. Requests are small and one at a time, with a long timeout and no quick
retries: a request abandoned by us keeps one of the server's concurrency slots,
and the server then refuses everything for many minutes.

    python3 -m weather.forecasts [NAME ...]

With names (models, or era5), fetches only those, in that order. Writes weather/cache/forecasts/MODEL.json.gz and era5.json.gz. Running it again
fetches only the quarters that are missing.

Data: Open-Meteo (CC BY 4.0) and the weather services whose models it serves.
"""
import gzip
import json
import sys
import time
import urllib.error
from datetime import date, timedelta
from pathlib import Path

from weather.log_forecasts import LAT, LON, get_json

START, END = date(2024, 1, 1), date(2026, 12, 29)
CACHE = Path(__file__).parent / "cache" / "forecasts"
# Models kept out to 7 days, and models kept to 3.
LONG = ["best_match", "ecmwf_ifs025", "ecmwf_ifs025_ensemble_mean", "gem_seamless", "gfs_seamless"]
SHORT = ["gem_hrdps_continental", "gem_regional", "gem_global", "ncep_hrrr_conus", "gfs_global",
         "ncep_nbm_conus", "ecmwf_aifs025_single", "icon_seamless", "ukmo_seamless",
         "jma_seamless", "meteofrance_seamless", "metno_seamless"]


def quarters(start=START, end=END):
    while start <= end:
        month = 3 * ((start.month - 1) // 3) + 4
        after = date(start.year + (month > 12), (month - 1) % 12 + 1, 1)
        yield start, min(after - timedelta(days=1), end)
        start = after


def patient(url, params, waits=(120, 600, 1800)):
    for wait in (*waits, None):
        try:
            return get_json(url, params, tries=1, timeout=600)
        except urllib.error.HTTPError as error:
            if error.code != 429 or wait is None:
                raise
        except (urllib.error.URLError, TimeoutError):
            if wait is None:
                raise
        print(f"  server busy, waiting {wait} s", flush=True)
        time.sleep(wait)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), mtime=0))


def load(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def previous_runs(model, leads):
    out = CACHE / f"{model}.json.gz"
    if out.exists():
        return
    names = [f"cloud_cover_previous_day{n}" for n in range(1, leads + 1)]
    merged = {"time": [], **{name: [] for name in names}}
    for first, last in quarters():
        part = CACHE / "parts" / f"{model}_{first}.json.gz"
        if not part.exists():
            data = patient("https://previous-runs-api.open-meteo.com/v1/forecast", dict(
                latitude=LAT, longitude=LON, hourly=",".join(names), models=model,
                start_date=first, end_date=last, timeformat="unixtime"))
            save(part, data["hourly"])
            time.sleep(1)
        hourly = load(part)
        for name, values in merged.items():
            values.extend(hourly[name])
    save(out, merged)
    have = sum(v is not None for v in merged[names[0]])
    print(f"{model}: {have} of {len(merged['time'])} hours at 1 day ahead", flush=True)


def era5():
    out = CACHE / "era5.json.gz"
    if out.exists():
        return
    merged = {"time": [], "cloud_cover": []}
    for year in range(START.year, END.year + 1):
        data = patient("https://archive-api.open-meteo.com/v1/archive", dict(
            latitude=LAT, longitude=LON, hourly="cloud_cover", models="era5",
            start_date=date(year, 1, 1), end_date=min(date(year, 12, 31), date(2026, 12, 30)),
            timeformat="unixtime"))
        for name in merged:
            merged[name].extend(data["hourly"][name])
        time.sleep(1)
    save(out, merged)
    print(f"era5: {sum(v is not None for v in merged['cloud_cover'])} hours", flush=True)


def main(names=()):
    failed = []
    jobs = {m: lambda m=m: previous_runs(m, 7) for m in LONG}
    jobs.update({m: lambda m=m: previous_runs(m, 3) for m in SHORT})
    jobs["era5"] = era5
    for name in names or jobs:
        job = jobs[name]
        try:
            job()
        except urllib.error.HTTPError as error:
            failed.append(name)
            print(f"{name}: failed, HTTP {error.code} {error.read()[:200]!r}", flush=True)
        except Exception as error:
            failed.append(name)
            print(f"{name}: failed, {type(error).__name__}: {error}", flush=True)
    print("done; failed:", failed or "none")


if __name__ == "__main__":
    main(sys.argv[1:])
