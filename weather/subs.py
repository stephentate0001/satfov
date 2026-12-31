"""Check the satellite against sub-exposures: do stars vanish when it says cloud?

    uv run --group weather python -m weather.subs FOLDER [FOLDER ...]

Finds light frames that record where and when they were taken, counts the stars
in one frame every 20 minutes, and compares each with the satellite scan nearest
in time at that spot. A frame's stars are judged against the best frames of the
same camera, target, filter and exposure.

Only totals are printed. The per-frame table holds where you observe from, so it
stays in weather/cache/ and is never committed.
"""
import csv
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from weather import goes

SKIP = re.compile(r"dark|bias|flat|stack|master", re.I)
OUT = Path(__file__).parent / "cache" / "subs" / "frames.csv"
SLOT_MINUTES = 20
CLEAR_STARS, CLOUDY_STARS = 0.7, 0.25  # star count against the best for that setup
CLEAR_SKY, OVERCAST = 0.25, 0.75  # satellite cloud share


def header(path):
    """The FITS header cards as text values, without reading the image."""
    found = {}
    with open(path, "rb") as f:
        for _ in range(20):
            block = f.read(2880).decode("latin1")
            if len(block) < 2880:
                break
            for k in range(0, 2880, 80):
                card = block[k:k + 80]
                key = card[:8].strip()
                if key == "END":
                    return found
                if card[8:10] == "= ":
                    value = card[10:]
                    quoted = value.lstrip().startswith("'")
                    found[key] = (value.split("'")[1] if quoted else value.split("/")[0]).strip()
    return found


def light_frames(folders):
    for folder in folders:
        for root, dirs, files in os.walk(folder):
            dirs[:] = [d for d in dirs if not d.endswith(".app")]
            for name in files:
                path = os.path.join(root, name)
                if not name.lower().endswith((".fit", ".fits")) or SKIP.search(path):
                    continue
                try:
                    h = header(path)
                    when = datetime.fromisoformat(h["DATE-OBS"][:19]).replace(tzinfo=timezone.utc)
                    site = round(float(h["SITELAT"]), 2), round(float(h["SITELONG"]), 2)
                except (OSError, KeyError, ValueError):
                    continue
                if "STACKCNT" in h or "light" not in h.get("IMAGETYP", "light").lower():
                    continue
                setup = tuple(h.get(k, "") for k in
                              ("INSTRUME", "OBJECT", "FILTER", "EXPTIME", "XBINNING", "GAIN"))
                yield {"path": path, "time": when, "site": site, "setup": setup}


def sample(frames):
    """The first frame of each setup in each 20 minutes."""
    chosen = {}
    for frame in sorted(frames, key=lambda f: f["time"]):
        slot = int(frame["time"].timestamp() // (SLOT_MINUTES * 60))
        chosen.setdefault((frame["setup"], frame["site"], slot), frame)
    return list(chosen.values())


def count_stars(image):
    """Star-like peaks in the middle of a frame, binned 2 by 2 to hide colour filters."""
    h, w = image.shape
    part = image[h // 4:h // 4 + h // 4 * 2, w // 4:w // 4 + w // 4 * 2].astype(np.float32)
    part = part[0::2, 0::2] + part[1::2, 0::2] + part[0::2, 1::2] + part[1::2, 1::2]
    tile = 32
    rows, cols = part.shape[0] // tile, part.shape[1] // tile
    part = part[:rows * tile, :cols * tile]
    tiles = part.reshape(rows, tile, cols, tile)
    level = np.median(tiles, axis=(1, 3))
    flat = part - np.repeat(np.repeat(level, tile, 0), tile, 1)
    sigma = 1.4826 * float(np.median(np.abs(flat)))
    if sigma <= 0:
        return 0
    centre = flat[1:-1, 1:-1]
    peak = centre > 6 * sigma
    bright_neighbours = np.zeros(centre.shape, np.int8)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx:
                other = flat[1 + dy:flat.shape[0] - 1 + dy, 1 + dx:flat.shape[1] - 1 + dx]
                peak &= centre >= other
                bright_neighbours += (other > 2.5 * sigma).astype(np.int8)
    return int((peak & (bright_neighbours >= 3)).sum())  # a hot pixel stands alone


def measure(frame):
    from astropy.io import fits

    with fits.open(frame["path"], memmap=False) as hdus:
        image = hdus[0].data
        if image is None or image.ndim != 2:
            return None
        return count_stars(image)


def judge(frames, least=6):
    """Mark each frame clear, partly or cloudy against its setup's best."""
    groups = defaultdict(list)
    for frame in frames:
        groups[frame["setup"]].append(frame)
    judged = []
    for group in groups.values():
        best = float(np.percentile([f["stars"] for f in group], 90))
        if len(group) < least or best < 30:
            continue
        for f in group:
            share = f["stars"] / best
            state = "clear" if share >= CLEAR_STARS else "cloudy" if share <= CLOUDY_STARS else "partly"
            judged.append(dict(f, share=share, state=state))
    return judged


def satellite_at(frames):
    """Add the cloud share seen at each frame's spot, from the nearest scan."""
    listings = {}

    def scans(day):
        if day not in listings:
            bucket = f"https://{goes.bucket_of(day)}.s3.amazonaws.com"
            prefix = f"ABI-L2-ACMC/{day.year}/{day.timetuple().tm_yday:03d}/"
            body, _ = goes.request(f"{bucket}/?list-type=2&prefix={prefix}")
            listings[day] = [(datetime.strptime(m.group(1), "%Y%j%H%M%S").replace(tzinfo=timezone.utc),
                              f"{bucket}/{m.group(0)}")
                             for m in (re.match(r".*_s(\d{13})\d_.*", key)
                                       for key in re.findall(r"<Key>([^<]+)</Key>", body.decode()))
                             if m]
        return listings[day]

    import h5py

    read = {}
    for frame in frames:
        when = frame["time"]
        near = [s for day in {(when - timedelta(minutes=10)).date(), when.date()} for s in scans(day)]
        if not near:
            continue
        taken, url = min(near, key=lambda s: abs(s[0] - when))
        if abs(taken - when) > timedelta(minutes=15):
            continue
        key = url, frame["site"]
        if key not in read:
            satellite = "G19" if "goes19" in url else "G16"
            with h5py.File(goes.HttpFile(url), "r") as f:
                read[key] = goes.read_scan(f, satellite, {"here": frame["site"]})["here"]
        if read[key]["cloud7"] != "":
            frame["cloud"] = read[key]["cloud7"]


def sky(cloud):
    return "clear" if cloud <= CLEAR_SKY else "cloudy" if cloud >= OVERCAST else "partly"


def report(frames):
    names = ("clear", "partly", "cloudy")
    table = {(a, b): 0 for a in names for b in names}
    for f in frames:
        table[f["state"], sky(f["cloud"])] += 1
    nights = len({(f["time"] - timedelta(hours=16)).date() for f in frames})
    print(f"{len(frames)} frames from {nights} nights")
    print(f"{'stars say':12}{'satellite: clear':>18}{'partly':>8}{'cloudy':>8}")
    for a in names:
        print(f"{a:12}" + f"{table[a, 'clear']:>18}{table[a, 'partly']:>8}{table[a, 'cloudy']:>8}")


def main(folders):
    chosen = sample(light_frames(folders))
    print(f"{len(chosen)} frames to measure", flush=True)
    for frame in chosen:
        try:
            frame["stars"] = measure(frame)
        except (OSError, ValueError, TypeError):
            frame["stars"] = None
    judged = judge([f for f in chosen if f["stars"] is not None])
    satellite_at(judged)
    seen = [f for f in judged if "cloud" in f]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="") as f:
        fields = ["time", "path", "site", "stars", "share", "state", "cloud"]
        writer = csv.DictWriter(f, fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(seen)
    report(seen)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: python -m weather.subs FOLDER [FOLDER ...]")
    main(sys.argv[1:])
