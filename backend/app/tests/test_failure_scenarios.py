from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.connection import Base, get_db
from app.main import app
from app.simulation.failure_scenarios import FailureScenarioError, run_failure_scenario
from app.simulation.structural import generate_calculix_inp, solve_3d_space_frame_arms


def _full_cfg() -> dict:
    return {
        "name": "FailureTestConfig",
        "general_params": {
            "drone_name": "Quad-F",
            "drone_type": "Quadcopter",
            "number_of_motors": 4,
            "total_mass_kg": 2.2,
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
                "max_thrust_n": 18.0,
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
            "capacity_mah": 5200.0,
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


def test_3d_space_frame_and_calculix_deck():
    cfg = _full_cfg()
    arms = solve_3d_space_frame_arms(
        arm_length_m=0.25,
        num_arms=4,
        youngs_modulus_pa=70e9,
        moment_of_inertia_m4=3e-9,
        c_m=0.01,
        per_arm_tip_loads_n=[25.0, 20.0, 20.0, 20.0],
        distributed_load_n_per_m=-1.0,
    )
    assert len(arms) == 4
    assert arms[0]["label"] == "Front-left arm"
    assert arms[0]["max_stress_mpa"] > arms[1]["max_stress_mpa"]

    inp = generate_calculix_inp(cfg)
    assert "*ELEMENT, TYPE=B31" in inp
    assert "*ELASTIC" in inp


def test_all_five_failure_scenarios_compute_frames():
    cfg = _full_cfg()
    for code in ["FAILURE_A", "FAILURE_B", "FAILURE_C", "FAILURE_D", "FAILURE_E"]:
        res = run_failure_scenario(cfg, code)
        assert res["scenario_code"] == code
        assert len(res["frames"]) > 20
        assert res["duration_s"] > 0

    with pytest.raises(FailureScenarioError):
        run_failure_scenario(cfg, "FAILURE_UNKNOWN")


def test_failure_simulation_and_calculix_api(tmp_path: Path):
    db_file = tmp_path / "test_fail.db"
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
                json={"name": "FailSim-UAV", "drone_type": "Quadcopter"},
            ).json()["id"]
            client.post(f"/api/projects/{pid}/configurations", json=_full_cfg())

            res_a = client.post(
                f"/api/projects/{pid}/failures/simulate",
                json={"scenario_code": "FAILURE_A"},
            )
            assert res_a.status_code == 200
            assert res_a.json()["failure_occurred"] is True
            assert res_a.json()["fracture_time_s"] is not None

            res_b = client.post(
                f"/api/projects/{pid}/failures/simulate",
                json={"scenario_code": "FAILURE_B", "failed_motor_index": 0},
            )
            assert res_b.status_code == 200
            assert len(res_b.json()["frames"]) == 101

            inp_res = client.get(f"/api/projects/{pid}/structural/calculix-inp")
            assert inp_res.status_code == 200
            assert "*HEADING" in inp_res.text
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()
