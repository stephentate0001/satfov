"""Web API (FastAPI) and server for the React front end.

Run with:  uv run satfov-web        (then open http://127.0.0.1:8000)

Endpoints (JSON):
    GET  /api/status            orbit catalog size and age
    GET  /api/cameras           bundled + user cameras
    GET  /api/targets?q=M4      type-ahead object search
    POST /api/fov               field of view for a camera setup
    POST /api/search            satellites crossing the field for 1+ targets
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field as PField

from . import catalog as catalog_mod
from .equipment import EquipmentNotFound, cameras
from .fov import sampling_advice
from .geometry import Observer, RaDecPointing, to_unix
from .rig import Rig, framing_note
from .session import TargetRequest, custom_target, search_target, target_elevation
from .targets import Target, TargetNotFound, lookup, search as search_targets

ROOT = Path(__file__).resolve().parent.parent
WEB_SRC = ROOT / "web"
WEB_DIST = Path(__file__).resolve().parent / "web_dist"
CATALOG_GROUP = "active"
CATALOG_RELOAD_S = 2 * 3600
ELEVATION_STEP_S = 300.0

app = FastAPI(title="Satellite FOV counter", version="0.2.0")


# --- Orbit catalog, loaded once and refreshed every couple of hours -------

class _CatalogCache:
    def __init__(self):
        self._lock = threading.Lock()
        self._catalog = None
        self._loaded = 0.0

    def get(self):
        with self._lock:
            if self._catalog is None or time.time() - self._loaded > CATALOG_RELOAD_S:
                self._catalog = catalog_mod.load_group(CATALOG_GROUP)
                self._loaded = time.time()
            return self._catalog

    def set(self, catalog):  # for tests
        with self._lock:
            self._catalog, self._loaded = catalog, time.time()


CATALOG = _CatalogCache()


# --- Request / response models ---------------------------------------------

class ObserverIn(BaseModel):
    lat: float = PField(ge=-90, le=90)
    lon: float = PField(ge=-180, le=180)
    alt_m: float = 0.0


class CameraSetupIn(BaseModel):
    camera: str | None = None
    sensor_px: str | None = None
    pixel_um: float | None = None
    focal_mm: float | None = None
    aperture_mm: float | None = None
    reducer: str | None = None
    binning: int = 1
    angle_deg: float = 0.0
    seeing_arcsec: float = 2.0


class FieldIn(BaseModel):
    kind: Literal["circle", "camera"] = "camera"
    radius_deg: float | None = None
    setup: CameraSetupIn | None = None


class TargetIn(BaseModel):
    name: str | None = None
    ra_deg: float | None = None
    dec_deg: float | None = None
    start: datetime
    end: datetime
    angle_deg: float | None = None     # overrides the setup's angle
    min_el_deg: float = 0.0


class SearchIn(BaseModel):
    observer: ObserverIn
    field: FieldIn
    targets: list[TargetIn] = PField(min_length=1, max_length=12)
    max_hours: float = 7.0


def _target_json(t: Target) -> dict:
    return dict(name=t.name, label=t.label, ra_deg=t.ra_deg, dec_deg=t.dec_deg,
                type=t.type_name if t.type else "", constellation=t.constellation,
                messier=t.messier, common_names=list(t.common_names),
                major_axis_arcmin=t.major_axis_arcmin, minor_axis_arcmin=t.minor_axis_arcmin,
                v_mag=t.v_mag)


def _rig(setup: CameraSetupIn, angle: float | None = None) -> Rig:
    return Rig.build(camera=setup.camera or None, sensor_px=setup.sensor_px or None,
                     pixel_um=setup.pixel_um, focal_mm=setup.focal_mm,
                     reducer=setup.reducer or None, binning=setup.binning,
                     aperture_mm=setup.aperture_mm,
                     angle_deg=setup.angle_deg if angle is None else angle)


def _fov_json(rig: Rig, seeing: float) -> dict:
    f = rig.imaging
    return dict(camera=rig.camera_name, width_deg=f.width_deg, height_deg=f.height_deg,
                diagonal_deg=f.diagonal_deg, scale_arcsec_px=f.scale_arcsec_px,
                effective_focal_mm=f.effective_focal_mm, f_ratio=f.f_ratio,
                width_px=f.width_px, height_px=f.height_px, angle_deg=rig.angle_deg,
                sampling=sampling_advice(f.scale_arcsec_px, seeing),
                summary=rig.describe(seeing))


def _bad(msg: str):
    raise HTTPException(status_code=400, detail=msg)


# --- Endpoints -------------------------------------------------------------

@app.get("/api/status")
def status():
    cat = CATALOG.get()
    return dict(objects=len(cat), group=CATALOG_GROUP,
                downloaded_at=cat.downloaded_at.isoformat() if cat.downloaded_at else None)


@app.get("/api/cameras")
def list_cameras():
    return [dict(id=c.name, manufacturer=c.manufacturer, model=c.model,
                 category=c.category, colour=c.colour, sensor=c.sensor,
                 width_px=c.width_px, height_px=c.height_px, pixel_um=c.pixel_um,
                 user=c.user)
            for c in sorted(cameras(), key=lambda c: (c.manufacturer, c.model))]


@app.get("/api/targets")
def find_targets(q: str = "", limit: int = 10):
    return [_target_json(t) for t in search_targets(q, min(max(limit, 1), 25))]


@app.post("/api/fov")
def fov(setup: CameraSetupIn):
    try:
        return _fov_json(_rig(setup), setup.seeing_arcsec)
    except (EquipmentNotFound, ValueError) as e:
        _bad(str(e))


@app.post("/api/search")
def search(body: SearchIn):
    # Validate everything before any slow work.
    jobs = []
    seeing = body.field.setup.seeing_arcsec if body.field.setup else 2.0
    for i, t in enumerate(body.targets, start=1):
        start, end = t.start, t.end
        if start.tzinfo is None or end.tzinfo is None:
            _bad(f"target {i}: times must include a time-zone offset")
        hours = (end - start).total_seconds() / 3600
        if hours <= 0:
            _bad(f"target {i}: the window must end after it starts")
        if hours > body.max_hours:
            _bad(f"target {i}: window is {hours:.1f} h, longer than the {body.max_hours:g} h limit")
        try:
            if t.name:
                target = lookup(t.name)
            elif t.ra_deg is not None and t.dec_deg is not None:
                target = custom_target(t.ra_deg, t.dec_deg)
            else:
                _bad(f"target {i}: give a name or RA/Dec")
            if body.field.kind == "circle":
                if not body.field.radius_deg:
                    _bad("circle field needs radius_deg")
                rig, field = None, body.field.radius_deg
            else:
                if body.field.setup is None:
                    _bad("camera field needs a setup")
                rig = _rig(body.field.setup, t.angle_deg)
                field = rig.field()
            req = TargetRequest(target.name, start, end, field, t.min_el_deg, rig)
        except (TargetNotFound, EquipmentNotFound, ValueError) as e:
            _bad(f"target {i}: {e}")
        jobs.append((req, target))

    cat = CATALOG.get()
    observer = Observer(body.observer.lat, body.observer.lon, body.observer.alt_m)
    out_targets, all_ids, total = [], set(), 0
    for req, target in jobs:
        r = search_target(cat, observer, req, target=target)
        pointing = RaDecPointing(target.ra_deg, target.dec_deg)
        t0, t1 = to_unix(req.start), to_unix(req.end)
        grid = np.arange(t0, t1 + 1, ELEVATION_STEP_S)
        el = target_elevation(observer, pointing, grid)
        crossings = [dict(
            norad_id=c.norad_id, name=c.name, entry=c.entry.isoformat(),
            exit=c.exit.isoformat(), duration_s=round(c.duration_s, 3),
            entry_clipped=c.entry_clipped, exit_clipped=c.exit_clipped,
            min_offaxis_deg=round(c.min_offaxis_deg, 4), az_deg=round(c.az_deg, 2),
            el_deg=round(c.el_deg, 2), range_km=round(c.range_km, 1),
            angular_speed_deg_s=round(c.angular_speed_deg_s, 4),
            epoch_age_days=round(c.epoch_age_days, 2),
        ) for c in r.crossings]
        all_ids |= {c.norad_id for c in r.crossings}
        total += r.total_crossings
        out_targets.append(dict(
            target=_target_json(target),
            start=req.start.isoformat(), end=req.end.isoformat(),
            min_el_deg=req.min_elevation_deg,
            field=req.field.describe(),
            fov=_fov_json(req.rig, seeing) if req.rig else None,
            framing=framing_note(target, req.rig) if req.rig else None,
            up_windows=[[a.isoformat(), b.isoformat()] for a, b in r.up_windows],
            hours_up=r.hours_up, el_max_deg=r.el_max_deg,
            elevation=[[datetime.fromtimestamp(t, timezone.utc).isoformat(), round(float(e), 2)]
                       for t, e in zip(grid, el)],
            unique_satellites=r.unique_satellites, total_crossings=r.total_crossings,
            elapsed_s=round(r.elapsed_s, 2), crossings=crossings,
        ))
    ages = [c["epoch_age_days"] for t in out_targets for c in t["crossings"]]
    return dict(
        catalog=dict(objects=len(cat),
                     downloaded_at=cat.downloaded_at.isoformat() if cat.downloaded_at else None),
        targets=out_targets,
        night=dict(unique_satellites=len(all_ids), total_crossings=total,
                   max_epoch_age_days=max(ages) if ages else None),
    )


# --- Static front end --------------------------------------------------------

def _mount_frontend():
    if not (WEB_DIST / "index.html").exists():
        @app.get("/")
        def no_frontend():
            return {"message": "Front end not built. Run `uv run satfov-web` "
                               "(it builds automatically) or `npm run build` in web/."}
        return
    app.mount("/assets", StaticFiles(directory=WEB_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = WEB_DIST / path
        if path and f.is_file() and WEB_DIST in f.resolve().parents:
            return FileResponse(f)
        return FileResponse(WEB_DIST / "index.html")


def _needs_build() -> bool:
    index = WEB_DIST / "index.html"
    if not index.exists() or not (WEB_DIST / "catalog.json").exists():
        return True
    built = index.stat().st_mtime
    srcs = [p for p in (WEB_SRC / "src").rglob("*") if p.is_file()]
    srcs += [WEB_SRC / n for n in ("index.html", "package.json", "vite.config.js")]
    srcs.append(catalog_mod.DEFAULT_CACHE_DIR / f"{CATALOG_GROUP}.json")
    return any(p.exists() and p.stat().st_mtime > built for p in srcs)


def build_frontend(force: bool = False) -> bool:
    """Build the React app into satfov/web_dist with npm. Returns success."""
    if not force and not _needs_build():
        return True
    npm = shutil.which("npm")
    if not npm or not (WEB_SRC / "package.json").exists():
        print("! npm not found or web/ missing; serving the API only.")
        return False
    if not (WEB_SRC / "node_modules").exists():
        print("Installing front-end packages (first run only)...")
        subprocess.run([npm, "install"], cwd=WEB_SRC, check=True)
    print("Building the front end...")
    # The page searches in the browser, from JSON files built into it.
    catalog_mod.fetch_group(CATALOG_GROUP)
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_static_data.py")], check=True)
    subprocess.run([npm, "run", "build"], cwd=WEB_SRC, check=True)
    return True


def main(argv=None):
    import uvicorn

    p = argparse.ArgumentParser(prog="satfov-web", description="Run the web app.")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--no-build", action="store_true",
                   help="don't (re)build the React front end before starting")
    args = p.parse_args(argv)
    if not args.no_build:
        build_frontend()
    _mount_frontend()
    print(f"Satellite FOV counter: http://{args.host}:{args.port}")
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
