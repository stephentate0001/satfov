"""Draw the report's figures and print the numbers it quotes.

    uv run --group weather --with matplotlib python -m weather.figures

Needs weather/cache/forecasts (weather.forecasts), weather/data/goes_cloud.csv.gz
and weather/data/blend.json. Airport reports are downloaded if missing. The
sub-exposure totals are printed only where weather.subs has been run.
Writes docs/figures/weather/*.png.
"""
import csv
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from weather import airports, benchmark as bench, blend, forecasts, subs  # noqa: E402

ROOT = Path(__file__).parent.parent
OUT = ROOT / "docs" / "figures" / "weather"
PEER = ROOT / "analysis" / "cloud_blend" / "nightly.csv"
BLUE, ORANGE, AQUA, GREY = "#257de0", "#f47230", "#00b894", "#9a9a96"
INK, SOFT, GRID = "#191919", "#666666", "#e6e6e3"

plt.rcParams.update({
    "figure.dpi": 160, "savefig.dpi": 160, "font.size": 9.5, "text.color": INK,
    "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": SOFT, "axes.edgecolor": GRID,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID,
    "grid.linewidth": 0.8, "axes.axisbelow": True, "xtick.major.size": 0, "ytick.major.size": 0,
    "legend.frameon": False, "lines.linewidth": 1.8, "axes.titlesize": 10.5,
    "axes.titlelocation": "left",
})

SHORT = {m: n.split(" (")[0] for m, n in bench.NAMES.items()}
SHORT.update(best_match="Site today", gem_seamless="Canada, joined", gfs_seamless="US, joined",
             gem_regional="RDPS", gem_global="GDPS", ncep_hrrr_conus="HRRR",
             gem_hrdps_continental="HRDPS", ncep_nbm_conus="NBM", gfs_global="GFS")


def save(fig, name):
    OUT.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUT / f"{name}.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)


def say(title, *lines):
    print(f"\n## {title}")
    for line in lines:
        print(line)


# Figure 1: what data there is, and which years were used for what.
def coverage_figure(record):
    months = [date(y, m, 1) for y in (2024, 2025, 2026) for m in range(1, 13)]
    month_of = np.array([datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m") for t in record.times])
    rows = [("Satellite record (truth)", [True] * len(months), INK)]
    for model in ["best_match", "gem_hrdps_continental", "gem_regional", "gem_global",
                  "ncep_hrrr_conus", "gfs_global", "icon_seamless", "meteofrance_seamless",
                  "ecmwf_ifs025", "metno_seamless", "jma_seamless", "ukmo_seamless",
                  "ncep_nbm_conus", "ecmwf_aifs025_single", "ecmwf_ifs025_ensemble_mean"]:
        have = ~np.isnan(bench.series(model, 1, record.times))
        rows.append((SHORT.get(model, model), [bool(have[month_of == m.strftime("%Y-%m")].mean() > 0.5)
                                               for m in months], BLUE))
    fig, ax = plt.subplots(figsize=(9, 4.8))
    for i, (name, present, colour) in enumerate(rows):
        for month, there in zip(months, present):
            if there:
                ax.barh(i, 31, left=mdates.date2num(month), height=0.62, color=colour, linewidth=0)
    ax.set_yticks(range(len(rows)), [r[0] for r in rows])
    ax.invert_yaxis()
    ax.grid(axis="y", visible=False)
    ax.xaxis.set_major_locator(mdates.MonthLocator(bymonth=(1, 7)))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %Y"))
    ax.set_xlim(date(2024, 1, 1), date(2027, 1, 1))
    ax.axvspan(date(2026, 1, 1), date(2027, 1, 1), color=ORANGE, alpha=0.12, linewidth=0)
    ax.text(date(2025, 1, 1), -1.1, "used to fit and choose", ha="center", color=SOFT)
    ax.text(date(2026, 7, 1), -1.1, "held back for the test", ha="center", color=INK)
    save(fig, "fig1-coverage")


# Figure 2: how often the sky at Barrie is clear, by month.
def month_figure(record):
    month = np.array([d.month for d in record.dates])
    year = np.array([d.year for d in record.dates])
    mean = [100 * record.seen[month == m].mean() for m in range(1, 13)]
    fig, ax = plt.subplots(figsize=(9, 3.4))
    ax.bar(range(1, 13), mean, width=0.66, color=BLUE, label="average of the three years")
    for y, marker in ((2024, "o"), (2025, "s"), (2026, "^")):
        ax.plot(range(1, 13),
                [100 * record.seen[(month == m) & (year == y)].mean() for m in range(1, 13)],
                marker, color=INK, markersize=4, alpha=0.55, linestyle="none", label=str(y))
    names = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    ax.set_xticks(range(1, 13), [f"{n}\n{v:.0f}%" for n, v in zip(names, mean)])
    ax.set_ylabel("dark hours clear (%)")
    ax.grid(axis="x", visible=False)
    ax.legend(ncols=4, loc="upper left")
    ax.set_ylim(0, 80)
    save(fig, "fig2-months")
    say("Clear share of dark hours by month (mean of nights)",
        ", ".join(f"{m:.0f}" for m in mean))


# Figure 3: each model on its own, 1 day ahead.
def model_figure(record, shares):
    order, train, _ = bench.rank(record, shares, ~record.test)
    _, test, _ = bench.rank(record, shares, record.test)
    fig, (a, b) = plt.subplots(1, 2, figsize=(9, 4.6), sharey=True,
                               gridspec_kw={"width_ratios": [1.2, 1]})
    y = range(len(order))
    for ax, key, title in ((a, "rmse", "Error (points; lower is better)"),
                           (b, "bias", "Lean (points; above 0 is too hopeful)")):
        for i, m in enumerate(order):
            ax.plot([train[m][key], test[m][key]], [i, i], color=GRID, linewidth=3, zorder=1)
        ax.plot([train[m][key] for m in order], y, "o", color=BLUE, label="2024 and 2025",
                markersize=7, linestyle="none", zorder=3)
        ax.plot([test[m][key] for m in order], y, "D", color=ORANGE, label="2026",
                markersize=6, linestyle="none", zorder=3)
        ax.set_title(title)
    b.axvline(0, color=SOFT, linewidth=1)
    a.set_yticks(list(y), [SHORT[m] for m in order])
    a.invert_yaxis()
    fig.legend(*a.get_legend_handles_labels(), loc="upper center", ncols=2, bbox_to_anchor=(0.5, 1.03))
    save(fig, "fig3-models")


# Figure 4: the trade between catching good nights and being sent out for nothing.
def tradeoff_figure(systems, seen, mask, marks):
    fig, ax = plt.subplots(figsize=(7.5, 4.6))
    for name, said, colour, style in systems:
        points = []
        for line in np.arange(0.02, 0.99, 0.01):
            m = bench.measures(said[mask], seen[mask], line)
            if m["gos"] >= 15:
                points.append((100 * m["caught"], 100 * m["false_go"]))
        points = np.array(points)
        ax.plot(points[:, 0], points[:, 1], style, color=colour, label=name)
    for name, said, line, colour, filled in marks:
        m = bench.measures(said[mask], seen[mask], line)
        x, y = 100 * m["caught"], 100 * m["false_go"]
        ax.plot(x, y, "o", markersize=8, color=colour, markerfacecolor=colour if filled else "white",
                markeredgewidth=1.8)
        ax.annotate(f"{name}\n{x:.0f}% caught, {y:.0f}% wrong", (x, y), textcoords="offset points",
                    xytext=(8, -22) if colour == BLUE else (-112, 12), color=INK, fontsize=8.5)
    ax.set_xlabel("good nights caught (%)  →  better")
    ax.set_ylabel("“go” nights that were not (%)  ↓  better")
    ax.legend(loc="upper left")
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 45)
    save(fig, "fig4-tradeoff")


# Figure 5: does a score of 70 mean 70% clear?
def reliability_figure(systems, seen, mask):
    fig, ax = plt.subplots(figsize=(5.6, 4.6))
    ax.plot([0, 100], [0, 100], color=GREY, linestyle="--", linewidth=1.2, label="perfect")
    edges = [(0, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 1.01)]
    drawn = []
    for name, said, colour, marker in systems:
        xs, ys, ns = [], [], []
        for low, high in edges:
            use = mask & (said >= low) & (said < high)
            xs.append(100 * said[use].mean())
            ys.append(100 * seen[use].mean())
            ns.append(int(use.sum()))
        ax.plot(xs, ys, marker + "-", color=colour, markersize=6, label=name)
        drawn.append(list(zip(xs, ys, ns)))
        say(f"Reliability, {name}", "; ".join(f"said {x:.0f} saw {y:.0f} (n={n})"
                                            for x, y, n in zip(xs, ys, ns)))
    for pair in zip(*drawn):
        top = max(range(len(pair)), key=lambda i: pair[i][1])
        for i, (x, y, n) in enumerate(pair):
            ax.annotate(str(n), (x, y), textcoords="offset points", fontsize=8, color=SOFT,
                        xytext=(-14, 6) if i == top else (5, -12))
    ax.set_xlabel("score given (mean in bin)")
    ax.set_ylabel("dark hours that were clear (%)")
    ax.legend(loc="upper left")
    ax.set_aspect("equal")
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    save(fig, "fig5-reliability")


# Figure 6: how error grows with the number of days ahead.
def lead_figure(record, recipes):
    cloud = {lead: {m: bench.series(m, lead, record.times) for m in bench.NAMES} for lead in range(1, 8)}
    share = {(m, lead): record.clear_share(cloud[lead][m]) for lead in range(1, 8)
             for m in ("best_match", "ecmwf_ifs025_ensemble_mean", "ecmwf_ifs025")}
    blends = {1: record.clear_share(bench.apply(recipes["near"], cloud[1])),
              3: record.clear_share(bench.apply(recipes["far"], cloud[3]))}
    month = np.array([d.month for d in record.dates])
    usual = np.array([record.seen[~record.test & (month == d.month)].mean() for d in record.dates])
    common = record.test & np.all([~np.isnan(s) for s in [*share.values(), *blends.values()]], axis=0)
    fig, ax = plt.subplots(figsize=(8, 4.2))
    rows = []
    for name, key, colour, marker in (("Site today", "best_match", ORANGE, "o"),
                                      ("ECMWF ensemble mean", "ecmwf_ifs025_ensemble_mean", AQUA, "s")):
        found = [bench.measures(share[key, lead][common], record.seen[common]) for lead in range(1, 8)]
        ax.plot(range(1, 8), [m["rmse"] for m in found], marker + "-", color=colour, label=name)
        rows.append((name, found))
    mine = {lead: bench.measures(s[common], record.seen[common]) for lead, s in blends.items()}
    ax.plot(list(mine), [m["rmse"] for m in mine.values()], "D", color=BLUE, markersize=9,
            label="The blend (tested at 1 and 3 days only)", linestyle="none")
    flat = bench.measures(usual[common], record.seen[common])
    ax.axhline(flat["rmse"], color=GREY, linestyle="--", label="Usual for the month (no forecast)")
    ax.set_xlabel("days ahead")
    ax.set_ylabel("error of the night's clear share (points)")
    ax.set_xticks(range(1, 8))
    ax.set_ylim(15, 45)
    ax.legend(loc="upper left")
    save(fig, "fig6-lead")
    lines = [f"{int(common.sum())} nights, {record.dates[common][0]} to {record.dates[common][-1]}"]
    for name, found in rows:
        lines.append(f"{name}: rmse " + " ".join(f"{m['rmse']:.1f}" for m in found))
        right = []
        for lead in range(1, 8):
            s = share["best_match" if name == "Site today" else "ecmwf_ifs025_ensemble_mean", lead]
            right.append(np.mean((s[common] >= 0.6) == (record.seen[common] >= 0.6)))
        lines.append(f"{name}: right " + " ".join(f"{100 * r:.0f}" for r in right))
    lines.append("blend: rmse " + " ".join(f"day{k} {m['rmse']:.1f}" for k, m in mine.items()))
    lines.append(f"usual: rmse {flat['rmse']:.1f}; never-go is right "
                 f"{100 * np.mean(record.seen[common] < 0.6):.0f}%")
    say("Lead time, same nights", *lines)


# Figure 7: the other session's fixed average, judged four ways.
def judges_figure():
    with PEER.open() as f:
        rows = list(csv.DictReader(f))
    truths = [("GOES", "Satellite,\nBarrie"), ("ERA5", "ERA5 model,\nBarrie"),
              ("Pearson", "Airport,\nToronto"), ("Muskoka", "Airport,\nMuskoka")]
    found = {}
    for truth, _ in truths:
        columns = [f"{m}_night{n}" for m in ("best_match", "blend", "ecmwf_ifs025") for n in (1, 2, 3)]
        use = [r for r in rows if r[f"clear_{truth}"] and all(r[c] for c in columns)]
        seen = np.array([float(r[f"clear_{truth}"]) >= 0.6 for r in use])
        for m in ("best_match", "blend"):
            right, wrong = [], []
            for n in (1, 2, 3):
                go = np.array([float(r[f"{m}_night{n}"]) >= 0.6 for r in use])
                right.append(np.mean(go == seen))
                wrong.append(np.mean(~seen[go]))
            found[truth, m] = 100 * np.mean(right), 100 * np.mean(wrong), len(use)
    fig, axes = plt.subplots(1, 2, figsize=(9, 3.6))
    x = np.arange(len(truths))
    for ax, column, title in zip(axes, (0, 1), ("Go or no-go right (%)", "“Go” nights that were not (%)")):
        for k, (m, name, colour) in enumerate((("best_match", "Site today", ORANGE),
                                               ("blend", "Plain ECMWF + GEM average", AQUA))):
            bars = ax.bar(x + (k - 0.5) * 0.38, [found[t, m][column] for t, _ in truths], 0.34,
                          color=colour, label=name)
            ax.bar_label(bars, fmt="%.0f", padding=2, fontsize=8, color=INK)
        ax.set_title(title)
        ax.set_xticks(x, [label for _, label in truths], fontsize=8.5)
        ax.grid(axis="x", visible=False)
    axes[0].set_ylim(0, 100)
    axes[1].set_ylim(0, 50)
    axes[1].legend(loc="upper right")
    save(fig, "fig7-judges")
    say("Fixed average, nights 1-3", *[f"{t:8} {m:10} right {v[0]:.1f} wrong-go {v[1]:.1f} n={v[2]}"
                                       for (t, m), v in found.items()])


# Figure 8: one night, hour by hour, to show how a night is scored.
def example_figure(record, cloud, recipe):
    share = record.seen
    def unbroken(i):
        return np.all(np.diff(record.times[record.index == i]) == 3600) and record.hours[i] >= 7

    night = next(d for i, d in enumerate(record.dates)
                 if d >= date(2026, 9, 1) and 0.3 <= share[i] <= 0.7 and unbroken(i))
    use = record.index == list(record.dates).index(night)
    hours = [datetime.fromtimestamp(t, bench.LOCAL) for t in record.times[use]]
    expected = bench.apply(recipe, cloud)
    series = [("Satellite (measured)", record.truth, INK, "o"), ("The blend (expected)", expected, BLUE, "D"),
              ("Site today", cloud["best_match"], ORANGE, "s"),
              ("HRDPS alone", cloud["gem_hrdps_continental"], AQUA, "^")]
    fig, ax = plt.subplots(figsize=(8.5, 3.8))
    lines = [f"night of {night}, {int(use.sum())} dark hours"]
    for name, values, colour, marker in series:
        clear = 100 * (1 - values[use].mean())
        ax.plot(range(len(hours)), 100 * values[use], marker + "-", color=colour, markersize=5,
                label=f"{name}: {clear:.0f}% clear")
        lines.append(f"{name}: " + " ".join(f"{100 * v:.0f}" for v in values[use]) + f" -> {clear:.0f}% clear")
    ax.set_xticks(range(len(hours)), [f"{h:%H}:00" for h in hours], fontsize=8.5)
    ax.set_ylabel("cloud (%)")
    ax.set_ylim(-4, 104)
    ax.set_title(f"Night of {night:%-d %B %Y}, forecasts made 1 day ahead")
    ax.legend(loc="upper left", bbox_to_anchor=(1.01, 1))
    save(fig, "fig8-example")
    say("Worked example", *lines)


# Is the satellite's cloudiness borne out by the stations, season by season?
def place_numbers():
    truth = airports.read_truth()
    if not airports.CACHE.exists():
        airports.download(airports.CACHE)
    seen = airports.reports(airports.CACHE)
    lines = []
    for site, code in airports.STATIONS.items():
        times, values = seen[code]
        pairs = []
        for r in truth:
            if r["site"] != site or r["cloud7"] == "" or int(r["good"]) < 25 or float(r["sun_alt"]) > bench.DARK:
                continue
            station = airports.nearest(times, values, r["when"].timestamp())
            if station is not None:
                pairs.append((r["when"].month, station <= 0.25, float(r["cloud7"]) <= 0.25))
        for label, months in (("Nov-Feb", (11, 12, 1, 2)), ("Mar-Oct", range(3, 11))):
            found = np.array([(a, b) for m, a, b in pairs if m in months])
            lines.append(f"{site} {label}: station clear {found[:, 0].mean():.0%}, "
                         f"satellite clear {found[:, 1].mean():.0%} ({len(found)} hours)")

    nights = {}
    for site in ("barrie", "pearson"):
        hours = {}
        for r in truth:
            if r["site"] == site and r["cloud7"] != "" and int(r["good"]) >= 25 and float(r["sun_alt"]) <= bench.DARK:
                night = (r["when"].astimezone(bench.LOCAL) - timedelta(hours=12)).date()
                if night >= forecasts.START:
                    hours.setdefault(night, []).append(float(r["cloud7"]))
        nights[site] = {d: 1 - np.mean(v) >= bench.GO for d, v in hours.items()}
    both = nights["barrie"].keys() & nights["pearson"].keys()
    lines.append(f"good nights by satellite: Barrie {np.mean([nights['barrie'][d] for d in both]):.0%}, "
                 f"Pearson {np.mean([nights['pearson'][d] for d in both]):.0%}, "
                 f"differ on {np.mean([nights['barrie'][d] != nights['pearson'][d] for d in both]):.0%} of {len(both)}")
    say("Stations against the satellite, dark hours", *lines)


def other_numbers(record, shares, mine):
    seen = record.seen
    say("Record", f"dark hours {len(record.truth)}; nights {len(record.dates)} "
        f"(fit {int((~record.test).sum())}, test {int(record.test.sum())})",
        f"good nights: all {np.mean(seen >= 0.6):.1%}, fit {np.mean(seen[~record.test] >= 0.6):.1%}, "
        f"test {np.mean(seen[record.test] >= 0.6):.1%}",
        f"hours clear<=.25 {np.mean(record.truth <= .25):.0%}, cloudy>=.75 {np.mean(record.truth >= .75):.0%}")

    lines = []
    for name in ("ecmwf_aifs025_single", "ecmwf_ifs025_ensemble_mean"):
        use = record.test & ~np.isnan(shares[name]) & ~np.isnan(mine) & ~np.isnan(shares["best_match"])
        for label, said in (("blend", mine), (SHORT[name], shares[name]), ("site today", shares["best_match"])):
            m = bench.measures(said[use], seen[use])
            lines.append(f"{label}: rmse {m['rmse']:.1f} wrong-go {m['false_go']:.0%} "
                         f"caught {m['caught']:.0%} n={m['n']}")
    say("Left out of the blend, same 2026 nights (after the fact)", *lines)

    path = airports.CACHE
    if not path.exists():
        airports.download(path)
    truth = airports.read_truth()
    lines = []
    for label, cover in (("broken=87.5%", {}), ("broken=75%", {"FEW": 0.1875, "SCT": 0.4375, "BKN": 0.75})):
        kept = dict(airports.COVER)
        airports.COVER.update(cover)
        reports = airports.reports(path)
        for station, code in (("Pearson", "CYYZ"), ("Muskoka", "CYQA")):
            times, values = reports[code]
            hourly = np.array([np.nan if (v := airports.nearest(times, values, t)) is None else v
                               for t in record.times])
            judged = record.clear_share(hourly)
            use = record.test & ~np.isnan(judged) & ~np.isnan(mine) & ~np.isnan(shares["best_match"])
            for name, said in (("blend", mine), ("site today", shares["best_match"])):
                m = bench.measures(said[use], judged[use])
                lines.append(f"{label} {station} {name}: rmse {m['rmse']:.1f} wrong-go {m['false_go']:.0%} "
                             f"caught {m['caught']:.0%} n={m['n']}")
        airports.COVER.clear()
        airports.COVER.update(kept)
    say("2026 judged by airport reports", *lines)

    if subs.OUT.exists():
        with subs.OUT.open() as f:
            frames = [dict(r, cloud=float(r["cloud"]), time=datetime.fromisoformat(r["time"]))
                      for r in csv.DictReader(f)]
        say("Sub-exposures")
        subs.report(frames)


def main():
    record = bench.Record(*bench.read_hours())
    recipes = json.loads(bench.RECIPE.read_text())
    cloud = {m: bench.series(m, 1, record.times) for m in bench.NAMES}
    shares = {m: record.clear_share(c) for m, c in cloud.items()}
    shares = {m: s for m, s in shares.items() if not np.isnan(s).all()}
    mine = record.clear_share(bench.apply(recipes["near"], cloud))
    today = shares["best_match"]

    fit = ~record.test & ~np.isnan(mine) & ~np.isnan(today)
    # The same test nights as the benchmark: those that also follow a recorded night.
    follows = np.array([i > 0 and record.dates[i] - record.dates[i - 1] == timedelta(days=1)
                        for i in range(len(record.dates))])
    test = record.test & ~np.isnan(mine) & ~np.isnan(today) & follows
    hours = fit[record.index] & ~np.isnan(cloud["best_match"])
    curve = blend.isotonic(cloud["best_match"][hours], record.truth[hours])
    calibrated = record.clear_share(bench.apply({"weights": {"best_match": 1}, "curve": curve}, cloud))
    strict = recipes["near"]["strict_go_at"] / 100

    coverage_figure(record)
    month_figure(record)
    model_figure(record, shares)
    tradeoff_figure([("The blend", mine, BLUE, "-"), ("Site today", today, ORANGE, "-"),
                     ("Site today, calibrated", calibrated, GREY, "--")], record.seen, test,
                    [("Blend at 60", mine, 0.6, BLUE, True), ("Today at 60", today, 0.6, ORANGE, True),
                     (f"Blend at {strict * 100:.0f}", mine, strict, BLUE, False)])
    reliability_figure([("The blend", mine, BLUE, "D"), ("Site today", today, ORANGE, "o")],
                       record.seen, test)
    lead_figure(record, recipes)
    judges_figure()
    example_figure(record, cloud, recipes["near"])
    other_numbers(record, shares, mine)
    place_numbers()
    say("Coverage at 1 day (share of dark hours)",
        ", ".join(f"{SHORT[m]} {np.mean(~np.isnan(cloud[m])):.0%}" for m in shares))


if __name__ == "__main__":
    main()
