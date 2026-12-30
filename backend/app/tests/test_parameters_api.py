from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.connection import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_params.db"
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


def _create_project(client: TestClient) -> str:
    res = client.post("/api/projects", json={"name": "Param-Test-UAV", "drone_type": "Quadcopter"})
    assert res.status_code == 201
    return res.json()["id"]


def _full_valid_payload(name: str = "Baseline Configuration") -> dict:
    motors = [
        {
            "motor_index": i + 1,
            "label": f"M{i + 1}",
            "model_name": "T-Motor MN3508 KV700",
            "max_thrust_n": 18.5,
            "max_rpm": 12000,
            "max_current_a": 24.0,
            "max_voltage_v": 25.2,
            "power_rating_w": 550.0,
            "max_torque_nm": 0.45,
            "kv_rating": 700.0,
        }
        for i in range(4)
    ]
    return {
        "name": name,
        "unit_system": "SI",
        "general_params": {
            "drone_name": "AeroQuad-X4",
            "drone_type": "Quadcopter",
            "number_of_motors": 4,
            "total_mass_kg": 2.4,
            "arm_length_m": 0.25,
            "frame_width_m": 0.45,
            "frame_length_m": 0.45,
            "frame_height_m": 0.16,
            "overall_dimensions_m": [0.55, 0.55, 0.18],
            "center_of_gravity_m": [0.0, 0.0, 0.02],
            "max_operating_altitude_m": 500.0,
            "intended_payload_kg": 0.5,
        },
        "structural_params": {
            "frame_material": "Carbon Fibre Composite (CFRP Quasi-Isotropic)",
            "is_anisotropic": True,
            "material_assumption_note": "Simplified quasi-isotropic equivalent properties.",
            "density_kg_m3": 1550.0,
            "youngs_modulus_pa": 70.0e9,
            "poissons_ratio": 0.30,
            "yield_strength_pa": 500.0e6,
            "ultimate_tensile_strength_pa": 600.0e6,
            "allowable_deformation_m": 0.005,
            "safety_factor_requirement": 2.0,
            "arm_cross_section_type": "hollow_tube",
            "arm_outer_diameter_m": 0.020,
            "arm_wall_thickness_m": 0.002,
        },
        "motor_params": motors,
        "propeller_params": {
            "diameter_m": 0.254,
            "pitch_m": 0.1143,
            "number_of_blades": 2,
            "propeller_mass_kg": 0.015,
            "rotation_directions": ["CW", "CCW", "CW", "CCW"],
            "thrust_coefficient": 0.11,
            "power_coefficient": 0.045,
        },
        "battery_params": {
            "chemistry": "LiPo",
            "cell_count": 4,
            "nominal_voltage_v": 14.8,
            "max_voltage_v": 16.8,
            "min_operating_voltage_v": 13.2,
            "capacity_mah": 5200.0,
            "max_continuous_discharge_c": 30.0,
            "internal_resistance_ohm": 0.018,
        },
        "flight_params": {
            "max_desired_velocity_m_s": 16.0,
            "max_desired_altitude_m": 120.0,
            "max_operating_payload_kg": 0.8,
            "target_flight_duration_min": 20.0,
            "wind_operating_limit_m_s": 10.0,
        },
    }


def test_material_presets_include_anisotropic_warning(client: TestClient):
    res = client.get("/api/parameters/materials")
    assert res.status_code == 200
    presets = res.json()
    names = [p["name"] for p in presets]
    assert any("Aluminium" in n for n in names)
    carbon = next(p for p in presets if "Carbon" in p["name"])
    assert carbon["is_anisotropic"] is True
    assert "anisotropic" in carbon["assumption_note"].lower()


def test_incomplete_configuration_is_not_validated_and_reports_missing(client: TestClient):
    pid = _create_project(client)
    res = client.post(
        f"/api/projects/{pid}/configurations",
        json={"name": "Draft Config", "general_params": {"number_of_motors": 4}},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["is_validated"] is False
    report = body["validation_report"]
    assert report["is_valid"] is False
    assert all(not t["ready"] for t in report["test_readiness"])
    t2 = next(t for t in report["test_readiness"] if t["test_code"] == "TEST_02")
    assert any("Total mass" in f for f in t2["missing_fields"])


def test_reject_physically_impossible_values(client: TestClient):
    pid = _create_project(client)
    # Pydantic rejects Poisson's ratio >= 0.5 and negative mass
    bad_schema = client.post(
        f"/api/projects/{pid}/configurations",
        json={
            "name": "Bad Schema",
            "general_params": {"total_mass_kg": -2.0},
            "structural_params": {"poissons_ratio": 0.55},
        },
    )
    assert bad_schema.status_code == 422

    # Engineering consistency errors (yield > UTS, min_voltage >= nominal, motor count mismatch)
    payload = _full_valid_payload("Inconsistent")
    payload["structural_params"]["yield_strength_pa"] = 700.0e6
    payload["battery_params"]["min_operating_voltage_v"] = 15.5
    payload["motor_params"] = payload["motor_params"][:2]
    res = client.post(f"/api/projects/{pid}/configurations", json=payload)
    assert res.status_code == 201
    body = res.json()
    assert body["is_validated"] is False
    errs = body["validation_report"]["errors"]
    assert len(errs) >= 3


def test_valid_configuration_multi_variant_and_activation(client: TestClient):
    pid = _create_project(client)
    res1 = client.post(
        f"/api/projects/{pid}/configurations",
        json=_full_valid_payload("Baseline Config"),
    )
    assert res1.status_code == 201
    c1 = res1.json()
    assert c1["is_validated"] is True
    assert all(t["ready"] for t in c1["validation_report"]["test_readiness"])
    assert any("anisotropic" in w.lower() for w in c1["validation_report"]["warnings"])

    # Create second configuration variant
    v2 = _full_valid_payload("Heavy-Lift Variant")
    v2["general_params"]["total_mass_kg"] = 3.1
    res2 = client.post(f"/api/projects/{pid}/configurations", json=v2)
    assert res2.status_code == 201
    c2 = res2.json()
    assert c2["is_active"] is True

    # Reactivate first config
    act = client.post(f"/api/projects/{pid}/configurations/{c1['id']}/activate")
    assert act.status_code == 200
    assert act.json()["is_active"] is True

    # Delete second config
    assert client.delete(f"/api/projects/{pid}/configurations/{c2['id']}").status_code == 204
    listed = client.get(f"/api/projects/{pid}/configurations").json()
    assert len(listed) == 1
