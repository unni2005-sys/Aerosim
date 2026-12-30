from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.connection import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_aerosim.db"
    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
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


def test_empty_dashboard_has_no_fabricated_data(client: TestClient):
    res = client.get("/api/dashboard")
    assert res.status_code == 200
    data = res.json()
    assert data["total_projects"] == 0
    assert data["total_simulations"] == 0
    assert data["passed_tests"] == 0
    assert data["failed_tests"] == 0
    assert data["warning_count"] == 0
    assert data["recent_projects"] == []
    assert data["recent_simulations"] == []


def test_project_crud_duplicate_and_delete(client: TestClient):
    # Create
    create_res = client.post(
        "/api/projects",
        json={
            "name": "X4-Survey-Alpha",
            "drone_type": "Quadcopter",
            "description": "Carbon quadcopter mapping platform",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == "X4-Survey-Alpha"
    assert created["status"] == "NOT_RUN"
    assert created["has_model"] is False
    assert created["simulation_count"] == 0
    project_id = created["id"]

    # Read & search
    list_res = client.get("/api/projects", params={"search": "Survey"})
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Update
    patch_res = client.patch(
        f"/api/projects/{project_id}",
        json={"name": "X4-Survey-Beta", "drone_type": "Hexacopter"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "X4-Survey-Beta"
    assert patch_res.json()["drone_type"] == "Hexacopter"

    # Duplicate
    dup_res = client.post(f"/api/projects/{project_id}/duplicate")
    assert dup_res.status_code == 201
    dup = dup_res.json()
    assert dup["id"] != project_id
    assert dup["name"] == "X4-Survey-Beta (Copy)"
    assert dup["status"] == "NOT_RUN"

    # Dashboard reflects 2 projects, 0 simulations
    dash_res = client.get("/api/dashboard")
    assert dash_res.status_code == 200
    assert dash_res.json()["total_projects"] == 2
    assert dash_res.json()["total_simulations"] == 0

    # Delete both
    assert client.delete(f"/api/projects/{project_id}").status_code == 204
    assert client.delete(f"/api/projects/{dup['id']}").status_code == 204
    assert client.get(f"/api/projects/{project_id}").status_code == 404


def test_reject_invalid_project_name(client: TestClient):
    res = client.post("/api/projects", json={"name": "   ", "drone_type": "Quadcopter"})
    assert res.status_code == 422


def test_system_health_and_status(client: TestClient):
    health = client.get("/api/system/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    status_res = client.get("/api/system/status")
    assert status_res.status_code == 200
    body = status_res.json()
    assert body["database_engine"] == "SQLite"
    assert "do not certify" in body["disclaimer"].lower()
