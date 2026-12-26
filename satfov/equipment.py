"""Equipment database: cameras, telescopes and reducers/Barlows.

Bundled data lives in satfov/data/equipment/*.csv and was compiled from
manufacturers' published specifications (each row records its source URL).
Users can add their own equipment in a CSV with the same columns, passed
with --equipment-dir or saved in ~/.satfov/equipment/.
"""

from __future__ import annotations

import csv
import difflib
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

BUNDLED_DIR = Path(__file__).resolve().parent / "data" / "equipment"
USER_DIR = Path.home() / ".satfov" / "equipment"


class EquipmentNotFound(LookupError):
    def __init__(self, kind: str, query: str, suggestions: list[str]):
        self.suggestions = suggestions
        hint = f" Did you mean: {'; '.join(suggestions)}?" if suggestions else ""
        super().__init__(f"Unknown {kind} {query!r}.{hint}")


@dataclass(frozen=True)
class Camera:
    manufacturer: str
    model: str
    category: str
    colour: str
    sensor: str
    width_px: int
    height_px: int
    pixel_um: float
    source_url: str = ""
    user: bool = False

    @property
    def name(self) -> str:
        return f"{self.manufacturer} {self.model}"

    @property
    def sensor_mm(self) -> tuple[float, float]:
        return self.width_px * self.pixel_um / 1000, self.height_px * self.pixel_um / 1000


@dataclass(frozen=True)
class Telescope:
    manufacturer: str
    model: str
    category: str
    aperture_mm: float | None
    focal_length_mm: float
    source_url: str = ""
    user: bool = False

    @property
    def name(self) -> str:
        return f"{self.manufacturer} {self.model}"

    @property
    def f_ratio(self) -> float | None:
        return self.focal_length_mm / self.aperture_mm if self.aperture_mm else None


@dataclass(frozen=True)
class Reducer:
    manufacturer: str
    model: str
    kind: str
    factor: float
    intended_for: str = ""
    source_url: str = ""
    user: bool = False

    @property
    def name(self) -> str:
        return f"{self.manufacturer} {self.model}"


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9.]", "", text.lower())


def _num(v):
    try:
        return float(v) if v not in (None, "") else None
    except ValueError:
        return None


def _rows(fname: str, dirs: tuple[Path, ...]):
    for d, is_user in [(BUNDLED_DIR, False)] + [(Path(x), True) for x in dirs]:
        path = d / fname
        if not path.exists():
            continue
        with path.open(newline="", encoding="utf-8") as fh:
            lines = [ln for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
        for row in csv.DictReader(lines):
            yield {k.strip(): (v or "").strip() for k, v in row.items() if k}, is_user


def _user_dirs(extra) -> tuple[Path, ...]:
    dirs = [USER_DIR] if USER_DIR.exists() else []
    dirs += [Path(p) for p in (extra or [])]
    return tuple(dirs)


@lru_cache(maxsize=8)
def cameras(extra_dirs: tuple = ()) -> list[Camera]:
    out = []
    for r, user in _rows("cameras.csv", _user_dirs(extra_dirs)):
        try:
            out.append(Camera(r["manufacturer"], r["model"], r.get("category", ""),
                              r.get("colour", ""), r.get("sensor", ""),
                              int(float(r["width_px"])), int(float(r["height_px"])),
                              float(r["pixel_um"]), r.get("source_url", ""), user))
        except (KeyError, ValueError):
            continue
    return out


@lru_cache(maxsize=8)
def telescopes(extra_dirs: tuple = ()) -> list[Telescope]:
    out = []
    for r, user in _rows("telescopes.csv", _user_dirs(extra_dirs)):
        try:
            out.append(Telescope(r["manufacturer"], r["model"], r.get("category", ""),
                                 _num(r.get("aperture_mm")), float(r["focal_length_mm"]),
                                 r.get("source_url", ""), user))
        except (KeyError, ValueError):
            continue
    return out


@lru_cache(maxsize=8)
def reducers(extra_dirs: tuple = ()) -> list[Reducer]:
    out = []
    for r, user in _rows("reducers.csv", _user_dirs(extra_dirs)):
        try:
            out.append(Reducer(r["manufacturer"], r["model"], r.get("kind", ""),
                               float(r["factor"]), r.get("intended_for", ""),
                               r.get("source_url", ""), user))
        except (KeyError, ValueError):
            continue
    return out


def find(items, query: str, kind: str):
    """Find one item by name.

    An exact match on "manufacturer model" or on the model alone wins
    (user entries before bundled ones). Otherwise a partial match is used
    if it is unique; if several match, the error lists them.
    """
    q = _key(query)
    if not q:
        raise EquipmentNotFound(kind, query, [])
    exact = [it for it in items if q in (_key(it.name), _key(it.model))]
    if exact:
        return sorted(exact, key=lambda i: not i.user)[0]
    partial = [it for it in items if q in _key(it.name)]
    names = sorted({it.name for it in partial}, key=len)
    if len(names) == 1:
        return sorted(partial, key=lambda i: not i.user)[0]
    if names:
        raise EquipmentNotFound(kind, query, names[:8])
    by_key = {}
    for it in items:
        by_key.setdefault(_key(it.model), it.name)
        by_key.setdefault(_key(it.name), it.name)
    sugg = []
    for k in difflib.get_close_matches(q, list(by_key), n=8, cutoff=0.6):
        if by_key[k] not in sugg:
            sugg.append(by_key[k])
    raise EquipmentNotFound(kind, query, sugg[:5])


def find_camera(query: str, extra_dirs: tuple = ()) -> Camera:
    return find(cameras(tuple(extra_dirs)), query, "camera")


def find_telescope(query: str, extra_dirs: tuple = ()) -> Telescope:
    return find(telescopes(tuple(extra_dirs)), query, "telescope")


def find_reducer(query: str, extra_dirs: tuple = ()) -> Reducer:
    return find(reducers(tuple(extra_dirs)), query, "reducer/Barlow")
