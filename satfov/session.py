"""Search one or more named targets, each in its own time window.

A night's plan is a list of TargetRequests (e.g. M27 20:00-23:00, then
NGC 1272 23:00-03:00). For each target, the window is first trimmed to the
times the target is above the minimum elevation, so no work is spent while
it is below the horizon.
"""

from __future__ import annotations

import csv
import time as _time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from .catalog import Catalog
from .fields import Field, as_field
from .geometry import Observer, RaDecPointing, Times, from_unix, to_unix
from .search import Crossing, find_crossings
from .targets import Target, lookup

VISIBILITY_STEP_S = 60.0


@dataclass
class TargetRequest:
    query: str
    start: datetime
    end: datetime
    field: Field | float           # a number means a circle of that radius
    min_elevation_deg: float = 0.0
    rig: object = None             # the Rig that produced `field`, if any

    def __post_init__(self):
        self.field = as_field(self.field)


@dataclass
class TargetResult:
    request: TargetRequest
    target: Target
    up_windows: list[tuple[datetime, datetime]]
    crossings: list[Crossing] = field(default_factory=list)
    candidates: int = 0
    elapsed_s: float = 0.0
    el_start_deg: float = 0.0
    el_end_deg: float = 0.0
    el_max_deg: float = 0.0

    @property
    def total_crossings(self) -> int:
        return len(self.crossings)

    @property
    def unique_satellites(self) -> int:
        return len({c.norad_id for c in self.crossings})

    @property
    def hours_up(self) -> float:
        return sum((b - a).total_seconds() for a, b in self.up_windows) / 3600


def target_elevation(observer: Observer, pointing: RaDecPointing, unix) -> np.ndarray:
    T = Times.from_unix(unix)
    b = pointing.boresight_itrf(observer, T)
    _, el, _ = observer.look_angles(observer.position_itrf + 1e6 * b)
    return el


def up_windows(observer: Observer, pointing: RaDecPointing, start: datetime,
               end: datetime, min_el: float) -> tuple[list, np.ndarray]:
    """Sub-intervals of [start, end] with target elevation >= min_el."""
    t0, t1 = to_unix(start), to_unix(end)
    grid = np.arange(t0, t1, VISIBILITY_STEP_S)
    grid = np.append(grid, t1) if grid[-1] < t1 else grid
    el = target_elevation(observer, pointing, grid)
    up = el >= min_el

    def edge(a, b):  # a and b on opposite sides of min_el
        up_a = target_elevation(observer, pointing, [a])[0] >= min_el
        while b - a > 0.5:
            m = 0.5 * (a + b)
            if (target_elevation(observer, pointing, [m])[0] >= min_el) == up_a:
                a = m
            else:
                b = m
        return 0.5 * (a + b)

    windows = []
    k, n = 0, len(grid)
    while k < n:
        if not up[k]:
            k += 1
            continue
        j = k
        while j + 1 < n and up[j + 1]:
            j += 1
        a = grid[0] if k == 0 else edge(grid[k - 1], grid[k])
        b = grid[-1] if j == n - 1 else edge(grid[j], grid[j + 1])
        if b > a:
            windows.append((from_unix(a), from_unix(b)))
        k = j + 1
    return windows, el


def custom_target(ra_deg: float, dec_deg: float, name: str | None = None) -> Target:
    """A Target for raw RA/Dec coordinates (J2000, degrees)."""
    return Target(name=name or f"RA {ra_deg:.4f} Dec {dec_deg:+.4f}", ra_deg=ra_deg,
                  dec_deg=dec_deg, type="", constellation="", messier=None,
                  common_names=(), major_axis_arcmin=None, minor_axis_arcmin=None,
                  v_mag=None)


def search_target(catalog: Catalog, observer: Observer, req: TargetRequest,
                  target: Target | None = None, **search_kwargs) -> TargetResult:
    """Search one target. ``target`` overrides looking up ``req.query``."""
    clock = _time.perf_counter()
    target = target or lookup(req.query)
    pointing = RaDecPointing(target.ra_deg, target.dec_deg)
    windows, el = up_windows(observer, pointing, req.start, req.end,
                             req.min_elevation_deg)
    out = TargetResult(request=req, target=target, up_windows=windows,
                       el_start_deg=float(el[0]), el_end_deg=float(el[-1]),
                       el_max_deg=float(el.max()))
    for a, b in windows:
        res = find_crossings(catalog, observer, pointing, req.field, a, b,
                             min_elevation_deg=req.min_elevation_deg, **search_kwargs)
        out.crossings.extend(res.crossings)
        out.candidates += res.candidates
    out.crossings.sort(key=lambda c: c.entry)
    out.elapsed_s = _time.perf_counter() - clock
    return out


def _parse_time(text: str) -> datetime:
    dt = datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def load_plan(path: Path, default_radius: float | None = None,
              default_min_el: float = 0.0, make_field=None) -> list[TargetRequest]:
    """Read a night plan CSV.

    Required columns: target, start, end. Optional: radius, min_el, and
    (for camera frames) camera, focal_mm, reducer, binning, angle.
    Times are ISO 8601; UTC unless an offset such as -05:00 is given.
    Lines starting with '#' are ignored.

    ``make_field(row)`` builds a (Field, rig) pair from a row's camera
    columns; it is used when the row has no radius. Without it, rows need
    a radius (or ``default_radius``).
    """
    with Path(path).open(newline="") as fh:
        lines = [ln for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
    reqs = []
    for i, row in enumerate(csv.DictReader(lines), start=2):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        try:
            rig = None
            if row.get("radius"):
                field = float(row["radius"])
            elif make_field is not None:
                field, rig = make_field(row)
            elif default_radius is not None:
                field = default_radius
            else:
                raise ValueError("no field size (add a radius column or use --radius)")
            reqs.append(TargetRequest(
                query=row["target"],
                start=_parse_time(row["start"]),
                end=_parse_time(row["end"]),
                field=field,
                min_elevation_deg=(float(row["min_el"]) if row.get("min_el")
                                   else default_min_el),
                rig=rig,
            ))
        except (KeyError, ValueError, LookupError) as e:
            raise ValueError(f"{path}: row {i}: {e}") from None
    return reqs
