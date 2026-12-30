from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database.connection import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_builtin.db"
    monkeypatch.setattr(settings, "models_dir", tmp_path / "models")

    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    test_engine.dispose()


def test_builtin_catalog_and_all_multirotors_simulate(client: TestClient):
    cat = client.get("/api/models/builtin").json()
    ids = {item["id"] for item in cat}
    assert {"tricopter", "quadcopter", "pentacopter", "hexacopter", "octocopter", "vtol"} <= ids

    for item in cat:
        proj = client.post(
            "/api/projects",
            json={"name": f"Auto-{item['id']}", "drone_type": item["drone_type"]},
        ).json()
        pid = proj["id"]

        res = client.post(
            f"/api/projects/{pid}/model/builtin/{item['id']}",
            params={"include_specs": True},
        )
        assert res.status_code == 201, res.text
        model = res.json()
        assert model["file_format"] == "glb"
        assert model["mesh_count"] >= item["motor_count"] * 2 + 2

        run = client.post(f"/api/projects/{pid}/tests/run", json={})
        assert run.status_code == 201, f"{item['id']} failed: {run.text}"
        run_data = run.json()
        assert run_data["total_tests"] == 6


def test_create_project_with_builtin_setup(client: TestClient):
    res = client.post(
        "/api/projects",
        json={
            "name": "Instant-Pentacopter",
            "drone_type": "Pentacopter",
            "include_builtin_setup": True,
        },
    )
    assert res.status_code == 201
    proj = res.json()
    assert proj["has_model"] is True
    assert proj["model_file_name"] == "builtin_pentacopter.glb"
    assert proj["parameters_validated"] is True
