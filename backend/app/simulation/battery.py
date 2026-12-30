import numpy as np
from app.simulation.common import EngineeringTestOutput, GRAVITY_M_S2

USABLE_CAPACITY_FRACTION = 0.80  # 20% safety reserve for landing & cell longevity
DEFAULT_AVIONICS_POWER_W = 15.0  # Flight controller, telemetry, receiver baseline


def run_battery_analysis(config: dict) -> EngineeringTestOutput:
    """
    TEST 03: Battery Endurance & Voltage Sag Analysis.
    Estimates theoretical hover endurance using actuator-disk power scaling,
    battery C-rate limits, ohmic internal resistance sag, and 20% safety reserve.
    """
    general = config.get("general_params") or {}
    motors = config.get("motor_params") or []
    battery = config.get("battery_params") or {}
    flight = config.get("flight_params") or {}

    total_mass_kg = float(general["total_mass_kg"])
    weight_n = total_mass_kg * GRAVITY_M_S2
    num_motors = len(motors)

    v_nom = float(battery["nominal_voltage_v"])
    v_max = float(battery.get("max_voltage_v") or (v_nom * 1.135))
    v_min = float(battery["min_operating_voltage_v"])
    cap_mah = float(battery["capacity_mah"])
    cap_ah = cap_mah / 1000.0
    max_c_rate = float(battery["max_continuous_discharge_c"])
    r_int = battery.get("internal_resistance_ohm")
    r_int_ohm = float(r_int) if r_int is not None else 0.0

    target_duration_min = float(flight["target_flight_duration_min"])

    # Hover power estimation: P_motor ≈ P_rated * (T_hover / T_max)^1.5
    hover_thrust_per_motor = weight_n / num_motors
    motor_hover_power_w = 0.0
    peak_motor_current_sum_a = 0.0
    for m in motors:
        t_max = float(m["max_thrust_n"])
        p_rated = float(m["power_rating_w"])
        thrust_ratio = min(max(hover_thrust_per_motor / t_max, 0.0), 1.5)
        motor_hover_power_w += p_rated * (thrust_ratio ** 1.5)
        peak_motor_current_sum_a += float(m["max_current_a"])

    total_hover_power_w = motor_hover_power_w + DEFAULT_AVIONICS_POWER_W
    hover_current_a = total_hover_power_w / v_nom
    max_continuous_battery_current_a = cap_ah * max_c_rate
    hover_c_rate = hover_current_a / cap_ah

    usable_energy_wh = cap_ah * v_nom * USABLE_CAPACITY_FRACTION
    theoretical_endurance_min = (usable_energy_wh / total_hover_power_w) * 60.0

    # Time-series discharge simulation over max(target_duration_min, theoretical_endurance_min * 1.1)
    sim_horizon_min = max(target_duration_min * 1.15, theoretical_endurance_min * 1.1, 5.0)
    num_steps = 61
    t_min_grid = np.linspace(0.0, sim_horizon_min, num_steps)
    t_sec_grid = t_min_grid * 60.0

    soc_pct_series: list[float] = []
    voltage_series: list[float] = []
    current_series: list[float] = []
    energy_consumed_wh_series: list[float] = []
    available_thrust_ratio_series: list[float] = []

    low_voltage_time_min: float | None = None
    depletion_time_min: float | None = None

    for t_min in t_min_grid:
        used_ah = hover_current_a * (t_min / 60.0)
        soc = max(0.0, 1.0 - (used_ah / cap_ah))
        # Simplified LiPo/Li-Ion open-circuit curve between v_max and 0.92*v_nom over 100%..10% SoC
        v_ocv = v_min + (v_max - v_min) * (0.15 + 0.85 * (soc ** 0.7))
        if soc <= 0.0:
            v_ocv = 0.0
        i_draw = total_hover_power_w / max(v_ocv, v_min * 0.5) if soc > 0.0 else 0.0
        v_term = max(0.0, v_ocv - i_draw * r_int_ohm)

        if low_voltage_time_min is None and v_term <= v_min and t_min > 0:
            low_voltage_time_min = float(t_min)
        if depletion_time_min is None and soc <= (1.0 - USABLE_CAPACITY_FRACTION) and t_min > 0:
            depletion_time_min = float(t_min)

        thrust_ratio = min(1.0, max(0.0, (v_term / v_nom) ** 1.2)) if soc > 0 else 0.0

        soc_pct_series.append(round(soc * 100.0, 2))
        voltage_series.append(round(v_term, 3))
        current_series.append(round(i_draw, 2))
        energy_consumed_wh_series.append(round(used_ah * v_nom, 3))
        available_thrust_ratio_series.append(round(thrust_ratio, 3))

    voltage_sag_hover_v = hover_current_a * r_int_ohm
    status = "PASS"
    severity = "NONE"
    reasons: list[str] = []
    recommendations: list[dict] = []

    if hover_current_a > max_continuous_battery_current_a:
        status = "FAIL"
        severity = "CRITICAL"
        reasons.append(
            f"Hover current ({hover_current_a:.1f} A) exceeds battery continuous discharge limit ({max_continuous_battery_current_a:.1f} A)."
        )
    elif theoretical_endurance_min < target_duration_min:
        status = "FAIL"
        severity = "HIGH"
        reasons.append(
            f"Theoretical endurance with 20% reserve ({theoretical_endurance_min:.1f} min) is below target flight duration ({target_duration_min:.1f} min)."
        )
    elif low_voltage_time_min is not None and low_voltage_time_min < target_duration_min:
        status = "FAIL"
        severity = "HIGH"
        reasons.append(
            f"Terminal voltage drops to minimum operating limit ({v_min:.1f} V) at {low_voltage_time_min:.1f} min before target duration."
        )
    elif theoretical_endurance_min < target_duration_min * 1.15 or hover_c_rate > max_c_rate * 0.85:
        status = "WARNING"
        severity = "MEDIUM"
        reasons.append(
            f"Endurance safety buffer is narrow ({theoretical_endurance_min:.1f} min vs {target_duration_min:.1f} min target) or discharge rate ({hover_c_rate:.1f}C) is near rated limit."
        )

    if peak_motor_current_sum_a > max_continuous_battery_current_a * 1.35 and status == "PASS":
        status = "WARNING"
        severity = "LOW"
        reasons.append(
            f"Full-throttle current sum ({peak_motor_current_sum_a:.1f} A) exceeds 1.35× continuous battery rating ({max_continuous_battery_current_a:.1f} A)."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "Insufficient battery endurance or discharge margin",
                "affected_component": "Battery / Propulsion",
                "suggested_modification": "Increase battery capacity (mAh) or C-rating, or reduce hover power draw by lowering mass or using larger, slower-turning propellers.",
                "expected_effect": "Increases usable Wh and reduces voltage sag under load.",
            }
        )

    assumptions = [
        "Theoretical hover endurance estimate only; real flight endurance varies with forward speed, wind gusts, temperature, and cell aging.",
        f"Reserves {int((1.0 - USABLE_CAPACITY_FRACTION)*100)}% capacity ({cap_ah * (1.0 - USABLE_CAPACITY_FRACTION):.2f} Ah) for safe landing and cell protection.",
        f"Includes {DEFAULT_AVIONICS_POWER_W:.0f} W baseline avionics draw; motor power scaled by (T_hover / T_max)^1.5.",
    ]
    if r_int is None:
        assumptions.append("Battery internal resistance not provided; ohmic I·R voltage sag is omitted (0 Ω assumed).")
    else:
        assumptions.append(f"Internal resistance modeled at {r_int_ohm*1000:.1f} mΩ (hover sag ≈ {voltage_sag_hover_v:.2f} V).")

    return EngineeringTestOutput(
        test_code="TEST_03",
        test_name="Battery Endurance",
        objective="Estimate whether the battery pack can sustain required hover/flight power for the target duration.",
        engineering_model="Theoretical Actuator-Power & Peukert-Free Terminal Voltage Discharge Model (20% Reserve)",
        status=status,
        severity=severity,
        numerical_results={
            "estimated_hover_power_w": round(total_hover_power_w, 2),
            "hover_current_a": round(hover_current_a, 2),
            "hover_c_rate": round(hover_c_rate, 2),
            "max_continuous_current_a": round(max_continuous_battery_current_a, 2),
            "peak_motor_current_sum_a": round(peak_motor_current_sum_a, 2),
            "usable_energy_wh": round(usable_energy_wh, 2),
            "theoretical_endurance_min": round(theoretical_endurance_min, 2),
            "target_duration_min": round(target_duration_min, 2),
            "endurance_margin_min": round(theoretical_endurance_min - target_duration_min, 2),
            "hover_ohmic_voltage_sag_v": round(voltage_sag_hover_v, 3),
            "low_voltage_cutoff_min": round(low_voltage_time_min, 2) if low_voltage_time_min is not None else None,
            "is_theoretical_estimate": True,
        },
        acceptance_criteria={
            "target_flight_duration_min": target_duration_min,
            "recommended_min_endurance_min": round(target_duration_min * 1.15, 2),
            "max_continuous_current_a": round(max_continuous_battery_current_a, 2),
            "min_operating_voltage_v": v_min,
        },
        assumptions=assumptions,
        failure_explanation=" ".join(reasons) if reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "time_s": [round(float(t), 1) for t in t_sec_grid],
            "time_min": [round(float(t), 2) for t in t_min_grid],
            "soc_pct": soc_pct_series,
            "voltage_v": voltage_series,
            "current_a": current_series,
            "energy_consumed_wh": energy_consumed_wh_series,
            "available_thrust_ratio": available_thrust_ratio_series,
        },
    )
