"""Print the clear-sky score for tonight and the nights after it.

    uv run python -m weather.score [LAT LON]

Uses the blend in weather/data/blend.json, fitted for Barrie. Elsewhere the
same weights apply but have not been checked.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from satfov.geometry import Observer, Times
from satfov.sun import sun_elevation_deg
from weather import blend
from weather.log_forecasts import LAT, LON, get_json, night_of

LOCAL = ZoneInfo("America/Toronto")
RECIPE = Path(__file__).parent / "data" / "blend.json"
NIGHTS = 7
NEAR_NIGHTS = 2  # after these the fine-scale models run out
DARK = -15


def dark_hours(night, lat, lon):
    start = datetime(night.year, night.month, night.day, 12, tzinfo=LOCAL).astimezone(timezone.utc)
    times = [start + timedelta(hours=n) for n in range(24)]
    altitude = sun_elevation_deg(Observer(lat, lon), Times.from_unix([t.timestamp() for t in times]))
    return [int(t.timestamp()) for t, a in zip(times, altitude) if a <= DARK]


def fetch(models, lat, lon):
    """{model: {unix time: cloud share}}"""
    found = {}
    for model in sorted(models):
        hourly = get_json("https://api.open-meteo.com/v1/forecast", dict(
            latitude=round(lat, 2), longitude=round(lon, 2), hourly="cloud_cover", models=model,
            forecast_days=NIGHTS + 1, timeformat="unixtime"))["hourly"]
        found[model] = {t: v / 100 for t, v in zip(hourly["time"], hourly["cloud_cover"])
                        if v is not None}
    return found


def longest_clear(cloud):
    """The most dark hours in a row expected to be at least three quarters clear."""
    best = run = 0
    for c in cloud:
        run = run + 1 if c <= 0.25 else 0
        best = max(best, run)
    return best


def night_report(hours, forecast, recipe):
    values = [{m: forecast[m].get(t) for m in recipe["weights"]} for t in hours]
    score = blend.score(values, recipe)
    if score is None:
        return None
    alone = [100 * (1 - sum(v[m] for v in values) / len(values))
             for m in recipe["weights"] if all(v[m] is not None for v in values)]
    return {"score": score, "go": score >= recipe["go_at"],
            "spell": longest_clear([blend.expected_cloud(v, recipe) for v in values]),
            "range": (round(min(alone)), round(max(alone))) if alone else None,
            "dark": len(hours)}


def main(lat=LAT, lon=LON):
    recipes = json.loads(RECIPE.read_text())
    forecast = fetch(set(recipes["near"]["weights"]) | set(recipes["far"]["weights"]), lat, lon)
    tonight = night_of(datetime.now(LOCAL))
    print(f"{'night':12}{'score':>6}  {'':3}{'longest clear':>14}  models alone say")
    for n in range(NIGHTS):
        night = tonight + timedelta(days=n)
        recipe = recipes["near" if n < NEAR_NIGHTS else "far"]
        found = night_report(dark_hours(night, lat, lon), forecast, recipe)
        if found is None:
            print(f"{night}   not forecast")
            continue
        spread = "-" if not found["range"] else f"{found['range'][0]} to {found['range'][1]}% clear"
        print(f"{night!s:12}{found['score']:>6}  {'go' if found['go'] else '':3}"
              f"{found['spell']:>8} of {found['dark']:<3}  {spread}")


if __name__ == "__main__":
    main(*map(float, sys.argv[1:3]))
