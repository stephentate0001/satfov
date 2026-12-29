"""Night cloud cover near Barrie against moon phase.

Run: uv run --with matplotlib python analysis/moon_cloud/figures.py
Cloud is Open-Meteo's ERA5 reconstruction, 9 pm to 4 am; moon age uses the
mean lunar month, so phase dates can be out by several hours.
"""
import csv, datetime as dt, json, statistics as st, urllib.request
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = Path(__file__).parent
DATA = HERE / "nightly_cloud.csv"
MONTH = 29.530588853
NEW_MOON = dt.datetime(2000, 1, 6, 18, 14)  # UTC
BLUE, ORANGE, INK, GRID = "#2a78d6", "#eb6834", "#52514e", "#e4e3df"

def download():
    url = ("https://archive-api.open-meteo.com/v1/archive?latitude=44.39&longitude=-79.69"
           "&timezone=America%2FToronto&start_date=2016-12-29&end_date=2026-12-24&hourly=cloud_cover")
    h = json.load(urllib.request.urlopen(url, timeout=300))["hourly"]
    nights = {}
    for t, c in zip(h["time"], h["cloud_cover"]):
        x = dt.datetime.fromisoformat(t)
        if c is not None and (x.hour >= 21 or x.hour < 4):
            nights.setdefault((x - dt.timedelta(hours=12)).date(), []).append(c)
    with DATA.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["evening", "cloud_percent", "moon_age_days"])
        for d in sorted(nights):
            if len(nights[d]) >= 6:
                mid = dt.datetime.combine(d, dt.time()) + dt.timedelta(days=1, hours=5)  # UTC
                age = (mid - NEW_MOON).total_seconds() / 86400 % MONTH
                w.writerow([d, round(st.mean(nights[d]), 1), round(age, 2)])

def near(rows, days):
    a = [r for r in rows if abs(r[2] - MONTH / 2) <= days]
    b = [r for r in rows if abs(r[2] - MONTH / 2) > days]
    return a, b

def axes(title, ylabel, width=9):
    fig, ax = plt.subplots(figsize=(width, 5), dpi=150)
    ax.set_title(title, loc="left", fontsize=13, pad=14)
    ax.set_ylabel(ylabel, color=INK)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(length=0, labelcolor=INK)
    ax.yaxis.grid(True, color=GRID)
    ax.set_axisbelow(True)
    return fig, ax

def save(fig, name):
    fig.text(0.01, 0.01, "Barrie area, Dec 2016 to Dec 2026, 9 pm to 4 am. ERA5 model estimate via Open-Meteo.",
             fontsize=8, color=INK)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(HERE / name)
    plt.close(fig)

if not DATA.exists():
    download()
with DATA.open() as f:
    rows = [(dt.date.fromisoformat(r["evening"]), float(r["cloud_percent"]), float(r["moon_age_days"]))
            for r in csv.DictReader(f)]

# 1: share of nights in each sky class, full moon +/- 2 days
a, b = near(rows, 2)
fig, ax = axes("Sky conditions: full moon ± 2 days against all other nights", "Percent of nights in the group")
for i, (group, color, label) in enumerate(((a, BLUE, "Full moon ± 2 days"), (b, ORANGE, "All other nights"))):
    v = [r[1] for r in group]
    shares = [100 * sum(x < 25 for x in v) / len(v), 100 * sum(25 <= x <= 75 for x in v) / len(v),
              100 * sum(x > 75 for x in v) / len(v)]
    bars = ax.bar([k + (i - .5) * .38 for k in range(3)], shares, .36, color=color, label=f"{label} ({len(v):,} nights)")
    ax.bar_label(bars, fmt="%.1f%%", color=INK, padding=2)
ax.set_xticks(range(3), ["Mostly clear\n(under 25%)", "In between", "Mostly cloudy\n(over 75%)"])
ax.set_ylim(0, 60)
ax.legend(frameon=False, loc="upper left")
save(fig, "1_sky_conditions.png")

# 2: average cloud by phase
names = ["New", "Waxing\ncrescent", "First\nquarter", "Waxing\ngibbous", "Full", "Waning\ngibbous", "Last\nquarter", "Waning\ncrescent"]
means = [st.mean(r[1] for r in rows if int(r[2] / MONTH * 8 + .5) % 8 == p) for p in range(8)]
fig, ax = axes("Average night cloud cover by moon phase", "Average sky covered (%)")
bars = ax.bar(names, means, .6, color=BLUE)
ax.bar_label(bars, fmt="%.0f%%", color=INK, padding=2)
ax.set_ylim(0, 80)
save(fig, "2_cloud_by_phase.png")

# 3: difference by year, +/-2 days
years, diffs = [], []
for y in range(2017, 2027):
    a, b = near([r for r in rows if r[0].year == y], 2)
    years.append(str(y))
    diffs.append(st.mean(r[1] for r in a) - st.mean(r[1] for r in b))
fig, ax = axes("Full moon ± 2 days minus other nights, by year", "Difference in average cloud (points)")
bars = ax.bar(years, diffs, .6, color=[BLUE if d < 0 else ORANGE for d in diffs])
ax.bar_label(bars, fmt="%+.1f", color=INK, padding=2)
ax.axhline(0, color=INK, linewidth=1)
ax.set_ylim(-14, 14)
ax.text(.01, .96, "Above zero: cloudier near full moon", transform=ax.transAxes, fontsize=9, color=INK)
ax.text(.01, .03, "Below zero: clearer near full moon", transform=ax.transAxes, fontsize=9, color=INK)
save(fig, "3_by_year.png")

# 4: mostly clear nights against the rest, by year (2016 has only a few nights, so it is left out)
years = list(range(2017, 2027))
clear = [sum(r[1] < 25 for r in rows if r[0].year == y) for y in years]
rest = [sum(r[1] >= 25 for r in rows if r[0].year == y) for y in years]
fig, ax = axes("Nights with under 25% cloud, by year", "Nights", width=11)
x = [str(y) for y in years]
low = ax.bar(x, clear, .6, color=BLUE, label="Under 25% cloud", edgecolor="white", linewidth=1)
high = ax.bar(x, rest, .6, bottom=clear, color=ORANGE, label="25% cloud or more", edgecolor="white", linewidth=1)
ax.bar_label(low, label_type="center", color="white", fontweight="bold")
ax.bar_label(high, label_type="center", color="black")
ax.set_ylim(0, 420)
ax.legend(frameon=False, loc="upper left", ncols=2)
save(fig, "4_clear_nights_by_year.png")
for y, c, o in zip(years, clear, rest):
    print(y, c, o, c + o, round(100 * c / (c + o), 1))

# 5: mostly clear nights by month and year
import calendar
from matplotlib.colors import LinearSegmentedColormap
grid = [[sum(r[1] < 25 for r in rows if (r[0].year, r[0].month) == (y, m)) for m in range(1, 13)] for y in years]
grid.append([st.mean(row[m] for row in grid) for m in range(12)])
top = max(map(max, grid))
fig, ax = plt.subplots(figsize=(11, 6.5), dpi=150)
ax.imshow(grid, cmap=LinearSegmentedColormap.from_list("blues", ["#eef5fd", "#2a78d6", "#0d366b"]), vmin=0, vmax=top, aspect="auto")
for i, row in enumerate(grid):
    for j, v in enumerate(row):
        text = f"{v:.1f}" if i == len(years) else f"{v}"
        if i == len(years) - 1 and j == 11:
            text += "*"
        ax.text(j, i, text, ha="center", va="center", color="white" if v > top * .45 else "black")
ax.set_xticks(range(12), calendar.month_abbr[1:])
ax.set_yticks(range(len(grid)), [str(y) for y in years] + ["Average"])
ax.set_xticks([k - .5 for k in range(1, 12)], minor=True)
ax.set_yticks([k - .5 for k in range(1, len(grid))], minor=True)
ax.grid(which="minor", color="white", linewidth=2)
ax.axhline(len(years) - .5, color="white", linewidth=8)
ax.tick_params(which="both", length=0, labelcolor=INK)
ax.spines[:].set_visible(False)
ax.set_title("Nights with under 25% cloud, by month and year", loc="left", fontsize=13, pad=14)
fig.text(.99, .01, "* December 2026 runs to the 23rd only", ha="right", fontsize=8, color=INK)
save(fig, "5_clear_nights_by_month.png")

# 6 and 7: as figure 5, for a chosen set of nights, with yearly totals
def weekend_grid(wk, title, filename):
    grid = [[sum(r[1] < 25 for r in wk if (r[0].year, r[0].month) == (y, m)) for m in range(1, 13)] for y in years]
    totals = [sum(row) for row in grid]
    nights = [sum(r[0].year == y for r in wk) for y in years]
    grid.append([st.mean(row[m] for row in grid) for m in range(12)])
    top = max(map(max, grid))
    fig, ax = plt.subplots(figsize=(13, 6.5), dpi=150)
    ax.imshow(grid, cmap=LinearSegmentedColormap.from_list("blues", ["#eef5fd", "#2a78d6", "#0d366b"]), vmin=0, vmax=top, aspect="auto")
    for i, row in enumerate(grid):
        for j, v in enumerate(row):
            text = f"{v:.1f}" if i == len(years) else f"{v}"
            if i == len(years) - 1 and j == 11:
                text += "*"
            ax.text(j, i, text, ha="center", va="center", color="white" if v > top * .45 else "black")
    for i, (t, n) in enumerate(zip(totals, nights)):
        ax.text(12.6, i, f"{t} of {n}", ha="center", va="center", fontweight="bold")
    ax.text(12.6, len(years), f"{st.mean(totals):.1f}", ha="center", va="center", fontweight="bold")
    ax.text(12.6, -.8, "Year total", ha="center", va="center", color=INK)
    ax.set_xlim(-.5, 13.3)
    ax.set_xticks(range(12), calendar.month_abbr[1:])
    ax.set_yticks(range(len(grid)), [str(y) for y in years] + ["Average"])
    ax.set_xticks([k - .5 for k in range(1, 13)], minor=True)
    ax.set_yticks([k - .5 for k in range(1, len(grid))], minor=True)
    ax.grid(which="minor", color="white", linewidth=2)
    ax.axhline(len(years) - .5, color="white", linewidth=8)
    ax.tick_params(which="both", length=0, labelcolor=INK)
    ax.spines[:].set_visible(False)
    ax.set_title(title, loc="left", fontsize=13, pad=26)
    fig.text(.99, .01, "* December 2026 runs to the 23rd only", ha="right", fontsize=8, color=INK)
    save(fig, filename)

weekend = [r for r in rows if r[0].weekday() in (4, 5)]
weekend_grid(weekend, "Friday and Saturday nights with under 25% cloud", "6_weekend_clear_nights.png")
weekend_grid(near(weekend, 7)[1], "Friday and Saturday nights under 25% cloud, more than 7 days from full moon",
             "7_weekend_dark_clear_nights.png")
