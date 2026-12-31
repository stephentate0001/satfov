"""Rank the models against the satellite record, then build and judge the blend.

    uv run python -m weather.benchmark

Needs weather/data/goes_cloud.csv.gz (weather.goes) and weather/cache/forecasts
(weather.forecasts). Everything is chosen using nights before 2026; 2026 is only
scored. Writes docs/weather-forecast-tables.md and weather/data/blend.json.
"""
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np

from weather import airports, blend, forecasts

LOCAL = ZoneInfo("America/Toronto")
ROOT = Path(__file__).parent.parent
TABLES = ROOT / "docs" / "weather-forecast-tables.md"
RECIPE = Path(__file__).parent / "data" / "blend.json"
TEST_FROM = date(2026, 1, 1)
DARK = -15  # as the planner
GO = 0.6  # a night is worth going out if this share of it is clear
CURRENT = "best_match"
NAMES = {
    "best_match": "Open-Meteo best match (the site today)",
    "gem_hrdps_continental": "HRDPS (Canada, 2.5 km)", "gem_regional": "RDPS (Canada, 10 km)",
    "gem_global": "GDPS (Canada, global)", "gem_seamless": "Canada, joined (HRDPS to GDPS)",
    "ncep_hrrr_conus": "HRRR (US, 3 km)", "gfs_global": "GFS (US, global)",
    "gfs_seamless": "US, joined (HRRR to GFS)", "ncep_nbm_conus": "NBM (US blend)",
    "ecmwf_ifs025": "ECMWF IFS", "ecmwf_ifs025_ensemble_mean": "ECMWF ensemble mean",
    "ecmwf_aifs025_single": "ECMWF AIFS (AI)", "icon_seamless": "ICON (Germany)",
    "ukmo_seamless": "UK Met Office", "jma_seamless": "JMA (Japan)",
    "meteofrance_seamless": "Météo-France", "metno_seamless": "MET Norway",
}
# Joined series repeat their parts, so the fit is offered the parts only.
JOINED = {"best_match", "gem_seamless", "gfs_seamless"}


def read_hours():
    """Dark hours with a satellite reading: (times, nights, truth)."""
    rows = [r for r in airports.read_truth()
            if r["site"] == "barrie" and float(r["sun_alt"]) <= DARK
            and r["cloud7"] != "" and int(r["good"]) >= 25
            and (r["when"].astimezone(LOCAL) - timedelta(hours=12)).date() >= forecasts.START]
    rows.sort(key=lambda r: r["when"])
    times = np.array([int(r["when"].timestamp()) for r in rows])
    nights = np.array([(r["when"].astimezone(LOCAL) - timedelta(hours=12)).date() for r in rows])
    return times, nights, np.array([float(r["cloud7"]) for r in rows])


def series(model, lead, times):
    """The model's cloud share for each hour, NaN where it has none."""
    path = forecasts.CACHE / f"{model}.json.gz"
    out = np.full(len(times), np.nan)
    if not path.exists():
        return out
    data = forecasts.load(path)
    name = "cloud_cover" if lead is None else f"cloud_cover_previous_day{lead}"
    if name not in data:
        return out
    value = {t: v for t, v in zip(data["time"], data[name]) if v is not None}
    return np.array([value[t] / 100 if t in value else np.nan for t in times])


class Record:
    """The nights, and how to turn hourly cloud into a clear share per night."""

    def __init__(self, times, nights, truth):
        self.times, self.truth = times, truth
        self.dates, self.index = np.unique(nights, return_inverse=True)
        self.hours = np.bincount(self.index)
        self.seen = self.clear_share(truth)
        self.test = np.array([d >= TEST_FROM for d in self.dates])

    def clear_share(self, cloud):
        """Per night; NaN unless every one of its hours has a value."""
        missing = np.bincount(self.index, np.isnan(cloud))
        total = np.bincount(self.index, np.nan_to_num(cloud))
        return np.where(missing == 0, 1 - total / self.hours, np.nan)


def measures(said, seen, line=GO):
    go, good = said >= line, seen >= GO
    return {"n": len(said),
            "rmse": 100 * float(np.sqrt(np.mean((said - seen) ** 2))),
            "mae": 100 * float(np.mean(np.abs(said - seen))),
            "bias": 100 * float(np.mean(said - seen)),
            "false_go": float(np.mean(~good[go])) if go.any() else float("nan"),
            "caught": float(np.mean(go[good])) if good.any() else float("nan"),
            "gos": int(go.sum()), "good": int(good.sum())}


def line_catching(said, seen, at_least):
    """The highest go line that still catches this share of the good nights."""
    good = seen >= GO
    for line in np.arange(0.95, 0.0, -0.01):
        if np.mean(said[good] >= line) >= at_least:
            return round(float(line), 2)
    return 0.01


def interval(nights, statistic, draws=2000, block=7):
    """90% range of statistic(night indices), resampling week-long blocks."""
    rng = np.random.default_rng(1)
    blocks = [nights[i:i + block] for i in range(0, len(nights), block)]
    found = [statistic(np.concatenate([blocks[k] for k in rng.integers(0, len(blocks), len(blocks))]))
             for _ in range(draws)]
    return float(np.nanpercentile(found, 5)), float(np.nanpercentile(found, 95))


def table(header, rows):
    lines = ["| " + " | ".join(header) + " |", "|" + " --- |" * len(header)]
    lines += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    return "\n".join(lines) + "\n"


def percent(share):
    return "-" if np.isnan(share) else f"{share:.0%}"


def row(name, m, n=True):
    cells = [name, f"{m['rmse']:.1f}", f"{m['mae']:.1f}", f"{m['bias']:+.1f}",
             percent(m["false_go"]), percent(m["caught"])]
    return cells + ([m["n"]] if n else [])


HEAD = ["Source", "Error (rms)", "Error (mean)", "Lean", "False go", "Good nights caught", "Nights"]


def coverage(record, share):
    have = ~np.isnan(share)
    return min(have[~record.test].mean(), have[record.test].mean())


def rank(record, shares, mask):
    """Sources with nearly full cover, scored on the nights all of them have."""
    core = [m for m, s in shares.items() if coverage(record, s) >= 0.9]
    common = mask & np.all([~np.isnan(shares[m]) for m in core], axis=0)
    scored = {m: measures(shares[m][common], record.seen[common]) for m in core}
    return sorted(core, key=lambda m: scored[m]["rmse"]), scored, common


def equal_blend(record, cloud, pool, fit):
    """Add the model that helps the plain average most, until none helps."""
    chosen, best = [], np.inf
    while True:
        trials = {}
        for m in pool:
            if m not in chosen:
                share = record.clear_share(np.mean([cloud[k] for k in [*chosen, m]], axis=0))
                use = fit & ~np.isnan(share)
                trials[m] = np.sqrt(np.mean((share[use] - record.seen[use]) ** 2))
        if not trials or min(trials.values()) > best - 0.001:
            return chosen
        pick = min(trials, key=trials.get)
        chosen.append(pick)
        best = trials[pick]


def recipes(record, cloud, pool, fit):
    """The three kinds of blend, each fitted on the nights in fit."""
    hours = fit[record.index] & np.all([~np.isnan(cloud[m]) for m in pool], axis=0)
    x = np.stack([cloud[m][hours] for m in pool], axis=1)
    truth = record.truth[hours]
    members = equal_blend(record, cloud, pool, fit)
    equal = {"weights": {m: 1 / len(members) for m in members}}
    weights = blend.fit_weights(x, truth)
    weighted = {"weights": {m: float(w) for m, w in zip(pool, weights) if w > 0.005}}
    mixed = apply(weighted, cloud)[hours]
    calibrated = dict(weighted, curve=blend.isotonic(mixed, truth))
    return {"Plain average": equal, "Weighted": weighted, "Weighted and calibrated": calibrated}


def apply(recipe, cloud):
    """Hourly expected cloud; NaN where any model in the recipe is missing."""
    mixed = sum(w * cloud[m] for m, w in recipe["weights"].items()) / sum(recipe["weights"].values())
    if "curve" in recipe:
        mixed = np.where(np.isnan(mixed), np.nan, np.interp(np.nan_to_num(mixed), *recipe["curve"]))
    return mixed


def cross_validated(record, cloud, pool):
    """Each blend's error on training quarters it was not fitted to."""
    quarter = np.array([(d.year, (d.month - 1) // 3) for d in record.dates])
    shared = ~np.isnan(record.clear_share(sum(cloud[m] for m in pool)))
    errors = {}
    for q in sorted({tuple(x) for x in quarter[~record.test]}):
        held = np.all(quarter == q, axis=1) & ~record.test
        for name, recipe in recipes(record, cloud, pool, ~record.test & ~held).items():
            share = record.clear_share(apply(recipe, cloud))
            use = held & shared
            errors.setdefault(name, []).extend((share[use] - record.seen[use]) ** 2)
    return {name: 100 * float(np.sqrt(np.mean(e))) for name, e in errors.items()}


def lead_report(record, lead, out):
    cloud = {m: series(m, lead, record.times) for m in NAMES}
    shares = {m: record.clear_share(c) for m, c in cloud.items()}
    shares = {m: s for m, s in shares.items() if not np.isnan(s).all()}
    train, test = ~record.test, record.test
    word = "1 day" if lead == 1 else f"{lead} days"
    out.append(f"\n## Forecasts made {word} ahead\n")

    for label, mask in (("2024 and 2025", train), ("2026", test)):
        order, scored, common = rank(record, shares, mask)
        out.append(f"\n### {label}: {common.sum()} nights that every source below covers\n")
        out.append(table(HEAD[:-1], [row(NAMES[m], scored[m], n=False) for m in order]))

    core = rank(record, shares, train)[0]
    partial = [m for m in shares if m not in core]
    if partial:
        out.append("\n### Sources with gaps or a late start, against the site today on the same nights\n")
        rows = []
        for m in partial:
            use = ~np.isnan(shares[m]) & ~np.isnan(shares[CURRENT])
            mine = measures(shares[m][use], record.seen[use])
            theirs = measures(shares[CURRENT][use], record.seen[use])
            rows.append([NAMES[m], f"{mine['rmse']:.1f}", f"{theirs['rmse']:.1f}",
                         f"{mine['false_go']:.0%}", f"{theirs['false_go']:.0%}", int(use.sum())])
        out.append(table(["Source", "Error (rms)", "Site today", "False go", "Site today", "Nights"], rows))

    pool = [m for m in core if m not in JOINED]
    cv = cross_validated(record, cloud, pool)
    fitted = recipes(record, cloud, pool, train)
    chosen = min(cv, key=cv.get)
    out.append(f"\n### Blends (chosen on 2024 and 2025: **{chosen}**)\n")
    rows = []
    for name, recipe in fitted.items():
        parts = ", ".join(f"{NAMES[m].split(' (')[0]} {w:.0%}" for m, w in
                          sorted(recipe["weights"].items(), key=lambda kv: -kv[1]))
        rows.append([name, f"{cv[name]:.1f}", parts])
    out.append(table(["Blend", "Error on held-out quarters before 2026", "Made of"], rows))
    return cloud, shares, fitted, chosen


def hedge(today, usual, seen, fit):
    """How much of today's forecast to keep, the rest being the usual for the month."""
    keep = np.linspace(0, 1, 101)
    errors = [np.mean((k * today[fit] + (1 - k) * usual[fit] - seen[fit]) ** 2) for k in keep]
    return float(keep[int(np.argmin(errors))])


def verdict(record, cloud, shares, recipe, out):
    """Judge the chosen blend on 2026 against today's method and two controls."""
    mine = record.clear_share(apply(recipe, cloud))
    today = shares[CURRENT]
    train, test = ~record.test, record.test
    both = ~np.isnan(mine) & ~np.isnan(today)
    fit, judge = train & both, test & both
    seen = record.seen

    # Baselines that need no forecast.
    month = np.array([d.month for d in record.dates])
    usual = np.array([seen[train & (month == d.month)].mean() for d in record.dates])
    last = np.full(len(record.dates), np.nan)
    for i in range(1, len(record.dates)):
        if record.dates[i] - record.dates[i - 1] == timedelta(days=1):
            last[i] = seen[i - 1]
    judge = judge & ~np.isnan(last)

    # Controls: what calibrating, or hedging, today's forecast would do by itself.
    hours = fit[record.index] & ~np.isnan(cloud[CURRENT])
    curve = blend.isotonic(cloud[CURRENT][hours], record.truth[hours])
    calibrated = record.clear_share(apply({"weights": {CURRENT: 1}, "curve": curve}, cloud))
    keep = hedge(today, usual, seen, fit)
    hedged = keep * today + (1 - keep) * usual

    # Each forecast's go line is set on 2024-25 to catch as many good nights as today's does.
    caught = measures(today[fit], seen[fit])["caught"]
    systems = {"**The blend**": mine, "Site today": today,
               "Control: site today, calibrated the same way": calibrated,
               f"Control: {keep:.0%} site today, {1 - keep:.0%} usual for the month": hedged,
               "Usual for the month": usual, "Same as last night": last}
    lines = {name: line_catching(said[fit], seen[fit], caught) if name != "Site today" else GO
             for name, said in systems.items() if name not in ("Usual for the month", "Same as last night")}

    out.append(f"\n### 2026, the year the fitting never saw ({judge.sum()} nights)\n")
    rows = []
    for name, said in systems.items():
        plain = measures(said[judge], seen[judge])
        cells = [name, f"{plain['rmse']:.1f}", f"{plain['mae']:.1f}", f"{plain['bias']:+.1f}",
                 percent(plain["false_go"]), percent(plain["caught"])]
        if name in lines:
            matched = measures(said[judge], seen[judge], lines[name])
            cells += [f"{lines[name] * 100:.0f}", f"{matched['false_go']:.0%}", f"{matched['caught']:.0%}"]
        else:
            cells += ["-", "-", "-"]
        rows.append(cells)
    out.append(table(["Source", "Error (rms)", "Error (mean)", "Lean", "False go at 60",
                      "Caught at 60", "Matched go line", "False go there", "Caught there"], rows))

    nights = np.nonzero(judge)[0]
    for name in list(systems)[1:4]:
        said, line, mine_line = systems[name], lines[name], lines["**The blend**"]

        def error(i):
            return 1e4 * np.mean((mine[i] - seen[i]) ** 2 - (said[i] - seen[i]) ** 2)

        def false_go(i):
            return 100 * (np.mean(seen[i][mine[i] >= mine_line] < GO)
                          - np.mean(seen[i][said[i] >= line] < GO))

        out.append(f"\n- Blend minus *{name.lower()}*: squared error {error(nights):+.0f} "
                   f"(90% range {interval(nights, error)[0]:+.0f} to {interval(nights, error)[1]:+.0f}); "
                   f"false go at the matched lines {false_go(nights):+.1f} points "
                   f"(90% range {interval(nights, false_go)[0]:+.1f} to {interval(nights, false_go)[1]:+.1f}). "
                   "Below zero favours the blend.")
    out.append("")
    line = lines["**The blend**"]

    for label, months in (("Lake-effect months (November to February)", (11, 12, 1, 2)),
                          ("March to October", tuple(range(3, 11)))):
        use = judge & np.isin(month, months)
        out.append(f"\n**{label}, 2026** ({use.sum()} nights)\n")
        out.append(table(HEAD[:-1], [row("The blend", measures(mine[use], record.seen[use]), n=False),
                                     row("Site today", measures(today[use], record.seen[use]), n=False)]))

    out.append("\n### Does a score mean what it says? (2026)\n")
    rows = []
    for low_, high_ in ((0, 20), (20, 40), (40, 60), (60, 80), (80, 101)):
        cells = [f"{low_} to {min(high_, 100)}"]
        for said in (mine, today):
            use = judge & (100 * said >= low_) & (100 * said < high_)
            cells += [int(use.sum()), f"{record.seen[use].mean():.0%}" if use.any() else "-"]
        rows.append(cells)
    out.append(table(["Score", "Blend: nights", "Sky was clear", "Site today: nights", "Sky was clear"], rows))
    return line


def main():
    record = Record(*read_hours())
    out = ["# Weather forecast benchmark: tables", "",
           "Generated by `uv run python -m weather.benchmark`; do not edit by hand.",
           f"Truth: GOES cloud mask over Barrie, dark hours (Sun below {DARK} degrees), "
           f"{record.dates[0]} to {record.dates[-1]}.",
           "", "- **Error** is the difference between forecast and measured clear share of a night, "
           "in points out of 100. **Lean** above zero means too hopeful.",
           f"- **Go** means at least {GO:.0%} of the night clear. **False go**: of the nights called go, "
           "the share that were not. **Good nights caught**: of the nights that were good, the share called go.",
           f"- Over the whole record {np.mean(record.seen >= GO):.0%} of nights were good."]
    recipe = {"made_from": [str(record.dates[0]), str(TEST_FROM - timedelta(days=1))]}
    for lead, key in ((1, "near"), (3, "far")):
        cloud, shares, fitted, chosen = lead_report(record, lead, out)
        line = verdict(record, cloud, shares, fitted[chosen], out)
        # go_at is the site's usual 60; strict_go_at catches no more good nights than today does.
        recipe[key] = dict(fitted[chosen], kind=chosen, go_at=round(GO * 100),
                           strict_go_at=round(line * 100))
    TABLES.write_text("\n".join(out) + "\n")
    RECIPE.write_text(json.dumps(recipe, indent=1) + "\n")
    print(f"wrote {TABLES.relative_to(ROOT)} and {RECIPE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
