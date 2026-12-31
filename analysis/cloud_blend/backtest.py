"""Test a plain average of cloud forecasts for night imaging at Barrie.

Run: python3 analysis/cloud_blend/backtest.py FORECAST_DIR METAR_DIR [GOES_FILE]
FORECAST_DIR holds Open-Meteo past forecasts and ERA5 as saved by
weather/forecasts.py. Airport reports are downloaded into METAR_DIR from the
Iowa Environmental Mesonet. Writes nightly.csv beside this file and prints the
scores. "Night 3" means the forecast issued
3 x 24 hours ahead. A night is the hours with the sun 15 degrees or more below
the horizon, and counts as clear at 60% clear sky, as in the web planner.
"""
import csv, datetime as dt, gzip, json, math, random, statistics as st, sys
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).parent
LAT, LON = 44.39, -79.69
TZ = ZoneInfo("America/Toronto")
FIRST, LAST = dt.date(2024, 1, 1), dt.date(2026, 12, 29)  # evenings scored
MODELS = ["best_match", "ecmwf_ifs025", "gem_seamless", "gfs_seamless"]
ENSEMBLE = "ecmwf_ifs025_ensemble_mean"
LEADS = range(1, 8)
DARK_SUN_DEG, CLEAR_ENOUGH = -15, 0.6
COVER = {"CLR": 0, "SKC": 0, "NSC": 0, "NCD": 0, "FEW": 0.1875, "SCT": 0.4375,
         "BKN": 0.75, "OVC": 1, "VV": 1}


def get(url, path):
    """Download url to path once."""
    if not path.exists():
        with urllib.request.urlopen(url, timeout=600) as res:
            path.write_bytes(res.read())
    return path


def load(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def series(times, values):
    return {t: v for t, v in zip(times, values) if v is not None}


def past_forecasts(folder):
    """{(model, lead): {unixtime: cloud %}} from weather/cache/forecasts."""
    out = {}
    for m in MODELS + [ENSEMBLE]:
        path = folder / f"{m}.json.gz"
        if m == ENSEMBLE and not path.exists():
            continue
        h = load(path)
        for n in LEADS:
            out[m, n] = series(h["time"], h[f"cloud_cover_previous_day{n}"])
    return out


def era5(folder):
    h = load(folder / "era5.json.gz")
    return series(h["time"], h["cloud_cover"])


def goes(path):
    """{unixtime: cloud %} over Barrie from weather/data/goes_cloud.csv.gz."""
    out = {}
    with gzip.open(path, "rt") as f:
        for r in csv.DictReader(f):
            if r["site"] == "barrie" and r["cloud7"] and int(r["good"]) >= 25:
                t = dt.datetime.fromisoformat(r["time"].replace("Z", "+00:00"))
                out[int(t.timestamp())] = 100 * float(r["cloud7"])
    return out


def airports(cache):
    """{station: {unixtime of the hour: cloud %}} from the report nearest each hour."""
    url = ("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=CYYZ&station=CYQA"
           "&data=skyc1&data=skyc2&data=skyc3&data=skyc4&year1=2024&month1=1&day1=1"
           "&year2=2026&month2=12&day2=31&tz=Etc/UTC&format=onlycomma&latlon=no&missing=M"
           "&trace=T&direct=no&report_type=3&report_type=4")
    nearest = {}
    with get(url, cache / "metar.csv").open() as f:
        for r in csv.DictReader(f):
            layers = [COVER[c] for c in (r[f"skyc{i}"].strip() for i in range(1, 5)) if c in COVER]
            if not layers:
                continue
            t = dt.datetime.fromisoformat(r["valid"]).replace(tzinfo=dt.timezone.utc).timestamp()
            hour = int((t + 1800) // 3600 * 3600)
            key = (r["station"], hour)
            if key not in nearest or abs(t - hour) < nearest[key][0]:
                nearest[key] = (abs(t - hour), 100 * max(layers))
    out = {}
    for (station, hour), (_, v) in nearest.items():
        out.setdefault(station, {})[hour] = v
    return out


def sun_altitude(t):
    """Degrees, good to a few tenths (NOAA's low-precision formulae)."""
    d = t / 86400 - 10957.5  # days from J2000
    g = math.radians((357.529 + 0.98560028 * d) % 360)
    lam = math.radians((280.459 + 0.98564736 * d + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g)) % 360)
    eps = math.radians(23.439 - 3.6e-7 * d)
    ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam))
    dec = math.asin(math.sin(eps) * math.sin(lam))
    lst = math.radians((280.46061837 + 360.98564736629 * d + LON) % 360)
    phi = math.radians(LAT)
    return math.degrees(math.asin(math.sin(phi) * math.sin(dec) +
                                  math.cos(phi) * math.cos(dec) * math.cos(lst - ra)))


def dark_hours(evening):
    noon = dt.datetime.combine(evening, dt.time(12), TZ).timestamp()
    return [t for t in (int(noon) + 3600 * i for i in range(24)) if sun_altitude(t) <= DARK_SUN_DEG]


def clear_share(series, hours, need=1.0):
    values = [series[t] for t in hours if t in series]
    return 1 - st.fmean(values) / 100 if values and len(values) >= need * len(hours) else None


def evenings():
    return [FIRST + dt.timedelta(days=i) for i in range((LAST - FIRST).days + 1)]


def climatology(truth):
    """Each night's monthly average clear share, taken from the other years."""
    out = {}
    for d in truth:
        out[d] = st.fmean(v for k, v in truth.items() if k.month == d.month and k.year != d.year)
    return out


def scores(pairs):
    """pairs of (forecast, observed) clear share."""
    go = [o for f, o in pairs if f >= CLEAR_ENOUGH]
    clear = [f for f, o in pairs if o >= CLEAR_ENOUGH]
    return {
        "go": 100 * len(go) / len(pairs),
        "miss": 100 * st.fmean(abs(f - o) for f, o in pairs),
        "bias": 100 * st.fmean(f - o for f, o in pairs),
        "rmse": 100 * math.sqrt(st.fmean((f - o) ** 2 for f, o in pairs)),
        "right": 100 * st.fmean((f >= CLEAR_ENOUGH) == (o >= CLEAR_ENOUGH) for f, o in pairs),
        "false_go": 100 * sum(o < CLEAR_ENOUGH for o in go) / len(go) if go else float("nan"),
        "caught": 100 * sum(f >= CLEAR_ENOUGH for f in clear) / len(clear) if clear else float("nan"),
    }


def interval(per_night):
    """95% range of the mean difference, resampling whole weeks."""
    weeks = {}
    for d, v in per_night.items():
        weeks.setdefault((d - FIRST).days // 7, []).append(v)
    blocks = [(sum(v), len(v)) for v in weeks.values()]
    rng = random.Random(1)
    means = []
    for _ in range(4000):
        sample = rng.choices(blocks, k=len(blocks))
        means.append(sum(total for total, _ in sample) / sum(n for _, n in sample))
    means.sort()
    return st.fmean(per_night.values()), means[100], means[3899]


def main(folder, cache, satellite=None):
    cache.mkdir(parents=True, exist_ok=True)
    obs = airports(cache)
    prev = past_forecasts(folder)
    hourly_truth = {**({"GOES": goes(satellite)} if satellite else {}),
                    **({"ERA5": era5(folder)} if (folder / "era5.json.gz").exists() else {}), "Pearson": obs["CYYZ"], "Muskoka": obs["CYQA"]}
    hours = {d: dark_hours(d) for d in evenings()}

    truth = {name: {d: v for d in hours
                    if (v := clear_share(series, hours[d], 1.0 if name == "ERA5" else 0.8)) is not None}
             for name, series in hourly_truth.items()}
    fc = {}  # (name, lead) -> {evening: clear share}
    for n in LEADS:
        for m in MODELS:
            fc[m, n] = {d: v for d in hours if (v := clear_share(prev[m, n], hours[d])) is not None}
        e, g = fc["ecmwf_ifs025", n], fc["gem_seamless", n]
        fc["blend", n] = {d: (e[d] + g[d]) / 2 for d in e.keys() & g.keys()}
    names = ["best_match", "blend", "ecmwf_ifs025", "gem_seamless", "gfs_seamless"]

    with (HERE / "nightly.csv").open("w", newline="") as f:
        w = csv.writer(f)
        cols = [(m, n) for m in names for n in LEADS]
        w.writerow(["evening"] + [f"clear_{t}" for t in truth] + [f"{m}_night{n}" for m, n in cols])
        for d in hours:
            w.writerow([d] + [round(truth[t][d], 3) if d in truth[t] else "" for t in truth]
                       + [round(fc[c][d], 3) if d in fc[c] else "" for c in cols])

    for tname, t in truth.items():
        clim = climatology(t)
        print(f"\n=== truth: {tname} ({len(t)} nights, {100 * st.fmean(v >= CLEAR_ENOUGH for v in t.values()):.0f}% clear)")
        print(f"{'night':5} {'forecast':14} {'n':>4} {'go':>5} {'miss':>6} {'bias':>6} {'rmse':>6} {'right':>6} {'falsego':>8} {'caught':>7}")
        for n in LEADS:
            common = set(t)
            for m in names:
                common &= fc[m, n].keys()
            common = sorted(common)
            hedged = {d: (fc["best_match", n][d] + clim[d]) / 2 for d in common}
            rows = [(m, fc[m, n]) for m in names] + [("hedged current", hedged), ("monthly avg", clim)]
            for m, series in rows:
                s = scores([(series[d], t[d]) for d in common])
                print(f"{n:<5} {m:14} {len(common):4} {s['go']:5.1f} {s['miss']:6.1f} {s['bias']:6.1f} {s['rmse']:6.1f} "
                      f"{s['right']:6.1f} {s['false_go']:8.1f} {s['caught']:7.1f}")

        print("paired differences from best_match (95% range)")
        for label, m, leads in [("blend, nights 1-3", "blend", range(1, 4)),
                                ("ECMWF, nights 1-3", "ecmwf_ifs025", range(1, 4)),
                                ("ECMWF, nights 4-7", "ecmwf_ifs025", range(4, 8)),
                                ("blend, nights 4-7", "blend", range(4, 8))]:
            common = set(t)
            for k in leads:
                common &= fc[m, k].keys() & fc["best_match", k].keys()
            for year, keep in [("all", sorted(common)), ("2026", [d for d in sorted(common) if d.year == 2026])]:
                for what, f, sign in [("miss", lambda p, o: 100 * abs(p - o), 1),
                                      ("right", lambda p, o: 100 * ((p >= CLEAR_ENOUGH) == (o >= CLEAR_ENOUGH)), 1)]:
                    diff = {d: st.fmean(f(fc[m, k][d], t[d]) - f(fc["best_match", k][d], t[d]) for k in leads)
                            for d in keep}
                    mean, lo, hi = interval(diff)
                    print(f"  {label:18} {year:4} n={len(keep):4} {what:5} {mean:+5.1f} [{lo:+5.1f}, {hi:+5.1f}]")

        if (ENSEMBLE, 1) not in prev:
            continue
        print("ensemble mean, on the nights it was archived")
        for n in LEADS:
            ens = {d: v for d in hours if (v := clear_share(prev[ENSEMBLE, n], hours[d])) is not None}
            common = set(t) & ens.keys()
            for m in ("best_match", "ecmwf_ifs025"):
                common &= fc[m, n].keys()
            common = sorted(common)
            if len(common) < 30:
                print(f"  night {n}: only {len(common)} nights")
                continue
            for m, values in (("best_match", fc["best_match", n]), ("ecmwf_ifs025", fc["ecmwf_ifs025", n]), ("ensemble mean", ens)):
                sc = scores([(values[d], t[d]) for d in common])
                print(f"  night {n} {m:14} n={len(common):4} " + " ".join(f"{k} {v:.1f}" for k, v in sc.items()))


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:4]))
