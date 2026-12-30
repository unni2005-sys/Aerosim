from app.simulation.payload import run_payload_analysis


def test_payload_pass_and_overload_fail():
    cfg = {
        "general_params": {"total_mass_kg": 2.4, "intended_payload_kg": 0.5, "number_of_motors": 4},
        "structural_params": {"safety_factor_requirement": 2.0},
        "motor_params": [{"motor_index": i + 1, "max_thrust_n": 18.0, "power_rating_w": 450.0} for i in range(4)],
        "battery_params": {"nominal_voltage_v": 14.8, "capacity_mah": 5200.0},
        "flight_params": {"max_operating_payload_kg": 0.8},
    }
    ok = run_payload_analysis(cfg)
    assert ok.status == "PASS"
    assert ok.numerical_results["estimated_battery_impact_pct"] > 0

    overload_cfg = {
        **cfg,
        "general_params": {"total_mass_kg": 3.2, "intended_payload_kg": 1.2, "number_of_motors": 4},
    }
    fail = run_payload_analysis(overload_cfg)
    assert fail.status == "FAIL"
