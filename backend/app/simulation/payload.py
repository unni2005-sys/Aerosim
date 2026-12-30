import numpy as np
from app.simulation.common import EngineeringTestOutput, GRAVITY_M_S2
from app.simulation.thrust import CONTINUOUS_THRUST_DERATE_FACTOR
from app.simulation.battery import USABLE_CAPACITY_FRACTION, DEFAULT_AVIONICS_POWER_W


def run_payload_analysis(config: dict) -> EngineeringTestOutput:
    """
    TEST 06: Payload Capacity Analysis.
    Evaluates mass budget with payload, hover thrust margin, structural load increase,
    and battery endurance impact across payload sweep.
    """
    general = config.get("general_params") or {}
    structural = config.get("structural_params") or {}
    motors = config.get("motor_params") or []
    battery = config.get("battery_params") or {}
    flight = config.get("flight_params") or {}

    total_mass_with_intended_kg = float(general["total_mass_kg"])
    intended_payload_kg = float(general["intended_payload_kg"])
    max_operating_payload_kg = float(flight["max_operating_payload_kg"])
    empty_airframe_mass_kg = max(0.05, total_mass_with_intended_kg - intended_payload_kg)

    num_motors = len(motors)
    total_peak_thrust_n = sum(float(m["max_thrust_n"]) for m in motors)
    total_continuous_thrust_n = total_peak_thrust_n * CONTINUOUS_THRUST_DERATE_FACTOR

    weight_empty_n = empty_airframe_mass_kg * GRAVITY_M_S2
    weight_intended_n = total_mass_with_intended_kg * GRAVITY_M_S2
    weight_max_payload_n = (empty_airframe_mass_kg + max_operating_payload_kg) * GRAVITY_M_S2

    twr_intended = total_peak_thrust_n / weight_intended_n
    continuous_twr_intended = total_continuous_thrust_n / weight_intended_n
    available_margin_n = total_continuous_thrust_n - weight_intended_n

    # Structural hover load increase due to payload
    structural_load_increase_pct = (
        ((weight_intended_n - weight_empty_n) / weight_empty_n) * 100.0
    )

    # Battery endurance impact (no payload vs intended payload)
    v_nom = float(battery.get("nominal_voltage_v") or 14.8)
    cap_ah = float(battery.get("capacity_mah") or 5000.0) / 1000.0
    usable_wh = cap_ah * v_nom * USABLE_CAPACITY_FRACTION

    def _hover_power_for_weight(w_n: float) -> float:
        per_m = w_n / num_motors
        p_m = sum(
            float(m["power_rating_w"]) * (min(per_m / float(m["max_thrust_n"]), 1.5) ** 1.5)
            for m in motors
        )
        return p_m + DEFAULT_AVIONICS_POWER_W

    p_no_payload = _hover_power_for_weight(weight_empty_n)
    p_with_payload = _hover_power_for_weight(weight_intended_n)
    endurance_no_payload_min = (usable_wh / p_no_payload) * 60.0
    endurance_with_payload_min = (usable_wh / p_with_payload) * 60.0
    endurance_reduction_pct = (
        ((endurance_no_payload_min - endurance_with_payload_min) / endurance_no_payload_min) * 100.0
    )

    # Payload sweep from 0 to max(max_operating_payload * 1.4, intended_payload * 1.4, 0.5)
    sweep_max_kg = max(max_operating_payload_kg * 1.4, intended_payload_kg * 1.4, 0.5)
    payload_grid = np.linspace(0.0, sweep_max_kg, 21)
    thrust_margin_series = [
        round(float(total_continuous_thrust_n - (empty_airframe_mass_kg + p) * GRAVITY_M_S2), 3)
        for p in payload_grid
    ]
    twr_series = [
        round(float(total_peak_thrust_n / ((empty_airframe_mass_kg + p) * GRAVITY_M_S2)), 3)
        for p in payload_grid
    ]

    # Estimate max payload keeping continuous TWR >= 1.25
    max_safe_total_mass_kg = total_continuous_thrust_n / (1.25 * GRAVITY_M_S2)
    max_feasible_payload_kg = max(0.0, max_safe_total_mass_kg - empty_airframe_mass_kg)

    sf_req = float(structural.get("safety_factor_requirement") or 1.5)

    status = "PASS"
    severity = "NONE"
    reasons: list[str] = []
    recommendations: list[dict] = []

    if intended_payload_kg > max_operating_payload_kg:
        status = "FAIL"
        severity = "HIGH"
        reasons.append(
            f"Intended payload ({intended_payload_kg:.2f} kg) exceeds configured operating payload limit ({max_operating_payload_kg:.2f} kg)."
        )
    elif continuous_twr_intended < 1.25:
        status = "FAIL"
        severity = "CRITICAL"
        reasons.append(
            f"With {intended_payload_kg:.2f} kg payload, continuous TWR drops to {continuous_twr_intended:.2f} (< 1.25 minimum)."
        )
    elif total_continuous_thrust_n / weight_max_payload_n < 1.25:
        status = "WARNING"
        severity = "MEDIUM"
        reasons.append(
            f"Intended payload is feasible, but max rated payload ({max_operating_payload_kg:.2f} kg) exceeds 1.25× continuous TWR limit (max feasible ≈ {max_feasible_payload_kg:.2f} kg)."
        )
    elif continuous_twr_intended < 1.60:
        status = "WARNING"
        severity = "LOW"
        reasons.append(
            f"Payload leaves reduced continuous thrust margin (TWR={continuous_twr_intended:.2f})."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "Payload reduces propulsion or structural safety margin",
                "affected_component": "Payload / Propulsion",
                "suggested_modification": f"Limit payload to ≤ {max_feasible_payload_kg:.2f} kg or upgrade propulsion thrust.",
                "expected_effect": "Restores continuous TWR ≥ 1.60 and reduces hover power draw.",
            }
        )

    return EngineeringTestOutput(
        test_code="TEST_06",
        test_name="Payload Capacity",
        objective="Evaluate whether the airframe and propulsion system can safely lift and sustain the specified payload.",
        engineering_model="Static Mass-Budget, Continuous Thrust Margin & Hover Power Scaling Model",
        status=status,
        severity=severity,
        numerical_results={
            "empty_airframe_mass_kg": round(empty_airframe_mass_kg, 3),
            "intended_payload_kg": round(intended_payload_kg, 3),
            "total_mass_with_payload_kg": round(total_mass_with_intended_kg, 3),
            "required_hover_thrust_n": round(weight_intended_n, 3),
            "available_continuous_margin_n": round(available_margin_n, 3),
            "peak_twr_with_payload": round(twr_intended, 3),
            "continuous_twr_with_payload": round(continuous_twr_intended, 3),
            "max_feasible_payload_kg": round(max_feasible_payload_kg, 3),
            "structural_hover_load_increase_pct": round(structural_load_increase_pct, 2),
            "endurance_without_payload_min": round(endurance_no_payload_min, 2),
            "endurance_with_payload_min": round(endurance_with_payload_min, 2),
            "estimated_battery_impact_pct": round(endurance_reduction_pct, 2),
        },
        acceptance_criteria={
            "max_operating_payload_kg": max_operating_payload_kg,
            "min_continuous_twr": 1.25,
            "recommended_continuous_twr": 1.60,
            "structural_safety_factor_req": sf_req,
        },
        assumptions=[
            "Empty airframe mass is computed as total configured takeoff mass minus intended payload mass.",
            "Assumes payload is mounted near center of gravity; off-center payload requires CG offset trim.",
        ],
        failure_explanation=" ".join(reasons) if reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "payload_kg": [round(float(p), 3) for p in payload_grid],
            "continuous_thrust_margin_n": thrust_margin_series,
            "peak_twr": twr_series,
        },
    )
