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


def _cfg(name: str, mass_kg: float, thrust_n: float, cap_mah: float) -> dict:
    return {
        "name": name,
        "general_params": {
            "drone_name": "ReportQuad",
            "drone_type": "Quadcopter",
            "number_of_motors": 4,
            "total_mass_kg": mass_kg,
            "arm_length_m": 0.25,
            "overall_dimensions_m": [0.55, 0.55, 0.18],
            "max_operating_altitude_m": 100.0,
            "intended_payload_kg": 0.4,
        },
        "structural_params": {
            "frame_material": "Carbon Fibre Composite",
            "is_anisotropic": True,
            "density_kg_m3": 1550.0,
            "youngs_modulus_pa": 70e9,
            "poissons_ratio": 0.30,
            "yield_strength_pa": 500e6,
            "ultimate_tensile_strength_pa": 600e6,
            "allowable_deformation_m": 0.005,
            "safety_factor_requirement": 2.0,
            "arm_cross_section_type": "hollow_tube",
            "arm_outer_diameter_m": 0.020,
            "arm_wall_thickness_m": 0.002,
        },
        "motor_params": [
            {
                "motor_index": i + 1,
                "label": f"M{i+1}",
                "max_thrust_n": thrust_n,
                "max_rpm": 12000,
                "max_current_a": 24.0,
                "max_voltage_v": 25.2,
                "power_rating_w": 500.0,
                "max_torque_nm": 0.4,
            }
            for i in range(4)
        ],
        "propeller_params": {"diameter_m": 0.254, "pitch_m": 0.1143, "number_of_blades": 2},
        "battery_params": {
            "chemistry": "LiPo",
            "cell_count": 4,
            "nominal_voltage_v": 14.8,
            "max_voltage_v": 16.8,
            "min_operating_voltage_v": 13.2,
            "capacity_mah": cap_mah,
            "max_continuous_discharge_c": 30.0,
            "internal_resistance_ohm": 0.015,
        },
        "flight_params": {
            "max_desired_velocity_m_s": 15.0,
            "max_desired_altitude_m": 120.0,
            "max_operating_payload_kg": 0.8,
            "target_flight_duration_min": 18.0,
            "wind_operating_limit_m_s": 8.0,
        },
    }


def test_recommendations_comparison_and_pdf_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_reports.db"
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
    try:
        with TestClient(app) as client:
            pid = client.post(
                "/api/projects",
                json={"name": "Report-UAV", "drone_type": "Quadcopter"},
            ).json()["id"]

            # Upload 3D model + screenshot
            stl_bytes = trimesh.creation.box(extents=[0.4, 0.4, 0.08]).export(file_type="stl")
            client.post(
                f"/api/projects/{pid}/model",
                files={"file": ("frame.stl", BytesIO(stl_bytes), "model/stl")},
            )
            tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
            client.post(
                f"/api/projects/{pid}/failures/screenshot",
                json={"scenario_code": "FAILURE_A", "data_url": tiny_png},
            )

            # Create underpowered baseline & upgraded variant
            client.post(
                f"/api/projects/{pid}/configurations",
                json=_cfg("Baseline Heavy", mass_kg=3.6, thrust_n=11.0, cap_mah=3000.0),
            )
            run1 = client.post(f"/api/projects/{pid}/tests/run", json={}).json()
            assert run1["failed_tests"] >= 1

            client.post(
                f"/api/projects/{pid}/configurations",
                json=_cfg("Upgraded Propulsion", mass_kg=2.2, thrust_n=20.0, cap_mah=7000.0),
            )

            # Check deterministic recommendations for failed run1
            recs_res = client.get(
                f"/api/projects/{pid}/recommendations", params={"run_id": run1["id"]}
            )
            assert recs_res.status_code == 200
            recs = recs_res.json()["recommendations"]
            assert len(recs) >= 1
            assert any("thrust" in r["identified_problem"].lower() for r in recs)

            # Check multi-configuration comparison with deltas
            cmp_res = client.get(f"/api/projects/{pid}/configurations/compare")
            assert cmp_res.status_code == 200
            cfgs = cmp_res.json()["configurations"]
            assert len(cfgs) == 2
            assert cfgs[1]["deltas_vs_baseline"]["total_weight_kg"] == pytest.approx(-1.4, rel=1e-3)
            assert cfgs[1]["deltas_vs_baseline"]["max_thrust_n"] > 0

            # Export PDF engineering report
            pdf_res = client.get(
                f"/api/projects/{pid}/reports/pdf", params={"run_id": run1["id"]}
            )
            assert pdf_res.status_code == 200
            assert pdf_res.headers["content-type"] == "application/pdf"
            assert pdf_res.content[:5] == b"%PDF-"
            assert len(pdf_res.content) > 5000
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()
