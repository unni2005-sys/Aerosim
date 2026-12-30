from app.simulation.battery import run_battery_analysis


def _battery_config(capacity_mah: float = 5200.0, c_rate: float = 30.0, target_min: float = 12.0, r_int: float | None = 0.015) -> dict:
    return {
        "general_params": {"total_mass_kg": 1.8, "number_of_motors": 4},
        "motor_params": [
            {
                "motor_index": i + 1,
                "max_thrust_n": 15.0,
                "max_current_a": 22.0,
                "max_voltage_v": 16.8,
                "power_rating_w": 320.0,
            }
            for i in range(4)
        ],
        "battery_params": {
            "chemistry": "LiPo",
            "cell_count": 4,
            "nominal_voltage_v": 14.8,
            "max_voltage_v": 16.8,
            "min_operating_voltage_v": 13.2,
            "capacity_mah": capacity_mah,
            "max_continuous_discharge_c": c_rate,
            "internal_resistance_ohm": r_int,
        },
        "flight_params": {"target_flight_duration_min": target_min},
    }


def test_battery_pass_with_reserve():
    res = run_battery_analysis(_battery_config(capacity_mah=6000.0, target_min=10.0))
    assert res.status == "PASS"
    assert res.numerical_results["is_theoretical_estimate"] is True
    assert res.numerical_results["theoretical_endurance_min"] >= 11.5
    assert len(res.timeseries_data["voltage_v"]) > 10


def test_battery_fail_when_target_exceeds_endurance():
    res = run_battery_analysis(_battery_config(capacity_mah=2200.0, target_min=35.0))
    assert res.status == "FAIL"
    assert res.numerical_results["endurance_margin_min"] < 0


def test_battery_fail_on_excessive_c_rate():
    # 1000 mAh * 5C = 5 A max continuous, far below hover draw
    res = run_battery_analysis(_battery_config(capacity_mah=1000.0, c_rate=5.0, target_min=5.0))
    assert res.status == "FAIL"
    assert res.severity == "CRITICAL"
