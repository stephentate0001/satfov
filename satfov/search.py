"""Two-pass search for satellites crossing a field of view (circle or rectangle).

Coarse pass
    Propagate every satellite on a coarse time grid and measure its
    distance, in km, from the field-of-view cone. A satellite at a grid
    point can reach the cone before the next/previous grid point only if
    that distance is less than (speed x half a step). Because orbital speed
    is nearly constant, this margin is safe everywhere, unlike an angular
    margin whose size would have to suit the fastest (zenith) case.

Fine pass
    For each candidate interval, sample the function
        h(t) = max(field_outsideness(t), min_elevation - elevation(t))
    (negative means "inside the field and above the elevation limit") at a
    fine step, bisect sign changes for entry/exit times, and check shallow
    local minima with golden-section search so brief grazing crossings
    between fine samples are not missed.
"""

from __future__ import annotations

import time as _time
from dataclasses import dataclass, field
from datetime import datetime

import numpy as np
from sgp4.api import SatrecArray

from .catalog import Catalog
from .fields import Field, as_field
from .geometry import (
    EARTH_ROTATION_RAD_S,
    Observer,
    Pointing,
    Times,
    from_unix,
    teme_to_itrf,
    to_unix,
)
from .sun import is_sunlit, sun_elevation_deg, sun_itrf

SPEED_SAFETY = 1.05     # multiply speed bound by this
MARGIN_PAD_KM = 1.0     # plus this, for the cone's own curvature etc.
ROOT_TOL_S = 1e-3
_GOLDEN = (np.sqrt(5.0) - 1.0) / 2.0


@dataclass
class Crossing:
    norad_id: int
    name: str
    entry: datetime
    exit: datetime
    entry_clipped: bool          # already inside at the window start
    exit_clipped: bool           # still inside at the window end
    min_offaxis_deg: float       # closest approach to field centre
    az_deg: float                # look angles at closest approach
    el_deg: float
    range_km: float
    angular_speed_deg_s: float
    epoch_age_days: float        # orbit data age at closest approach
    sunlit_fraction: float       # share of the crossing spent in sunlight
    sun_el_deg: float            # Sun's elevation at closest approach

    @property
    def sunlit(self) -> bool:
        """In sunlight for at least part of the crossing."""
        return self.sunlit_fraction > 0

    def sunlit_in_dark_sky(self, max_sun_el_deg: float) -> bool:
        """Lit while the observer's Sun is at or below max_sun_el_deg."""
        return self.sunlit and self.sun_el_deg <= max_sun_el_deg

    @property
    def duration_s(self) -> float:
        return (self.exit - self.entry).total_seconds()


@dataclass
class SearchResult:
    crossings: list[Crossing]
    satellites_searched: int
    candidates: int
    window_start: datetime
    window_end: datetime
    elapsed_s: float
    params: dict = field(default_factory=dict)

    @property
    def total_crossings(self) -> int:
        return len(self.crossings)

    @property
    def unique_satellites(self) -> int:
        return len({c.norad_id for c in self.crossings})


class _Evaluator:
    """Evaluates h(t) and look geometry for one satellite at arbitrary times."""

    def __init__(self, satrec, observer: Observer, pointing: Pointing,
                 field: Field, min_elevation_deg: float):
        self.sat = satrec
        self.obs = observer
        self.pointing = pointing
        self.field = field
        self.min_el = min_elevation_deg

    def geometry(self, unix):
        T = Times.from_unix(unix)
        e, r, _ = self.sat.sgp4_array(T.jd_whole, T.jd_frac)
        r_itrf = teme_to_itrf(r, T.gmst_rad())
        rel = r_itrf - self.obs.position_itrf
        rng = np.linalg.norm(rel, axis=-1)
        b, up, side = self.pointing.frame_axes(self.obs, T)
        d = rel / rng[:, None]
        cosang = np.einsum("mk,mk->m", d, b)
        off = np.degrees(np.arccos(np.clip(cosang, -1.0, 1.0)))
        hf = self.field.h(d, b, up, side)
        az, el, _ = self.obs.look_angles(r_itrf)
        bad = (e != 0) | ~np.isfinite(rng)
        return off, az, el, rng, rel, bad, hf

    def h(self, unix):
        _, _, el, _, _, bad, hf = self.geometry(unix)
        out = np.maximum(hf, self.min_el - el)
        out[bad] = 1e9
        return out

    def h1(self, t: float) -> float:
        return float(self.h(np.array([t]))[0])

    def bisect(self, t_out: float, t_in: float) -> float:
        """Boundary between an outside time and an inside time."""
        while abs(t_in - t_out) > ROOT_TOL_S:
            mid = 0.5 * (t_out + t_in)
            if self.h1(mid) < 0:
                t_in = mid
            else:
                t_out = mid
        return 0.5 * (t_out + t_in)

    def golden_min(self, a: float, b: float, iters: int = 40):
        c = b - _GOLDEN * (b - a)
        d = a + _GOLDEN * (b - a)
        hc, hd = self.h1(c), self.h1(d)
        for _ in range(iters):
            if b - a < ROOT_TOL_S:
                break
            if hc < hd:
                b, d, hd = d, c, hc
                c = b - _GOLDEN * (b - a)
                hc = self.h1(c)
            else:
                a, c, hc = c, d, hd
                d = a + _GOLDEN * (b - a)
                hd = self.h1(d)
        t = 0.5 * (a + b)
        return t, self.h1(t)


def _coarse_candidates(catalog, observer, pointing, radius_deg, grid, step,
                       time_chunk=128, sat_chunk=2000):
    """Return {sat_index: sorted array of grid indices} near the cone."""
    cos_r, sin_r = np.cos(np.radians(radius_deg)), np.sin(np.radians(radius_deg))
    arrays = [
        (i0, SatrecArray(catalog.satrecs[i0:i0 + sat_chunk]))
        for i0 in range(0, len(catalog), sat_chunk)
    ]
    hits_sat, hits_t = [], []
    for t0 in range(0, len(grid), time_chunk):
        T = Times.from_unix(grid[t0:t0 + time_chunk])
        theta = T.gmst_rad()
        bore = pointing.boresight_itrf(observer, T)            # (m, 3)
        for i0, arr in arrays:
            e, r, v = arr.sgp4(T.jd_whole, T.jd_frac)          # (n, m, 3)
            r_itrf = teme_to_itrf(r, theta)
            rel = r_itrf - observer.position_itrf
            s = np.einsum("nmk,mk->nm", rel, bore)             # along axis
            rr = np.linalg.norm(rel, axis=-1)
            d = np.sqrt(np.maximum(rr * rr - s * s, 0.0))      # off axis
            # Distance to the cone surface (negative inside); points
            # "behind" the apex are measured to the apex itself.
            dist = np.where(s * cos_r + d * sin_r >= 0.0,
                            d * cos_r - s * sin_r, rr)
            # Upper bound on speed relative to the (possibly moving) cone.
            speed = np.linalg.norm(v, axis=-1) + EARTH_ROTATION_RAD_S * np.hypot(
                r[..., 0], r[..., 1])
            if pointing.tracks_sky:
                speed = speed + EARTH_ROTATION_RAD_S * rr
            margin = speed * (0.5 * step) * SPEED_SAFETY + MARGIN_PAD_KM
            with np.errstate(invalid="ignore"):
                ok = (e == 0) & (dist <= margin)
            si, ti = np.nonzero(ok)
            hits_sat.append(si + i0)
            hits_t.append(ti + t0)

    if not hits_sat:
        return {}
    sats = np.concatenate(hits_sat)
    ts = np.concatenate(hits_t)
    order = np.lexsort((ts, sats))
    sats, ts = sats[order], ts[order]
    out = {}
    for s in np.unique(sats):
        out[int(s)] = ts[sats == s]
    return out


def _intervals(indices: np.ndarray, grid: np.ndarray):
    """Merge candidate grid indices into time intervals padded by one step."""
    last = len(grid) - 1
    runs = []
    start = prev = int(indices[0])
    for i in indices[1:]:
        i = int(i)
        if i - prev > 2:  # padded intervals would not overlap
            runs.append((start, prev))
            start = i
        prev = i
    runs.append((start, prev))
    return [(grid[max(a - 1, 0)], grid[min(b + 1, last)]) for a, b in runs]


def _crossings_in_interval(ev: _Evaluator, a: float, b: float, fine_step: float,
                           window: tuple[float, float]):
    """Return list of (entry, exit, entry_clipped, exit_clipped)."""
    n = max(int(np.ceil((b - a) / fine_step)), 1) + 1
    T = np.linspace(a, b, n)
    h = ev.h(T)
    inside = h < 0
    spans = []

    # Shallow local minima that may dip inside between samples.
    for k in range(1, n - 1):
        if inside[k] or not (h[k] <= h[k - 1] and h[k] <= h[k + 1]):
            continue
        slope = max(abs(h[k] - h[k - 1]), abs(h[k + 1] - h[k]))
        if h[k] >= slope or h[k] > 1e6:
            continue
        tm, hm = ev.golden_min(T[k - 1], T[k + 1])
        if hm < 0:
            spans.append((ev.bisect(T[k - 1], tm), ev.bisect(T[k + 1], tm), False, False))

    # Runs of inside samples.
    k = 0
    while k < n:
        if not inside[k]:
            k += 1
            continue
        j = k
        while j + 1 < n and inside[j + 1]:
            j += 1
        if k == 0:
            entry, e_clip = T[0], T[0] <= window[0]
        else:
            entry, e_clip = ev.bisect(T[k - 1], T[k]), False
        if j == n - 1:
            exit_, x_clip = T[-1], T[-1] >= window[1]
        else:
            exit_, x_clip = ev.bisect(T[j + 1], T[j]), False
        spans.append((entry, exit_, e_clip, x_clip))
        k = j + 1

    spans.sort()
    return spans


def _describe(ev: _Evaluator, sat_index, catalog: Catalog, span) -> Crossing:
    entry, exit_, e_clip, x_clip = span
    ts = np.linspace(entry, exit_, 41) if exit_ > entry else np.array([entry])
    off, _, _, _, rel_span, *_ = ev.geometry(ts)
    lit = is_sunlit(rel_span + ev.obs.position_itrf, sun_itrf(Times.from_unix(ts)))
    t_mid = float(ts[int(np.argmin(off))])
    dt = 0.5
    off, az, el, rng, rel, *_ = ev.geometry(np.array([t_mid - dt, t_mid, t_mid + dt]))
    u = rel / np.linalg.norm(rel, axis=-1, keepdims=True)
    ang = np.degrees(np.arccos(np.clip(np.dot(u[0], u[2]), -1.0, 1.0)))
    epoch = catalog.epochs[sat_index].astype("datetime64[ms]").astype(np.int64) / 1000.0
    return Crossing(
        norad_id=int(catalog.norad_ids[sat_index]),
        name=catalog.names[sat_index],
        entry=from_unix(entry),
        exit=from_unix(exit_),
        entry_clipped=bool(e_clip),
        exit_clipped=bool(x_clip),
        min_offaxis_deg=float(off[1]),
        az_deg=float(az[1]),
        el_deg=float(el[1]),
        range_km=float(rng[1]),
        angular_speed_deg_s=float(ang / (2 * dt)),
        epoch_age_days=float((t_mid - epoch) / 86400.0),
        sunlit_fraction=float(np.mean(lit)),
        sun_el_deg=float(sun_elevation_deg(ev.obs, Times.from_unix(t_mid))[0]),
    )


def find_crossings(
    catalog: Catalog,
    observer: Observer,
    pointing: Pointing,
    field: Field | float,
    start: datetime,
    end: datetime,
    coarse_step_s: float = 30.0,
    fine_step_s: float = 1.0,
    min_elevation_deg: float = 0.0,
) -> SearchResult:
    """Find every crossing of a field of view in [start, end].

    ``field`` is a Field (circle or rotated rectangle) or a number, meaning
    a circle of that radius in degrees.
    """
    field = as_field(field)
    if field.coarse_radius_deg() >= 90:
        raise ValueError("field is too large (must fit within 90 deg of its centre)")
    t_start, t_end = to_unix(start), to_unix(end)
    if t_end <= t_start:
        raise ValueError("end must be after start")

    clock = _time.perf_counter()
    grid = np.arange(t_start, t_end, coarse_step_s)
    if grid[-1] < t_end:
        grid = np.append(grid, t_end)

    candidates = _coarse_candidates(
        catalog, observer, pointing, field.coarse_radius_deg(), grid, coarse_step_s)

    crossings = []
    for sat_index, idx in candidates.items():
        ev = _Evaluator(catalog.satrecs[sat_index], observer, pointing,
                        field, min_elevation_deg)
        for a, b in _intervals(idx, grid):
            for span in _crossings_in_interval(ev, a, b, fine_step_s, (t_start, t_end)):
                crossings.append(_describe(ev, sat_index, catalog, span))

    crossings.sort(key=lambda c: c.entry)
    return SearchResult(
        crossings=crossings,
        satellites_searched=len(catalog),
        candidates=len(candidates),
        window_start=from_unix(t_start),
        window_end=from_unix(t_end),
        elapsed_s=_time.perf_counter() - clock,
        params=dict(field=field.describe(), coarse_step_s=coarse_step_s,
                    fine_step_s=fine_step_s, min_elevation_deg=min_elevation_deg),
    )
