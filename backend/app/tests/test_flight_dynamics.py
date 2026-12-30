from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.connection import Base, get_db
from app.main import app
from app.simulation.flight_dynamics import run_flight_stability_analysis, simulate_6dof_flight
from app.simulation.wind import run_wind_analysis


def _capable_quad_config() -> dict:
    return {
        "general_params": {
            "drone_name": "AeroQuad-X4",
            "drone_type": "Quadcopter",
            "number_of_motors": 4,
            "total_mass_kg": 2.2,
            "arm_length_m": 0.25,
            "overall_dimensions_m": [0.55, 0.55, 0.18],
            "max_operating_altitude_m": 200.0,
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
                "label": f"M{i + 1}",
                "max_thrust_n": 18.0,
                "max_rpm": 12000,
                "max_current_a": 24.0,
                "max_voltage_v": 25.2,
                "power_rating_w": 500.0,
                "max_torque_nm": 0.4,
            }
            for i in range(4)
        ],
        "propeller_params": {
            "diameter_m": 0.254,
            "pitch_m": 0.1143,
            "number_of_blades": 2,
            "propeller_mass_kg": 0.015,
            "rotation_directions": ["CW", "CCW", "CW", "CCW"],
        },
        "battery_params": {
            "chemistry": "LiPo",
            "cell_count": 4,
            "nominal_voltage_v": 14.8,
            "max_voltage_v": 16.8,
            "min_operating_voltage_v": 13.2,
            "capacity_mah": 6500.0,
            "max_continuous_discharge_c": 30.0,
            "internal_resistance_ohm": 0.015,
        },
        "flight_params": {
            "max_desired_velocity_m_s": 15.0,
            "max_desired_altitude_m": 120.0,
            "max_operating_payload_kg": 0.8,
            "target_flight_duration_min": 12.0,
            "wind_operating_limit_m_s": 8.0,
        },
    }


def test_6dof_flight_stability_takeoff_hover_and_landing():
    cfg = _capable_quad_config()
    res = run_flight_stability_analysis(cfg)
    assert res.status == "PASS"
    assert res.numerical_results["max_altitude_reached_m"] >= 1.8
    assert res.numerical_results["final_altitude_m"] < 0.35
    assert len(res.timeseries_data["time_s"]) == 201


def test_motor_failure_injection_causes_roll_instability():
    cfg = _capable_quad_config()
    sim = simulate_6dof_flight(cfg, motor_failure_index=0, motor_failure_time_s=4.0, duration_s=8.0)
    # After motor 0 fails at t=4s, roll or pitch angle should deviate significantly
    max_tilt = max(max(abs(v) for v in sim["roll_deg"]), max(abs(v) for v in sim["pitch_deg"]))
    assert max_tilt > 15.0
    assert sim["motor_thrusts_n"][0][-1] == 0.0


def test_wind_resistance_pass_vs_extreme_wind_fail():
    cfg = _capable_quad_config()
    ok = run_wind_analysis(cfg, wind_override_m_s=7.0)
    assert ok.status in ("PASS", "WARNING")
    assert len(ok.timeseries_data["sweep_wind_speed_m_s"]) == 11

    extreme = run_wind_analysis(cfg, wind_override_m_s=35.0)
    assert extreme.status == "FAIL"


def test_end_to_end_automated_test_suite_api(tmp_path: Path):
    db_file = tmp_path / "test_suite.db"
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
            proj = client.post(
                "/api/projects",
                json={"name": "AutoLab-UAV", "drone_type": "Quadcopter"},
            ).json()
            pid = proj["id"]

            # Running without configuration must fail with 400
            no_cfg = client.post(f"/api/projects/{pid}/tests/run", json={})
            assert no_cfg.status_code == 400

            # Save complete configuration
            cfg_payload = {"name": "Flight Ready Config", **_capable_quad_config()}
            cfg_res = client.post(f"/api/projects/{pid}/configurations", json=cfg_payload)
            assert cfg_res.status_code == 201
            assert cfg_res.json()["is_validated"] is True

            # Execute all 6 tests
            run_res = client.post(f"/api/projects/{pid}/tests/run", json={})
            assert run_res.status_code == 201
            run_data = run_res.json()
            assert run_data["total_tests"] == 6
            assert len(run_data["test_results"]) == 6
            assert run_data["execution_time_ms"] > 0

            # Verify dashboard reflects real simulation count
            dash = client.get("/api/dashboard").json()
            assert dash["total_simulations"] == 1
            assert dash["passed_tests"] + dash["failed_tests"] + dash["warning_count"] == 6
            assert len(dash["recent_simulations"]) == 1
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()
