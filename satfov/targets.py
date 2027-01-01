"""Look up deep-sky objects by name in the bundled OpenNGC catalog.

Accepted forms (case and spaces don't matter):
    M27, M 27, Messier 27        NGC 1272, NGC1272, ngc 0224
    IC 434, IC434                C 9 / B 33 / Mel 22 (OpenNGC addendum)
    PGC 12384, UGC 2662, ...     cross-identifiers listed by OpenNGC
    "Dumbbell Nebula"            common names

OpenNGC (c) Mattia Verga, CC BY-SA 4.0. See satfov/data/openngc/NOTICE.md.
"""

from __future__ import annotations

import csv
import difflib
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data" / "openngc"
NEBULA_DIR = Path(__file__).resolve().parent / "data" / "nebulae"

TYPE_NAMES = {
    "*": "star", "**": "double star", "*Ass": "stellar association",
    "OCl": "open cluster", "GCl": "globular cluster", "Cl+N": "cluster + nebula",
    "G": "galaxy", "GPair": "galaxy pair", "GTrpl": "galaxy triplet",
    "GGroup": "galaxy group", "PN": "planetary nebula", "HII": "HII region",
    "DrkN": "dark nebula", "EmN": "emission nebula", "Neb": "nebula",
    "RfN": "reflection nebula", "SNR": "supernova remnant", "Nova": "nova",
    "NonEx": "nonexistent", "Other": "other",
}


# OpenNGC records M102 as a second sighting of M101. Most lists today take it to
# be NGC 5866.
EXTRA_MESSIER = {"NGC5866": 102}


class TargetNotFound(LookupError):
    def __init__(self, query: str, suggestions: list[str]):
        self.query = query
        self.suggestions = suggestions
        hint = f" Did you mean: {', '.join(suggestions)}?" if suggestions else ""
        super().__init__(f"Unknown object {query!r}.{hint}")


@dataclass(frozen=True)
class Target:
    name: str                    # OpenNGC primary name, e.g. NGC6853
    ra_deg: float                # J2000
    dec_deg: float
    type: str
    constellation: str
    messier: int | None
    common_names: tuple[str, ...]
    major_axis_arcmin: float | None
    minor_axis_arcmin: float | None
    v_mag: float | None
    pos_angle: float | None = None   # major axis, north through east
    b_mag: float | None = None

    @property
    def label(self) -> str:
        """Human-friendly name, e.g. 'M27 (NGC 6853, Dumbbell Nebula)'."""
        primary = _pretty(self.name)
        extra = []
        if self.messier:
            if normalize(self.name) != f"M{self.messier}":
                extra.append(primary)
            primary = f"M{self.messier}"
        if self.common_names:
            extra.append(self.common_names[0])
        return f"{primary} ({', '.join(extra)})" if extra else primary

    @property
    def type_name(self) -> str:
        return TYPE_NAMES.get(self.type, self.type)


def normalize(text: str) -> str:
    """Canonical lookup key: upper case, no spaces, no leading zeros."""
    key = re.sub(r"[\s_]+", "", text.strip().upper())
    key = re.sub(r"^MESSIER", "M", key)
    m = re.match(r"^([A-Z]+)0*(\d.*)$", key)
    if m:
        key = m.group(1) + m.group(2)
    return key


def _common_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _pretty(name: str) -> str:
    # Sharpless names are written Sh2-155, with nothing between the parts.
    if re.match(r"^Sh2-\d+$", name):
        return name
    m = re.match(r"^([A-Za-z]+)0*(\d.*)$", name)
    return f"{m.group(1)} {m.group(2)}" if m else name


def _hms(text: str) -> float:
    h, m, s = (float(x) for x in text.split(":"))
    return 15.0 * (h + m / 60 + s / 3600)


def _dms(text: str) -> float:
    sign = -1.0 if text.strip().startswith("-") else 1.0
    d, m, s = (abs(float(x)) for x in text.strip().lstrip("+-").split(":"))
    return sign * (d + m / 60 + s / 3600)


def _num(text: str):
    try:
        return float(text) if text else None
    except ValueError:
        return None


@lru_cache(maxsize=1)
@lru_cache(maxsize=1)
def _nebulae() -> tuple[dict, ...]:
    """The Sharpless and Lynds rows, from data/nebulae/nebulae.csv."""
    path = NEBULA_DIR / "nebulae.csv"
    if not path.exists():
        return ()
    with path.open(newline="", encoding="utf-8") as fh:
        return tuple(csv.DictReader(fh, delimiter=";"))


def _nebula_keys(name: str) -> list[str]:
    """The ways people write a Sharpless or Lynds name."""
    m = re.match(r"^Sh2-(\d+)$", name)
    if m:
        return [name, f"Sh2 {m.group(1)}", f"Sharpless {m.group(1)}"]
    return [name]


def _catalog():
    """Return (index: key -> Target, common: key -> Target)."""
    rows = []
    for fname in ("NGC.csv", "addendum.csv"):
        with (DATA_DIR / fname).open(newline="", encoding="utf-8") as fh:
            rows.extend(csv.DictReader(fh, delimiter=";"))

    targets: dict[str, Target] = {}
    dups: list[dict] = []
    for r in rows:
        if r["Type"] == "Dup":
            dups.append(r)
            continue
        if not r["RA"] or not r["Dec"] or r["Type"] == "NonEx":
            continue
        commons = tuple(c.strip() for c in r["Common names"].split(",") if c.strip())
        targets[r["Name"]] = Target(
            name=r["Name"],
            ra_deg=_hms(r["RA"]),
            dec_deg=_dms(r["Dec"]),
            type=r["Type"],
            constellation=r["Const"],
            messier=int(r["M"]) if r["M"] else EXTRA_MESSIER.get(r["Name"]),
            common_names=commons,
            major_axis_arcmin=_num(r["MajAx"]),
            minor_axis_arcmin=_num(r["MinAx"]),
            v_mag=_num(r["V-Mag"]),
            pos_angle=_num(r["PosAng"]),
            b_mag=_num(r["B-Mag"]),
        )

    index: dict[str, Target] = {}
    common: dict[str, Target] = {}

    def add(key: str, t: Target):
        index.setdefault(normalize(key), t)

    # Primary names and Messier numbers first so they win any collision.
    for t in targets.values():
        add(t.name, t)
    for t in targets.values():
        if t.messier:
            index[f"M{t.messier}"] = t
    # Duplicate entries point to the object they duplicate.
    for r in dups:
        ref = (f"NGC{r['NGC']}" if r["NGC"] else f"IC{r['IC']}" if r["IC"] else None)
        if ref and ref in targets:
            add(r["Name"], targets[ref])
            if r["M"]:
                index.setdefault(f"M{int(r['M'])}", targets[ref])
    # The Sharpless and Lynds nebulae, many of which the catalogue does not
    # otherwise have. One that it does keeps its own entry and gains the name.
    for r in _nebulae():
        same = r["same_as"]
        if same:
            t = targets.get(same)
            if t is None:
                continue
        else:
            t = Target(
                name=r["name"], ra_deg=float(r["ra_deg"]), dec_deg=float(r["dec_deg"]),
                type=r["type"], constellation=r["constellation"], messier=None,
                common_names=(r["common"],) if r["common"] else (),
                major_axis_arcmin=_num(r["major_axis_arcmin"]),
                minor_axis_arcmin=_num(r["minor_axis_arcmin"]), v_mag=None)
            targets[t.name] = t
        for key in _nebula_keys(r["name"]):
            add(key, t)
        if r["common"]:
            common.setdefault(_common_key(r["common"]), t)

    # Cross-identifiers (PGC, UGC, LBN, ...) and common names last.
    for r in rows:
        t = targets.get(r["Name"])
        if t is None:
            continue
        for ident in r["Identifiers"].split(","):
            if ident.strip():
                add(ident, t)
        for c in t.common_names:
            common.setdefault(_common_key(c), t)
    return index, common


def lookup(query: str) -> Target:
    """Find an object by catalogue designation or common name."""
    index, common = _catalog()
    t = index.get(normalize(query)) or common.get(_common_key(query))
    if t is not None:
        return t
    # Allow partial common names, e.g. "dumbbell" or "orion nebula".
    ck = _common_key(query)
    if len(ck) >= 4:
        hits = {v.name: v for k, v in common.items() if ck in k}
        if len(hits) == 1:
            return next(iter(hits.values()))
    keys = list(index) + list(common)
    suggestions = difflib.get_close_matches(normalize(query), keys, n=5, cutoff=0.75)
    if ck:
        suggestions += [k for k in difflib.get_close_matches(ck, list(common), n=3)
                        if k not in suggestions]
    pretty = []
    for s in suggestions:
        tgt = index.get(s) or common.get(s)
        if tgt and tgt.label not in pretty:
            pretty.append(tgt.label)
    raise TargetNotFound(query, pretty[:5])


def search(query: str, limit: int = 10) -> list[Target]:
    """Type-ahead search: designations starting with the query, then
    common names containing it. Messier objects first."""
    index, common = _catalog()
    q, ck = normalize(query), _common_key(query)
    if not q:
        return []
    seen: dict[str, Target] = {}

    def add(t: Target):
        if t.name not in seen:
            seen[t.name] = t

    exact = index.get(q) or common.get(ck)
    if exact:
        add(exact)
    prefix = [t for k, t in index.items() if k.startswith(q)]
    # Prefer M, then NGC/IC, then shorter designations (M1 before M101).
    rank = {"M": 0, "NGC": 1, "IC": 2}
    def order(t: Target):
        if t.messier and q.startswith("M"):
            return (0, t.messier, 0, "")
        prefix_ = re.match(r"[A-Za-z]+", t.name).group(0).upper()
        return (1, rank.get(prefix_, 3), len(t.name), t.name)

    prefix.sort(key=order)
    for t in prefix:
        add(t)
        if len(seen) >= limit:
            return list(seen.values())
    if len(ck) >= 3:
        for k, t in common.items():
            if ck in k:
                add(t)
                if len(seen) >= limit:
                    break
    return list(seen.values())[:limit]
