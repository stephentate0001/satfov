"""The measured cloud record: the GOES-East clear sky mask over chosen points.

One scan for every dark hour, from NOAA's open buckets on AWS. Only the parts of
each file that hold the points are fetched (about 0.4 MB of 4.3 MB).

    uv run --group weather python -m weather.goes

Writes weather/data/goes_cloud.csv.gz: one row per hour and site, with the
share of pixels the satellite calls cloudy in boxes of 3, 7 and 15 pixels
(a pixel is about 2 by 3 km here). Months already read are kept in
weather/cache/goes/ and skipped.
"""
import csv
import gzip
import http.client
import io
import math
import multiprocessing
import re
import ssl
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from satfov.geometry import Observer, Times
from satfov.sun import sun_elevation_deg

# Town centre, and the two airports whose reports check the satellite.
SITES = {"barrie": (44.39, -79.69), "pearson": (43.677, -79.631), "muskoka": (44.975, -79.303)}
START, END = date(2024, 1, 1), date(2026, 12, 30)
GOES19_FROM = date(2025, 4, 7)  # the day it took over as GOES-East
DARK_ENOUGH_TO_KEEP = -12  # a little wider than the planner's -15
CLOUD_HEIGHT_M = 4000  # the mask is read where a cloud at this height would appear
BOXES = (3, 7, 15)
BLOCK = 1 << 16
HERE = Path(__file__).parent
FIELDS = ["time", "site", "satellite", "sun_alt", "good", "cloud3", "cloud7", "cloud15", "prob7"]

_connections = {}


def request(url, headers=None, tries=6):
    """GET over a kept-alive connection. Returns (body, headers)."""
    parts = urllib.parse.urlsplit(url)
    path = parts.path + (f"?{parts.query}" if parts.query else "")
    for attempt in range(tries):
        connection = _connections.get(parts.netloc)
        if connection is None:
            connection = http.client.HTTPSConnection(parts.netloc, timeout=60,
                                                     context=ssl.create_default_context())
            _connections[parts.netloc] = connection
        try:
            connection.request("GET", path, headers=headers or {})
            response = connection.getresponse()
            body = response.read()
            if response.status in (200, 206):
                return body, response.headers
            raise OSError(f"HTTP {response.status}")
        except (OSError, http.client.HTTPException):
            connection.close()
            _connections.pop(parts.netloc, None)
            if attempt == tries - 1:
                raise
            time.sleep(2 ** attempt)


class HttpFile(io.RawIOBase):
    """A read-only remote file that fetches only the blocks asked for."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        body, headers = request(url, {"Range": f"bytes=0-{BLOCK - 1}"})
        self.size = int(headers["Content-Range"].split("/")[1])
        self.blocks = {0: body}

    def seekable(self):
        return True

    def readable(self):
        return True

    def seek(self, offset, whence=0):
        self.pos = offset + (0 if whence == 0 else self.pos if whence == 1 else self.size)
        return self.pos

    def tell(self):
        return self.pos

    def readinto(self, buffer):
        count = max(0, min(len(buffer), self.size - self.pos))
        if not count:
            return 0
        first, last = self.pos // BLOCK, (self.pos + count - 1) // BLOCK
        missing = [k for k in range(first, last + 1) if k not in self.blocks]
        if missing:
            low, high = missing[0] * BLOCK, min((missing[-1] + 1) * BLOCK, self.size) - 1
            body, _ = request(self.url, {"Range": f"bytes={low}-{high}"})
            for k in range(missing[0], missing[-1] + 1):
                self.blocks[k] = body[(k - missing[0]) * BLOCK:(k - missing[0] + 1) * BLOCK]
        data = b"".join(self.blocks[k] for k in range(first, last + 1))
        start = self.pos - first * BLOCK
        buffer[:count] = data[start:start + count]
        self.pos += count
        return count


def scan_angles(lat, lon, height_m, req, rpol, orbit_radius, lon0):
    """The satellite's view angles (x, y) to a point, per the GOES-R user's guide."""
    e2 = 1 - (rpol / req) ** 2
    phi, lam = math.radians(lat), math.radians(lon - lon0)
    normal = req / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    sx = orbit_radius - (normal + height_m) * math.cos(phi) * math.cos(lam)
    sy = -(normal + height_m) * math.cos(phi) * math.sin(lam)
    sz = (normal * (1 - e2) + height_m) * math.sin(phi)
    return math.asin(-sy / math.sqrt(sx * sx + sy * sy + sz * sz)), math.atan(sz / sx)


def box_share(values, good, size):
    """Mean of the good pixels in the central size-by-size box; (mean, count)."""
    edge = (values.shape[0] - size) // 2
    v = values[edge:edge + size, edge:edge + size]
    g = good[edge:edge + size, edge:edge + size]
    count = int(g.sum())
    return (float(v[g].mean()) if count else None), count


_grids = {}


def scaled(dataset, raw):
    attrs = dataset.attrs
    if "scale_factor" not in attrs:
        return raw.astype(float)
    return raw * np.ravel(attrs["scale_factor"])[0] + np.ravel(attrs["add_offset"])[0]


def pixels(f, satellite, sites):
    """Row and column of each site; the grid is fixed, so work it out once."""
    key = satellite, tuple(sorted(sites.items()))
    if key not in _grids:
        projection = f["goes_imager_projection"].attrs

        def value(name):
            return float(np.ravel(projection[name])[0])

        lon0 = value("longitude_of_projection_origin")
        if abs(lon0 + 75) > 0.5:
            raise ValueError(f"satellite at {lon0}, not in the GOES-East position")
        req = value("semi_major_axis")
        radius = value("perspective_point_height") + req
        x, y = scaled(f["x"], f["x"][()]), scaled(f["y"], f["y"][()])
        found = {}
        for site, (lat, lon) in sites.items():
            sx, sy = scan_angles(lat, lon, CLOUD_HEIGHT_M, req, value("semi_minor_axis"), radius, lon0)
            found[site] = int(np.abs(y - sy).argmin()), int(np.abs(x - sx).argmin())
        _grids[key] = found
    return _grids[key]


def read_scan(f, satellite, sites=SITES):
    """{site: row of cloud shares} from an open clear sky mask file."""
    rows = {}
    half = max(BOXES) // 2
    for site, (j, i) in pixels(f, satellite, sites).items():
        window = np.s_[j - half:j + half + 1, i - half:i + half + 1]
        mask = f["BCM"][window]
        good = (f["DQF"][window] == 0) & (mask <= 1)
        row = {}
        for size in BOXES:
            share, count = box_share(mask.astype(float), good, size)
            row[f"cloud{size}"] = "" if share is None else round(share, 3)
            if size == 7:
                row["good"] = count
        row["prob7"] = ""
        if "Cloud_Probabilities" in f:
            data = f["Cloud_Probabilities"]
            share, _ = box_share(scaled(data, data[window]), good, 7)
            row["prob7"] = "" if share is None else round(share, 3)
        rows[site] = row
    return rows


def read_hour(job):
    when, url, satellite, sun_alt = job
    import h5py

    for attempt in range(3):
        try:
            with h5py.File(HttpFile(url), "r") as f:
                rows = read_scan(f, satellite)
            return [dict(time=when, site=site, satellite=satellite, sun_alt=sun_alt, **row)
                    for site, row in rows.items()]
        except (OSError, KeyError) as error:
            problem = f"{when}: {type(error).__name__}: {error}"
            time.sleep(2 * (attempt + 1))
    print(" ", problem[:200], flush=True)
    return []


def dark_hours(start, end):
    """(UTC hour, Sun altitude at Barrie) for each hour dark enough to image."""
    first = datetime(start.year, start.month, start.day, tzinfo=timezone.utc)
    stop = datetime(end.year, end.month, end.day, 13, tzinfo=timezone.utc)
    hours = np.arange(first.timestamp(), stop.timestamp(), 3600)
    altitude = sun_elevation_deg(Observer(*SITES["barrie"]), Times.from_unix(hours))
    return [(datetime.fromtimestamp(t, timezone.utc), round(float(a), 1))
            for t, a in zip(hours, altitude) if a <= DARK_ENOUGH_TO_KEEP]


def bucket_of(day):
    return "noaa-goes19" if day >= GOES19_FROM else "noaa-goes16"


def first_scans(day):
    """{hour: url} of the first scan of each hour of one UTC day."""
    bucket = f"https://{bucket_of(day)}.s3.amazonaws.com"
    prefix = f"ABI-L2-ACMC/{day.year}/{day.timetuple().tm_yday:03d}/"
    body, _ = request(f"{bucket}/?list-type=2&prefix={prefix}")
    found = {}
    for key in sorted(re.findall(r"<Key>([^<]+)</Key>", body.decode())):
        hour = int(key.split("/")[3])
        found.setdefault(hour, f"{bucket}/{key}")
    return found


def read_month(month_hours, pool):
    days = sorted({when.date() for when, _ in month_hours})
    with ThreadPoolExecutor(1) as lister:  # one kept-alive connection
        scans = dict(zip(days, lister.map(first_scans, days)))
    jobs = []
    for when, altitude in month_hours:
        url = scans[when.date()].get(when.hour)
        if url:
            satellite = "G19" if "goes19" in url else "G16"
            jobs.append((when.strftime("%Y-%m-%dT%H:00Z"), url, satellite, altitude))
    rows = [row for found in pool.imap_unordered(read_hour, jobs, chunksize=2) for row in found]
    return sorted(rows, key=lambda r: (r["time"], r["site"])), len(month_hours), len(jobs)


def write_csv(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = io.StringIO()
    writer = csv.DictWriter(text, FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    data = text.getvalue().encode()
    path.write_bytes(gzip.compress(data, mtime=0) if path.suffix == ".gz" else data)


def main(start=START, end=END, workers=12):
    months = {}
    for when, altitude in dark_hours(start, end):
        months.setdefault(when.strftime("%Y-%m"), []).append((when, altitude))
    everything = []
    with multiprocessing.get_context("spawn").Pool(workers) as pool:
        for month, hours in months.items():
            part = HERE / "cache" / "goes" / f"{month}.csv"
            if not part.exists():
                began = time.time()
                rows, wanted, listed = read_month(hours, pool)
                write_csv(part, rows)
                print(f"{month}: {len(rows) // len(SITES)} of {wanted} dark hours "
                      f"({wanted - listed} with no scan) in {time.time() - began:.0f} s", flush=True)
            with part.open() as f:
                everything.extend(csv.DictReader(f))
    write_csv(HERE / "data" / "goes_cloud.csv.gz", everything)
    print("done:", len(everything) // len(SITES), "hours")


if __name__ == "__main__":
    main()
