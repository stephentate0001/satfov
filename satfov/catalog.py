"""Download, cache and load orbit data (OMM JSON) from CelesTrak.

Orbits are fetched on a schedule and kept on disk. A user request never
triggers a download unless the cache is missing or older than ``max_age``.
CelesTrak asks clients not to re-download the same data more often than
every two hours, so that is the minimum refresh interval.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import requests

try:  # Use the OS certificate store (works behind TLS-inspecting proxies).
    import truststore

    truststore.inject_into_ssl()
except ImportError:  # pragma: no cover
    pass
from sgp4 import omm
from sgp4.api import Satrec, SatrecArray

CELESTRAK_GP_URL = "https://celestrak.org/NORAD/elements/gp.php"
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent.parent / "data" / "cache"
MIN_REFRESH_SECONDS = 2 * 3600
USER_AGENT = "satfov/0.1 (satellite field-of-view counter)"


@dataclass
class Catalog:
    """A set of satellites ready for batched SGP4 propagation."""

    names: list[str]
    norad_ids: np.ndarray        # int, shape (n,)
    epochs: np.ndarray           # datetime64[ms] UTC, shape (n,)
    satrecs: list[Satrec]
    downloaded_at: datetime | None = None

    def __len__(self) -> int:
        return len(self.satrecs)

    @property
    def array(self) -> SatrecArray:
        return SatrecArray(self.satrecs)

    def subset(self, index) -> "Catalog":
        index = np.asarray(index)
        if index.dtype == bool:
            index = np.flatnonzero(index)
        return Catalog(
            names=[self.names[i] for i in index],
            norad_ids=self.norad_ids[index],
            epochs=self.epochs[index],
            satrecs=[self.satrecs[i] for i in index],
            downloaded_at=self.downloaded_at,
        )


def fetch_group(
    group: str = "active",
    cache_dir: Path = DEFAULT_CACHE_DIR,
    max_age_seconds: float = 6 * 3600,
    force: bool = False,
) -> Path:
    """Return the path to a cached OMM JSON file, downloading if stale.

    ``max_age_seconds`` is clamped to at least two hours to respect
    CelesTrak's usage policy.
    """
    cache_dir = Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / f"{group}.json"
    max_age = max(max_age_seconds, MIN_REFRESH_SECONDS)

    if path.exists() and not force:
        age = time.time() - path.stat().st_mtime
        if age < max_age:
            return path
    elif path.exists() and force:
        age = time.time() - path.stat().st_mtime
        if age < MIN_REFRESH_SECONDS:
            # Never hammer CelesTrak, even when forced.
            return path

    response = requests.get(
        CELESTRAK_GP_URL,
        params={"GROUP": group, "FORMAT": "json"},
        headers={"User-Agent": USER_AGENT},
        timeout=60,
    )
    response.raise_for_status()
    records = response.json()
    if not isinstance(records, list) or not records:
        raise RuntimeError(f"CelesTrak returned no records for group {group!r}")

    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(records))
    tmp.replace(path)
    return path


def load_omm_json(path: Path) -> Catalog:
    """Load an OMM JSON file (a list of records) into a Catalog."""
    path = Path(path)
    records = json.loads(path.read_text())
    return catalog_from_records(
        records,
        downloaded_at=datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc),
    )


def catalog_from_records(records: list[dict], downloaded_at=None) -> Catalog:
    names, ids, epochs, satrecs = [], [], [], []
    for rec in records:
        # sgp4.omm expects string values, as found in CSV/XML.
        fields = {k: str(v) for k, v in rec.items() if v is not None}
        sat = Satrec()
        try:
            omm.initialize(sat, fields)
        except (KeyError, ValueError):
            continue
        names.append(rec.get("OBJECT_NAME", str(rec.get("NORAD_CAT_ID"))))
        ids.append(int(rec["NORAD_CAT_ID"]))
        epochs.append(np.datetime64(rec["EPOCH"].rstrip("Z"), "ms"))
        satrecs.append(sat)
    return Catalog(
        names=names,
        norad_ids=np.array(ids, dtype=np.int64),
        epochs=np.array(epochs, dtype="datetime64[ms]"),
        satrecs=satrecs,
        downloaded_at=downloaded_at,
    )


def load_group(group: str = "active", **kwargs) -> Catalog:
    """Fetch (if needed) and load a CelesTrak group."""
    return load_omm_json(fetch_group(group, **kwargs))
