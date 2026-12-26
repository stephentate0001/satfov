"""Command line: count satellites crossing a field of view (circle or camera frame).

Examples
--------
One target by name, 7-hour window (the default), 1 deg field radius:

    python -m satfov --lat 51.5 --lon -0.1 --target M27 --radius 1 \\
        --start 2026-12-25T18:00

Two targets sharing the same window:

    python -m satfov --lat 51.5 --lon -0.1 --target M27 --target "NGC 1272" \\
        --radius 1 --start 2026-12-25T18:00 --hours 5

A night plan with a separate window for each target (see examples/night.csv):

    python -m satfov --lat 51.5 --lon -0.1 --plan examples/night.csv --radius 1

Camera on a tripod (fixed azimuth/elevation) or raw RA/Dec (J2000 degrees):

    python -m satfov --lat 51.5 --lon -0.1 --az 135 --el 40 --radius 5
    python -m satfov --lat 51.5 --lon -0.1 --ra 84.05 --dec -1.2 --radius 1

Camera frame instead of a circle (rotated rectangle; angle is the position
angle of the image's up edge, north through east):

    python -m satfov --lat 43.65 --lon -79.38 --target M42 \
        --camera "ASI2600MC Pro" --focal-mm 250 --aperture-mm 51 --angle 90

Named targets and RA/Dec are only searched while above --min-el.
"""

from __future__ import annotations

import argparse
import csv
import sys
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .catalog import load_group, load_omm_json
from .equipment import EquipmentNotFound
from .geometry import AzElPointing, Observer
from .rig import Rig, framing_note
from .search import Crossing, find_crossings
from .session import (TargetRequest, _parse_time, custom_target, load_plan,
                      search_target)
from .targets import TargetNotFound, lookup

DEFAULT_WINDOW_HOURS = 7.0
DEFAULT_MAX_HOURS = 7.0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="satfov", description="Count satellites crossing a patch of sky.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="Object data: OpenNGC by Mattia Verga, CC BY-SA 4.0.")
    loc = p.add_argument_group("observer")
    loc.add_argument("--lat", type=float, required=True, help="latitude, deg (+N)")
    loc.add_argument("--lon", type=float, required=True, help="longitude, deg (+E)")
    loc.add_argument("--alt-m", type=float, default=0.0, help="altitude above WGS84, m")

    pt = p.add_argument_group(
        "what to look at (pick one: --target/--plan, --ra/--dec, or --az/--el)")
    pt.add_argument("--target", action="append", default=[], metavar="NAME",
                    help='object name, e.g. M27, "NGC 1272", "Dumbbell Nebula"; '
                         "repeat for several targets")
    pt.add_argument("--plan", type=Path,
                    help="CSV night plan: target,start,end and optionally radius, "
                         "min_el, camera, focal_mm, reducer, binning, angle")
    pt.add_argument("--ra", type=float, help="right ascension J2000, deg")
    pt.add_argument("--dec", type=float, help="declination J2000, deg")
    pt.add_argument("--az", type=float, help="azimuth, deg from north through east")
    pt.add_argument("--el", type=float, help="elevation, deg")
    fov = p.add_argument_group(
        "field of view (give --radius for a circle, or a camera setup for a frame)")
    fov.add_argument("--radius", type=float, help="circular field radius, deg")
    fov.add_argument("--camera", help='camera name, e.g. "ASI2600MC Pro", QHY268M')
    fov.add_argument("--sensor-px", help="custom sensor size in pixels, e.g. 6248x4176")
    fov.add_argument("--pixel-um", type=float, help="custom sensor pixel size, um")
    fov.add_argument("--focal-mm", type=float, help="telescope/lens focal length, mm")
    fov.add_argument("--aperture-mm", type=float, help="aperture, mm (for f-ratio only)")
    fov.add_argument("--reducer", help="reducer/Barlow factor (e.g. 0.8, 2) or name")
    fov.add_argument("--binning", type=int, default=1, help="camera binning (default 1)")
    fov.add_argument("--angle", type=float, default=0.0,
                     help="frame rotation, deg: position angle of the image's up edge "
                          "from north through east (alt-az: from the zenith direction "
                          "towards increasing azimuth). Default 0")
    fov.add_argument("--seeing", type=float, default=2.0,
                     help="typical seeing FWHM in arcsec, for sampling advice (default 2)")
    fov.add_argument("--equipment-dir", action="append", default=[], type=Path,
                     help="folder with your own cameras.csv (repeatable)")

    tw = p.add_argument_group("time window (UTC unless an offset such as -05:00 is given)")
    tw.add_argument("--start", type=_parse_time,
                    help="ISO time, e.g. 2026-12-25T18:00 (default: now)")
    tw.add_argument("--end", type=_parse_time, help="ISO end time")
    tw.add_argument("--hours", type=float, default=DEFAULT_WINDOW_HOURS,
                    help=f"window length if --end not given (default {DEFAULT_WINDOW_HOURS:g})")
    tw.add_argument("--max-hours", type=float, default=DEFAULT_MAX_HOURS,
                    help="refuse any single window longer than this, to keep run time "
                         f"predictable (default {DEFAULT_MAX_HOURS:g}; raise if needed)")

    d = p.add_argument_group("data")
    d.add_argument("--group", default="active",
                   help="CelesTrak group (default: active)")
    d.add_argument("--omm", type=Path, help="local OMM JSON file instead of CelesTrak")

    s = p.add_argument_group("search and output")
    s.add_argument("--step", type=float, default=30.0, help="coarse step, s")
    s.add_argument("--min-el", type=float, default=0.0,
                   help="ignore anything below this elevation, deg (default 0)")
    s.add_argument("--sun-el", type=float, default=-12.0,
                   help="count the sky as dark when the Sun is at or below this "
                        "elevation, deg (default -12)")
    s.add_argument("--csv", type=Path, help="also write all crossings to a CSV file")
    s.add_argument("--limit", type=int, default=50,
                   help="max table rows printed per target (default 50, 0 = all)")
    return p


def _error(msg: str) -> int:
    print(f"error: {msg}", file=sys.stderr)
    return 2


def _print_table(crossings: list[Crossing], limit: int):
    rows = crossings if limit == 0 else crossings[:limit]
    if not rows:
        return
    print(f"  {'NORAD':>6}  {'Name':<24} {'Entry (UTC)':<19} {'Exit':<8} "
          f"{'Dur s':>6} {'Off°':>5} {'Az°':>6} {'El°':>5} {'Range km':>9} {'°/s':>5}    {'Light':<6}")
    for c in rows:
        flag = ("<" if c.entry_clipped else " ") + (">" if c.exit_clipped else " ")
        print(f"  {c.norad_id:>6}  {c.name[:24]:<24} {c.entry:%Y-%m-%d %H:%M:%S} "
              f"{c.exit:%H:%M:%S} {c.duration_s:6.1f} {c.min_offaxis_deg:5.2f} "
              f"{c.az_deg:6.1f} {c.el_deg:5.1f} {c.range_km:9.0f} "
              f"{c.angular_speed_deg_s:5.2f}{flag}  {_light(c)}")
    if len(rows) < len(crossings):
        print(f"  ... {len(crossings) - len(rows)} more (use --limit 0 or --csv)")
    if any(c.entry_clipped or c.exit_clipped for c in rows):
        print("  < already in field at window start, > still in field at window end")


def _light(c: Crossing) -> str:
    if not c.sunlit:
        return "shadow"
    return "lit" if c.sunlit_fraction == 1 else "part"


def _light_summary(crossings: list[Crossing], sun_el: float) -> str:
    lit = sum(c.sunlit for c in crossings)
    dark = sum(c.sunlit_in_dark_sky(sun_el) for c in crossings)
    return f"{lit} sunlit; {dark} sunlit with the Sun at or below {sun_el:g}°"


def _fmt_window(a: datetime, b: datetime) -> str:
    """Format a window in UTC (inputs may carry any offset)."""
    a, b = a.astimezone(timezone.utc), b.astimezone(timezone.utc)
    same_day = a.date() == b.date()
    return f"{a:%Y-%m-%d %H:%M}–{b:%H:%M}" if same_day else f"{a:%Y-%m-%d %H:%M}–{b:%m-%d %H:%M}"


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)

    modes = [bool(args.target or args.plan), args.ra is not None or args.dec is not None,
             args.az is not None or args.el is not None]
    if sum(modes) != 1:
        return _error("pick exactly one of: --target/--plan, --ra/--dec, or --az/--el")
    if (args.ra is None) != (args.dec is None) or (args.az is None) != (args.el is None):
        return _error("--ra needs --dec, and --az needs --el")
    rig_keys = ("camera", "sensor_px", "pixel_um", "focal_mm", "reducer")
    has_rig = any(getattr(args, k) is not None for k in rig_keys)
    if has_rig and args.radius is not None:
        return _error("give either --radius (circle) or a camera setup, not both")
    if not has_rig and args.radius is None and not args.plan:
        return _error("--radius is required (or give a camera setup: "
                      "--camera NAME --focal-mm MM)")
    extra = tuple(str(d) for d in args.equipment_dir)
    base = dict(camera=args.camera, sensor_px=args.sensor_px, pixel_um=args.pixel_um,
                focal_mm=args.focal_mm, reducer=args.reducer, binning=args.binning,
                aperture_mm=args.aperture_mm, angle_deg=args.angle, extra_dirs=extra)
    try:
        rig = Rig.build(**base) if has_rig else None
    except (EquipmentNotFound, ValueError) as e:
        return _error(str(e))

    def make_field(row):
        """Night-plan row -> (field, rig), using row values over CLI ones."""
        kw = dict(base)
        if row.get("camera"):
            kw.update(camera=row["camera"], sensor_px=None, pixel_um=None)
        for col, key, conv in (("focal_mm", "focal_mm", float), ("reducer", "reducer", str),
                               ("binning", "binning", int), ("angle", "angle_deg", float)):
            if row.get(col):
                kw[key] = conv(row[col])
        if not any(kw.get(k) for k in rig_keys):
            raise ValueError("no field size (add radius or camera columns, "
                             "or use --radius / --camera)")
        r = Rig.build(**kw)
        return r.field(), r

    start = args.start or datetime.now(timezone.utc).replace(microsecond=0)
    end = args.end or start + timedelta(hours=args.hours)

    # Build the list of (request, target-or-None) jobs.
    jobs = []
    try:
        if args.plan:
            for req in load_plan(args.plan, args.radius, args.min_el,
                                 make_field=None if args.radius is not None else make_field):
                jobs.append((req, None))
        field = rig.field() if rig else args.radius
        for name in args.target:
            jobs.append((TargetRequest(name, start, end, field, args.min_el, rig), None))
        if args.ra is not None:
            jobs.append((TargetRequest("", start, end, field, args.min_el, rig),
                         custom_target(args.ra, args.dec)))
        # Resolve names up front so typos fail before any slow work.
        jobs = [(req, tgt or lookup(req.query)) for req, tgt in jobs]
    except (TargetNotFound, EquipmentNotFound, ValueError, OSError) as e:
        return _error(str(e))

    windows = [(r.start, r.end) for r, _ in jobs] or [(start, end)]
    for a, b in windows:
        hours = (b - a).total_seconds() / 3600
        if hours <= 0:
            return _error(f"window {a:%Y-%m-%d %H:%M} -> {b:%H:%M} must end after it starts")
        if hours > args.max_hours:
            return _error(f"a window is {hours:g} h, longer than --max-hours "
                          f"{args.max_hours:g}. Shorten it or raise --max-hours.")

    catalog = load_omm_json(args.omm) if args.omm else load_group(args.group)
    observer = Observer(args.lat, args.lon, args.alt_m)
    if catalog.downloaded_at:
        age_h = (datetime.now(timezone.utc) - catalog.downloaded_at).total_seconds() / 3600
        print(f"Orbit data {len(catalog)} objects, downloaded {age_h:.1f} h ago")
    if rig:
        print(f"Setup      {rig.describe(args.seeing)}")

    all_rows: list[tuple[str, Crossing]] = []

    if args.az is not None:  # fixed alt-az: one plain search
        field = rig.field() if rig else args.radius
        res = find_crossings(catalog, observer, AzElPointing(args.az, args.el),
                             field, start, end, coarse_step_s=args.step,
                             min_elevation_deg=args.min_el)
        label = f"Az {args.az:g} El {args.el:g}"
        print(f"\n{label}   {_fmt_window(start, end)} UTC   field {res.params['field']}")
        print(f"  {res.unique_satellites} satellites, {res.total_crossings} crossings "
              f"({res.elapsed_s:.1f} s)")
        if res.crossings:
            print(f"  {_light_summary(res.crossings, args.sun_el)}")
        _print_table(res.crossings, args.limit)
        all_rows += [(label, c) for c in res.crossings]
    else:
        for req, target in jobs:
            r = search_target(catalog, observer, req, target=target,
                              coarse_step_s=args.step)
            t = r.target
            print(f"\n{t.label}" + (f" — {t.type_name} in {t.constellation}"
                                     if t.type else ""))
            print(f"  RA {t.ra_deg:.4f}° Dec {t.dec_deg:+.4f}°   "
                  f"window {_fmt_window(req.start, req.end)} UTC   field {req.field.describe()}")
            if req.rig is not None and (rig is None or
                                        replace(req.rig, angle_deg=rig.angle_deg) != rig):
                print(f"  Setup {req.rig.describe(args.seeing)}")
            note = framing_note(t, req.rig) if req.rig is not None else None
            if note:
                print(f"  Framing: {note}")
            if not r.up_windows:
                print(f"  Never above {req.min_elevation_deg:g}° in this window "
                      f"(highest {r.el_max_deg:.1f}°). Nothing searched.")
                continue
            up = ", ".join(_fmt_window(a, b) for a, b in r.up_windows)
            print(f"  Above {req.min_elevation_deg:g}° for {r.hours_up:.1f} h ({up}); "
                  f"elevation {r.el_start_deg:.0f}° → {r.el_end_deg:.0f}°, "
                  f"max {r.el_max_deg:.0f}°")
            print(f"  {r.unique_satellites} satellites, {r.total_crossings} crossings "
                  f"({r.elapsed_s:.1f} s)")
            if r.crossings:
                print(f"  {_light_summary(r.crossings, args.sun_el)}")
            _print_table(r.crossings, args.limit)
            all_rows += [(t.label, c) for c in r.crossings]

    if len(jobs) > 1:
        unique = len({c.norad_id for _, c in all_rows})
        print(f"\nTotal for the night: {unique} unique satellites, "
              f"{len(all_rows)} crossings across {len(jobs)} targets")
        if all_rows:
            print(f"  {_light_summary([c for _, c in all_rows], args.sun_el)}")

    ages = [c.epoch_age_days for _, c in all_rows]
    if ages and max(ages) > 3:
        print(f"\nWarning: some orbit data is {max(ages):.1f} days old at crossing time; "
              "those predictions may be off.")

    if args.csv:
        with args.csv.open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["target", "norad_id", "name", "entry_utc", "exit_utc",
                        "duration_s", "entry_clipped", "exit_clipped", "min_offaxis_deg",
                        "az_deg", "el_deg", "range_km", "angular_speed_deg_s",
                        "epoch_age_days", "sunlit_fraction", "sun_el_deg"])
            for label, c in all_rows:
                w.writerow([label, c.norad_id, c.name, c.entry.isoformat(),
                            c.exit.isoformat(), f"{c.duration_s:.3f}", c.entry_clipped,
                            c.exit_clipped, f"{c.min_offaxis_deg:.4f}", f"{c.az_deg:.3f}",
                            f"{c.el_deg:.3f}", f"{c.range_km:.1f}",
                            f"{c.angular_speed_deg_s:.4f}", f"{c.epoch_age_days:.2f}",
                            f"{c.sunlit_fraction:.3f}", f"{c.sun_el_deg:.2f}"])
        print(f"\nWrote {len(all_rows)} rows to {args.csv}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
