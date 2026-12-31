"""Check the satellite against sky reports from two airports.

    uv run python -m weather.airports [REPORTS.csv]

Without a file, downloads the reports from the Iowa Environmental Mesonet into
weather/cache/. Toronto Pearson has an observer who adds what the sensor misses;
Muskoka is automatic, and its ceilometer does not report very high cloud.
"""
import csv
import gzip
import sys
import time
import urllib.parse
from bisect import bisect_left
from datetime import datetime, timezone
from pathlib import Path

from weather import goes

STATIONS = {"pearson": "CYYZ", "muskoka": "CYQA"}
# The most sky each report code means.
COVER = {"CLR": 0, "SKC": 0, "NSC": 0, "NCD": 0, "FEW": 0.25, "SCT": 0.5, "BKN": 0.875,
         "OVC": 1, "VV": 1}
CACHE = Path(__file__).parent / "cache" / "metar.csv"
TRUTH = Path(__file__).parent / "data" / "goes_cloud.csv.gz"
NAMES = ("clear", "partly", "cloudy")


def download(path=CACHE):
    lines = []
    for station in STATIONS.values():
        query = [("station", station), ("tz", "Etc/UTC"), ("format", "onlycomma"), ("missing", "M"),
                 ("year1", goes.START.year), ("month1", 1), ("day1", 1),
                 ("year2", goes.END.year), ("month2", goes.END.month), ("day2", goes.END.day)]
        query += [("data", f"skyc{n}") for n in range(1, 5)]
        url = ("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"
               + urllib.parse.urlencode(query))
        for attempt in range(4):
            time.sleep(10 * attempt)
            body, _ = goes.request(url)
            found = body.decode().splitlines()
            if len(found) > 1000:  # a busy server answers with almost nothing
                break
        else:
            raise OSError(f"no reports for {station}")
        lines += found if not lines else found[1:]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n")


def cover(row):
    codes = [row.get(f"skyc{n}", "M").strip() for n in range(1, 5)]
    known = [COVER[c] for c in codes if c in COVER]
    return max(known) if known else None


def reports(path):
    """{station: (sorted times, cover)}"""
    found = {station: [] for station in STATIONS.values()}
    with open(path) as f:
        for row in csv.DictReader(f):
            value = cover(row)
            if row["station"] in found and value is not None:
                when = datetime.fromisoformat(row["valid"]).replace(tzinfo=timezone.utc)
                found[row["station"]].append((when.timestamp(), value))
    return {s: tuple(zip(*sorted(v))) for s, v in found.items() if v}


def nearest(times, values, when, within=1800):
    i = bisect_left(times, when)
    near = [j for j in (i - 1, i) if 0 <= j < len(times) and abs(times[j] - when) <= within]
    return values[min(near, key=lambda j: abs(times[j] - when))] if near else None


def sky(share):
    return "clear" if share <= 0.25 else "cloudy" if share >= 0.75 else "partly"


def read_truth(path=TRUTH):
    with gzip.open(path, "rt") as f:
        return [dict(row, when=datetime.fromisoformat(row["time"].replace("Z", "+00:00")))
                for row in csv.DictReader(f)]


def compare(truth, seen, site, box="cloud7"):
    """Counts of (station sky, satellite sky) over the hours both have."""
    times, values = seen[STATIONS[site]]
    table = {(a, b): 0 for a in NAMES for b in NAMES}
    for row in truth:
        if row["site"] != site or row[box] == "" or int(row["good"]) < 25:
            continue
        station = nearest(times, values, row["when"].timestamp())
        if station is not None:
            table[sky(station), sky(float(row[box]))] += 1
    return table


def main(path=None):
    if path is None:
        path = CACHE
        if not path.exists():
            download(path)
    truth, seen = read_truth(), reports(path)
    for site in STATIONS:
        for box in ("cloud3", "cloud7", "cloud15"):
            table = compare(truth, seen, site, box)
            total = sum(table.values())
            same = sum(table[n, n] for n in NAMES)
            both = sum(table[a, b] for a in ("clear", "cloudy") for b in ("clear", "cloudy"))
            agree = table["clear", "clear"] + table["cloudy", "cloudy"]
            print(f"{site} {box}: {total} hours; same class {same / total:.0%}; "
                  f"clear-or-cloudy agreement {agree / both:.0%}")
            if box == "cloud7":
                print(f"  {'station':10}{'satellite: clear':>17}{'partly':>8}{'cloudy':>8}")
                for a in NAMES:
                    print(f"  {a:10}" + f"{table[a, 'clear']:>17}{table[a, 'partly']:>8}"
                          f"{table[a, 'cloudy']:>8}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
