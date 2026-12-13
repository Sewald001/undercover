import pytest
from fastapi.testclient import TestClient

from agent import main
from backend.db import seed
from backend.main import app


@pytest.fixture(autouse=True)
def database(tmp_path, monkeypatch):
    path = tmp_path / "undercover.db"
    monkeypatch.setenv("UNDERCOVER_DB", str(path))
    seed(path)
    monkeypatch.setattr(main, "backend", lambda: TestClient(app))
    return path


@pytest.fixture
def client():
    return TestClient(app)
