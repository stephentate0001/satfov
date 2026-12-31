"""Record what each forecast source says for tonight and the coming nights.

Run each afternoon by .github/workflows/weather-log.yml, which lives on main.
Most of these sources cannot be asked for a past forecast later, so each answer
is kept as it was seen. Standard library only: the workflow installs nothing.

    python3 weather/log_forecasts.py OUTPUT_DIR

Writes OUTPUT_DIR/log/YEAR/DATE.json.gz. Running again the same afternoon
fetches only the sources that are still missing.
"""
import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

LAT, LON = 44.39, -79.69  # Barrie town centre
LOCAL = ZoneInfo("America/Toronto")
AGENT = "barrie-astronomy-weather-log"

MODELS = ["best_match", "gem_hrdps_continental", "gem_regional", "gem_global",
          "ncep_hrrr_conus", "gfs_global", "ncep_nbm_conus", "ecmwf_ifs025",
          "ecmwf_aifs025_single", "icon_seamless", "ukmo_seamless", "jma_seamless",
          "meteofrance_seamless", "metno_seamless"]
ENSEMBLES = ["gem_global_ensemble", "ncep_gefs025", "ecmwf_ifs025_ensemble",
             "icon_seamless_eps", "ukmo_global_ensemble_20km"]
VARIABLES = ("cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,"
             "wind_speed_10m,wind_gusts_10m,temperature_2m,dew_point_2m,visibility")
# Environment Canada map layers, read at one point.
GEOMET = ["RDPS_10km_SeeingIndex", "RDPS_10km_SkyTransparencyIndex", "RAQDPS.SFC_PM2.5"]


def get_json(url, params, tries=4, timeout=60):
    full = f"{url}?{urllib.parse.urlencode(params, safe=',:')}"
    for attempt in range(tries):
        try:
            request = urllib.request.Request(full, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == tries - 1:
                raise
        time.sleep(15 * (attempt + 1))


def provided(hourly):
    """Drop the variables a model has no values for."""
    out = {k: v for k, v in hourly.items() if k == "time" or any(x is not None for x in v)}
    if len(out) == 1:
        raise ValueError("no data")
    return out


def open_meteo(url, days, **params):
    data = get_json(url, dict(latitude=LAT, longitude=LON, forecast_days=days,
                              timeformat="unixtime", **params))
    return provided(data["hourly"])


def night_of(now_local):
    """The date whose evening starts the night being planned."""
    return (now_local - timedelta(hours=6)).date()


def night_hours(night, nights=3):
    """The hours from 5 pm to 8 am of this night and the next ones, in UTC."""
    for n in range(nights):
        day = night + timedelta(days=n)
        start = datetime(day.year, day.month, day.day, 17, tzinfo=LOCAL).astimezone(timezone.utc)
        for hour in range(16):
            yield start + timedelta(hours=hour)


def geomet(layer, night):
    values = {}
    for when in night_hours(night):
        stamp = when.strftime("%Y-%m-%dT%H:%M:%SZ")
        try:
            data = get_json("https://geo.weather.gc.ca/geomet", dict(
                service="WMS", version="1.3.0", request="GetFeatureInfo", layers=layer,
                query_layers=layer, crs="EPSG:4326", width=3, height=3, i=1, j=1,
                bbox=f"{LAT - .05},{LON - .05},{LAT + .05},{LON + .05}",
                info_format="application/json", time=stamp), tries=2)
            found = data["features"][0]["properties"]
            values[stamp] = {k: found[k] for k in ("value", "class") if k in found}
        except (ValueError, KeyError, IndexError, OSError):
            continue  # beyond the end of the model run
        time.sleep(0.1)
    if not values:
        raise ValueError("no hours answered")
    return values


def sources(night):
    """Name of each source and how to fetch it."""
    wanted = {}
    for model in MODELS:
        wanted[f"model:{model}"] = lambda m=model: open_meteo(
            "https://api.open-meteo.com/v1/forecast", 7, hourly=VARIABLES, models=m)
    for model in ENSEMBLES:
        wanted[f"ensemble:{model}"] = lambda m=model: open_meteo(
            "https://ensemble-api.open-meteo.com/v1/ensemble", 3, hourly="cloud_cover", models=m)
    wanted["air:cams"] = lambda: open_meteo(
        "https://air-quality-api.open-meteo.com/v1/air-quality", 4,
        hourly="aerosol_optical_depth,pm2_5,dust")
    for layer in GEOMET:
        wanted[f"eccc:{layer}"] = lambda name=layer: geomet(name, night)
    wanted["7timer"] = lambda: get_json("https://www.7timer.info/bin/astro.php",
                                        dict(lon=LON, lat=LAT, ac=0, unit="metric", output="json"))
    return wanted


def main(out_dir, now=None, wanted=None):
    now = now or datetime.now(timezone.utc)
    night = night_of(now.astimezone(LOCAL))
    path = Path(out_dir) / "log" / str(night.year) / f"{night}.json.gz"
    if path.exists():
        record = json.loads(gzip.decompress(path.read_bytes()))
    else:
        record = {"night": str(night), "site": [LAT, LON], "sources": {}}
    wanted = sources(night) if wanted is None else wanted
    missing = {name: fetch for name, fetch in wanted.items() if name not in record["sources"]}
    if not missing:
        print(f"{night}: already logged")
        return 0
    errors = {}
    for name, fetch in missing.items():
        try:
            data = fetch()
        except Exception as error:  # one source down must not lose the others
            errors[name] = f"{type(error).__name__}: {error}"[:200]
            continue
        fetched = datetime.now(timezone.utc).isoformat(timespec="seconds")
        record["sources"][name] = {"fetched": fetched, "data": data}
    record["errors"] = errors
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(record, separators=(",", ":")).encode(), mtime=0))
    print(f"{night}: {len(record['sources'])} sources, {path.stat().st_size // 1024} KB")
    for name, message in errors.items():
        print(f"  failed: {name}: {message}")
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 weather/log_forecasts.py OUTPUT_DIR")
    sys.exit(main(sys.argv[1]))
