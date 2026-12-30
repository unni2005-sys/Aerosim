from io import BytesIO
from pathlib import Path
import pytest
import trimesh
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database.connection import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_models.db"
    models_dir = tmp_path / "models"
    monkeypatch.setattr(settings, "models_dir", models_dir)

    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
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


def _create_project(client: TestClient, name: str = "Test-UAV") -> str:
    res = client.post("/api/projects", json={"name": name, "drone_type": "Quadcopter"})
    assert res.status_code == 201
    return res.json()["id"]


def _make_sample_stl_bytes() -> bytes:
    box = trimesh.creation.box(extents=[0.4, 0.4, 0.08])
    return box.export(file_type="stl")


def _make_sample_quadcopter_glb_bytes() -> bytes:
    scene = trimesh.Scene()
    frame = trimesh.creation.box(extents=[0.18, 0.04, 0.18])
    arm_fl = trimesh.creation.box(extents=[0.22, 0.02, 0.02])
    arm_fl.apply_translation([-0.14, 0.0, 0.14])
    motor_fl = trimesh.creation.cylinder(radius=0.02, height=0.03)
    motor_fl.apply_translation([-0.22, 0.02, 0.22])
    battery = trimesh.creation.box(extents=[0.10, 0.035, 0.05])
    battery.apply_translation([0.0, 0.035, 0.0])

    scene.add_geometry(frame, node_name="central_frame", geom_name="central_frame")
    scene.add_geometry(arm_fl, node_name="front_left_arm", geom_name="front_left_arm")
    scene.add_geometry(motor_fl, node_name="motor_1", geom_name="motor_1")
    scene.add_geometry(battery, node_name="lipo_battery", geom_name="lipo_battery")
    return scene.export(file_type="glb")


def test_single_mesh_stl_upload_does_not_fabricate_components(client: TestClient):
    project_id = _create_project(client, "SingleMesh-STL")
    stl_bytes = _make_sample_stl_bytes()

    upload_res = client.post(
        f"/api/projects/{project_id}/model",
        files={"file": ("frame_only.stl", BytesIO(stl_bytes), "model/stl")},
    )
    assert upload_res.status_code == 201
    body = upload_res.json()
    assert body["file_format"] == "stl"
    assert body["mesh_count"] == 1
    assert body["vertex_count"] > 0
    assert body["face_count"] > 0
    assert body["is_watertight"] is True
    assert body["estimated_volume_m3"] == pytest.approx(0.4 * 0.4 * 0.08, rel=1e-4)
    assert len(body["components"]) == 1
    assert body["components"][0]["semantic_label"] == "Unassigned"
    assert body["components"][0]["assignment_source"] == "manual"
    assert "single-mesh" in body["geometry_note"].lower()

    # Download raw file
    dl = client.get(body["file_url"])
    assert dl.status_code == 200
    assert len(dl.content) == len(stl_bytes)


def test_multi_mesh_glb_upload_labeling_scale_and_thumbnail(client: TestClient):
    project_id = _create_project(client, "Quad-GLB")
    glb_bytes = _make_sample_quadcopter_glb_bytes()

    res = client.post(
        f"/api/projects/{project_id}/model",
        files={"file": ("quad_assembly.glb", BytesIO(glb_bytes), "model/gltf-binary")},
    )
    assert res.status_code == 201
    model = res.json()
    assert model["mesh_count"] == 4
    labels_by_name = {c["mesh_name"]: c["semantic_label"] for c in model["components"]}
    assert labels_by_name["central_frame"] == "Frame"
    assert labels_by_name["front_left_arm"] == "Front-left arm"
    assert labels_by_name["motor_1"] == "Motor"
    assert labels_by_name["lipo_battery"] == "Battery"

    # Manual component reassignment
    target_comp = model["components"][0]
    patch_comp = client.patch(
        f"/api/projects/{project_id}/model/components",
        json={
            "assignments": [
                {"component_id": target_comp["id"], "semantic_label": "Payload"}
            ]
        },
    )
    assert patch_comp.status_code == 200
    updated_comp = next(c for c in patch_comp.json()["components"] if c["id"] == target_comp["id"])
    assert updated_comp["semantic_label"] == "Payload"
    assert updated_comp["assignment_source"] == "manual"

    # Update scale factor
    scale_res = client.patch(
        f"/api/projects/{project_id}/model/scale",
        json={"scale_factor": 0.001},
    )
    assert scale_res.status_code == 200
    assert scale_res.json()["scale_factor"] == pytest.approx(0.001)

    # Save and fetch thumbnail
    tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    thumb_res = client.post(
        f"/api/projects/{project_id}/model/thumbnail",
        json={"data_url": tiny_png},
    )
    assert thumb_res.status_code == 200
    assert "/model/thumbnail" in thumb_res.json()["thumbnail_url"]
    assert client.get(f"/api/projects/{project_id}/model/thumbnail").status_code == 200

    # Delete model
    del_res = client.delete(f"/api/projects/{project_id}/model")
    assert del_res.status_code == 204
    assert client.get(f"/api/projects/{project_id}/model").status_code == 404


def test_reject_invalid_and_corrupt_models(client: TestClient):
    project_id = _create_project(client, "Invalid-Model")

    bad_ext = client.post(
        f"/api/projects/{project_id}/model",
        files={"file": ("notes.txt", BytesIO(b"not a mesh"), "text/plain")},
    )
    assert bad_ext.status_code == 400

    empty_file = client.post(
        f"/api/projects/{project_id}/model",
        files={"file": ("empty.stl", BytesIO(b""), "model/stl")},
    )
    assert empty_file.status_code == 400

    corrupt_glb = client.post(
        f"/api/projects/{project_id}/model",
        files={"file": ("corrupt.glb", BytesIO(b"corrupt binary garbage 12345"), "model/gltf-binary")},
    )
    assert corrupt_glb.status_code == 400
