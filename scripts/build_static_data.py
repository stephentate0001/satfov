"""Write the JSON files the browser-only web app loads, into web/public/.

cameras.json and targets.json come from the bundled data, through the same
loaders Python uses. catalog.json comes from the cached CelesTrak OMM file
(data/cache/active.json); fetch that first.

Needs only the standard library, so CI can run it without installing anything.
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from satfov import equipment, targets  # noqa: E402

WEB_PUBLIC = ROOT / "web" / "public"
CATALOG_CACHE = ROOT / "data" / "cache" / "active.json"


def camera_rows() -> list[dict]:
    return [dict(id=c.name, manufacturer=c.manufacturer, model=c.model,
                 category=c.category, colour=c.colour, sensor=c.sensor,
                 width_px=c.width_px, height_px=c.height_px, pixel_um=c.pixel_um,
                 user=False)
            for c in sorted(equipment.cameras(), key=lambda c: (c.manufacturer, c.model))
            if not c.user]


def target_rows() -> list[dict]:
    """One row per object, with every key Python's lookup accepts for it."""
    index, common = targets._catalog()
    rows = {}

    def row(t):
        if t.name not in rows:
            rows[t.name] = dict(
                name=t.name, label=t.label, ra_deg=t.ra_deg, dec_deg=t.dec_deg,
                type=t.type_name, constellation=t.constellation, messier=t.messier,
                major_axis_arcmin=t.major_axis_arcmin,
                minor_axis_arcmin=t.minor_axis_arcmin, v_mag=t.v_mag,
                pos_angle=t.pos_angle, b_mag=t.b_mag, keys=[], common_keys=[])
        return rows[t.name]

    for key, t in index.items():
        row(t)["keys"].append(key)
    for key, t in common.items():
        row(t)["common_keys"].append(key)
    return list(rows.values())


def catalog(path: Path = CATALOG_CACHE) -> dict:
    downloaded = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
    return dict(downloaded_at=downloaded.isoformat(),
                objects=json.loads(path.read_text()))


def _write(name: str, data) -> None:
    (WEB_PUBLIC / name).write_text(json.dumps(data, separators=(",", ":")),
                                   encoding="utf-8")


def main() -> None:
    if not CATALOG_CACHE.exists():
        raise SystemExit(f"{CATALOG_CACHE} not found: fetch the orbit data first")
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    _write("cameras.json", camera_rows())
    _write("targets.json", target_rows())
    _write("catalog.json", catalog())


if __name__ == "__main__":
    main()
