"""The comparisons behind README.md, on top of backtest.py.

Run: python3 analysis/cloud_blend/summary.py FORECAST_DIR METAR_DIR GOES_FILE

"Ranking" is the chance that a clear night was forecast clearer than a cloudy
one, whatever the numbers' lean. "Same go" moves each forecast's go line so it
says go as often as the current forecast does; the line depends only on the
forecasts, not on what the sky did.
"""
import csv, datetime as dt, gzip, random, statistics as st, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import backtest as bt

folder, metar, goes = map(Path, sys.argv[1:4])
obs, prev = bt.airports(metar), bt.past_forecasts(folder)
hours = {d: bt.dark_hours(d) for d in bt.evenings()}
GROUPS = [("nights 1-3", (1, 2, 3)), ("nights 4-7", (4, 5, 6, 7))]
LABELS = {"best_match": "current", "blend": "ECMWF+GEM", "ecmwf_ifs025": "ECMWF", "ensemble": "ECMWF ensemble"}


def site(name):
    out = {}
    with gzip.open(goes, "rt") as f:
        for r in csv.DictReader(f):
            if r["site"] == name and r["cloud7"] and int(r["good"]) >= 25:
                t = dt.datetime.fromisoformat(r["time"].replace("Z", "+00:00"))
                out[int(t.timestamp())] = 100 * float(r["cloud7"])
    return out


def nightly(series, need=0.8):
    return {d: v for d in hours if (v := bt.clear_share(series, hours[d], need)) is not None}


truth = {"GOES": nightly(site("barrie")), "ERA5": nightly(bt.era5(folder), 1.0),
         "Pearson": nightly(obs["CYYZ"]), "Muskoka": nightly(obs["CYQA"])}
fc = {}
for n in bt.LEADS:
    for m in ("best_match", "ecmwf_ifs025", "gem_seamless"):
        fc[m, n] = {d: v for d in hours if (v := bt.clear_share(prev[m, n], hours[d])) is not None}
    e, g = fc["ecmwf_ifs025", n], fc["gem_seamless", n]
    fc["blend", n] = {d: (e[d] + g[d]) / 2 for d in e.keys() & g.keys()}
    fc["ensemble", n] = nightly(prev[bt.ENSEMBLE, n], 1.0)


def auc(f, clear):
    rows = sorted(zip(f, clear))
    i, total, pos = 0, 0.0, 0
    while i < len(rows):
        j = i
        while j < len(rows) and rows[j][0] == rows[i][0]:
            j += 1
        k = sum(r[1] for r in rows[i:j])
        total, pos, i = total + k * (i + j + 1) / 2, pos + k, j
    return (total - pos * (pos + 1) / 2) / (pos * (len(rows) - pos))


def go_line(m, n, nights):
    """The line at which forecast m says go as often as the current one does."""
    count = sum(fc["best_match", n][d] >= bt.CLEAR_ENOUGH for d in nights)
    return sorted((fc[m, n][d] for d in nights), reverse=True)[count - 1]


def measures(m, t, leads, nights, lines):
    rows = []
    for n in leads:
        f = [fc[m, n][d] for d in nights]
        o = [t[d] >= bt.CLEAR_ENOUGH for d in nights]
        go = [x >= bt.CLEAR_ENOUGH for x in f]
        same = [x >= lines[m, n] for x in f]
        rows.append((
            100 * st.fmean(a == b for a, b in zip(go, o)),
            100 * sum(a and b for a, b in zip(go, o)) / sum(o),
            100 * sum(a and not b for a, b in zip(go, o)) / max(sum(go), 1),
            100 * auc(f, o),
            100 * st.fmean(a == b for a, b in zip(same, o))))
    return [st.fmean(col) for col in zip(*rows)]


def difference(m, t, leads, nights, lines, column):
    """95% range of m minus current, resampling whole weeks."""
    weeks = {}
    for d in nights:
        weeks.setdefault((d - bt.FIRST).days // 7, []).append(d)
    blocks, rng, out = list(weeks.values()), random.Random(1), []
    for _ in range(1000):
        sample = [d for w in rng.choices(blocks, k=len(blocks)) for d in w]
        out.append(measures(m, t, leads, sample, lines)[column] - measures("best_match", t, leads, sample, lines)[column])
    out.sort()
    return out[25], out[974]


def table(title, names, tname, leads):
    t = truth[tname]
    nights = set(t)
    for n in leads:
        for m in names:
            nights &= fc[m, n].keys()
    nights = sorted(nights)
    lines = {(m, n): go_line(m, n, nights) for m in names for n in leads}
    base = measures("best_match", t, leads, nights, lines)
    print(f"\n{title} | truth {tname} | {len(nights)} nights {nights[0]}..{nights[-1]} | "
          f"clear {100 * st.fmean(t[d] >= bt.CLEAR_ENOUGH for d in nights):.0f}%")
    print(f"  {'forecast':15} {'right':>6} {'caught':>7} {'falsego':>8} {'ranking':>8} {'same-go right':>14}")
    for m in names:
        v = measures(m, t, leads, nights, lines)
        print(f"  {LABELS[m]:15} {v[0]:6.1f} {v[1]:7.1f} {v[2]:8.1f} {v[3]:8.1f} {v[4]:14.1f}")
        if m != "best_match" and tname in ("GOES", "ERA5"):
            cells = []
            for column, label in ((0, "right"), (3, "ranking"), (4, "same-go right")):
                lo, hi = difference(m, t, leads, nights, lines, column)
                cells.append(f"{label} {v[column] - base[column]:+.1f} [{lo:+.1f}, {hi:+.1f}]")
            print("      vs current: " + " | ".join(cells))


print("Do the satellite and the airport agree at the same place?")
for name, code in (("pearson", "Pearson"), ("muskoka", "Muskoka")):
    s, a = nightly(site(name)), truth[code]
    k = s.keys() & a.keys()
    print(f"  {code:8} n={len(k)} clear nights: satellite {100 * st.fmean(s[d] >= 0.6 for d in k):.0f}% "
          f"airport {100 * st.fmean(a[d] >= 0.6 for d in k):.0f}% | same call "
          f"{100 * st.fmean((s[d] >= 0.6) == (a[d] >= 0.6) for d in k):.0f}%")
for label, leads in GROUPS:
    for tname in truth:
        table(f"2024-2026, {label}", ["best_match", "blend", "ecmwf_ifs025"], tname, leads)
    for tname in ("GOES", "ERA5"):
        table(f"Ensemble mean period, {label}", ["best_match", "blend", "ecmwf_ifs025", "ensemble"], tname, leads)
