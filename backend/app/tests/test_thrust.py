import pytest
from app.simulation.common import GRAVITY_M_S2
from app.simulation.thrust import run_thrust_analysis


def _base_config(mass_kg: float = 2.0, thrust_per_motor_n: float = 15.0, altitude_m: float = 0.0) -> dict:
    return {
        "general_params": {
            "total_mass_kg": mass_kg,
            "number_of_motors": 4,
            "max_operating_altitude_m": altitude_m,
        },
        "motor_params": [
            {
                "motor_index": i + 1,
                "max_thrust_n": thrust_per_motor_n,
                "max_current_a": 20.0,
                "max_voltage_v": 16.8,
                "power_rating_w": 350.0,
            }
            for i in range(4)
        ],
    }


def test_thrust_pass_known_values():
    # Weight = 2.0 * 9.80665 = 19.6133 N, Peak thrust = 60 N, TWR = 3.059
    # Continuous thrust (80%) = 48 N -> Continuous TWR = 2.447
    res = run_thrust_analysis(_base_config(mass_kg=2.0, thrust_per_motor_n=15.0))
    assert res.status == "PASS"
    assert res.numerical_results["drone_weight_n"] == pytest.approx(2.0 * GRAVITY_M_S2, rel=1e-4)
    assert res.numerical_results["peak_twr"] == pytest.approx(60.0 / (2.0 * GRAVITY_M_S2), rel=1e-3)
    assert res.numerical_results["continuous_twr"] == pytest.approx(48.0 / (2.0 * GRAVITY_M_S2), rel=1e-3)


def test_thrust_fail_when_underpowered():
    # 5 kg = 49.03 N weight, 4 * 10 N = 40 N total thrust -> cannot lift off
    res = run_thrust_analysis(_base_config(mass_kg=5.0, thrust_per_motor_n=10.0))
    assert res.status == "FAIL"
    assert res.severity == "CRITICAL"
    assert "cannot lift off" in (res.failure_explanation or "").lower()


def test_thrust_altitude_derating_reduces_twr():
    sl = run_thrust_analysis(_base_config(mass_kg=2.0, thrust_per_motor_n=12.0, altitude_m=0.0))
    high = run_thrust_analysis(_base_config(mass_kg=2.0, thrust_per_motor_n=12.0, altitude_m=4000.0))
    assert high.numerical_results["peak_twr"] < sl.numerical_results["peak_twr"]
