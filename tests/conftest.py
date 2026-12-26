from datetime import datetime, timezone
from pathlib import Path

import pytest

from satfov.catalog import load_omm_json

DATA = Path(__file__).parent / "data"


@pytest.fixture(scope="session")
def stations():
    return load_omm_json(DATA / "stations.json")


@pytest.fixture
def day_start():
    return datetime(2026, 12, 25, tzinfo=timezone.utc)
