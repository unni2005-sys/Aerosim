import numpy as np
from app.simulation.common import (
    EngineeringTestOutput,
    GRAVITY_M_S2,
    SEA_LEVEL_AIR_DENSITY_KG_M3,
    isa_air_density,
)

CONTINUOUS_THRUST_DERATE_FACTOR = 0.80
MIN_SAFE_CONTINUOUS_TWR = 1.60
CRITICAL_MIN_CONTINUOUS_TWR = 1.25
MIN_SAFE_PEAK_TWR = 2.00


def run_thrust_analysis(config: dict) -> EngineeringTestOutput:
    """
    TEST 02: Motor and Thrust Capacity Analysis.
    Evaluates static/altitude-derated thrust capacity, TWR, continuous motor loading,
    and remaining control thrust margin.
    """
    general = config.get("general_params") or {}
    motors = config.get("motor_params") or []

    total_mass_kg = float(general["total_mass_kg"])
    altitude_m = float(general.get("max_operating_altitude_m") or 0.0)
    num_motors = len(motors)

    rho = isa_air_density(altitude_m)
    density_ratio = rho / SEA_LEVEL_AIR_DENSITY_KG_M3

    drone_weight_n = total_mass_kg * GRAVITY_M_S2
    per_motor_max_n = [float(m["max_thrust_n"]) for m in motors]
    total_peak_thrust_sl_n = float(sum(per_motor_max_n))
    total_peak_thrust_alt_n = total_peak_thrust_sl_n * density_ratio
    total_continuous_thrust_n = total_peak_thrust_alt_n * CONTINUOUS_THRUST_DERATE_FACTOR

    peak_twr = total_peak_thrust_alt_n / drone_weight_n
    continuous_twr = total_continuous_thrust_n / drone_weight_n

    hover_thrust_per_motor_n = drone_weight_n / num_motors
    motor_loadings_pct = [
        round((hover_thrust_per_motor_n / (t_max * density_ratio)) * 100.0, 2)
        for t_max in per_motor_max_n
    ]
    max_motor_hover_load_pct = max(motor_loadings_pct)
    remaining_continuous_margin_n = total_continuous_thrust_n - drone_weight_n
    remaining_continuous_margin_pct = (remaining_continuous_margin_n / drone_weight_n) * 100.0

    # Check electrical power limits against rated motor power
    power_limited_motors = []
    for m in motors:
        elec_w = float(m["max_voltage_v"]) * float(m["max_current_a"])
        rated_w = float(m["power_rating_w"])
        if elec_w > rated_w * 1.15:
            power_limited_motors.append(
                f"M{m['motor_index']} (V*I={elec_w:.0f}W > rated {rated_w:.0f}W)"
            )

    # Throttle sweep (0% to 100%) for engineering plotting
    throttle_grid = np.linspace(0.0, 1.0, 21)
    # Quadratic static thrust vs throttle command approximation normalized to peak thrust
    thrust_curve_n = (total_peak_thrust_alt_n * (throttle_grid ** 1.65)).tolist()
    hover_throttle_pct = float((drone_weight_n / total_peak_thrust_alt_n) ** (1.0 / 1.65) * 100.0) if total_peak_thrust_alt_n > 0 else 100.0

    status = "PASS"
    severity = "NONE"
    failure_reasons: list[str] = []
    recommendations: list[dict] = []

    if total_peak_thrust_alt_n <= drone_weight_n:
        status = "FAIL"
        severity = "CRITICAL"
        failure_reasons.append(
            f"Peak altitude-adjusted thrust ({total_peak_thrust_alt_n:.2f} N) does not exceed drone weight ({drone_weight_n:.2f} N); aircraft cannot lift off."
        )
    elif continuous_twr < CRITICAL_MIN_CONTINUOUS_TWR or max_motor_hover_load_pct > 85.0:
        status = "FAIL"
        severity = "HIGH"
        failure_reasons.append(
            f"Continuous TWR ({continuous_twr:.2f}) is below critical threshold ({CRITICAL_MIN_CONTINUOUS_TWR:.2f}) or hover loading ({max_motor_hover_load_pct:.1f}%) exceeds 85%."
        )
    elif continuous_twr < MIN_SAFE_CONTINUOUS_TWR or peak_twr < MIN_SAFE_PEAK_TWR or max_motor_hover_load_pct > 65.0:
        status = "WARNING"
        severity = "MEDIUM"
        failure_reasons.append(
            f"Thrust margin is tight: continuous TWR={continuous_twr:.2f} (target ≥ {MIN_SAFE_CONTINUOUS_TWR:.2f}), peak TWR={peak_twr:.2f} (target ≥ {MIN_SAFE_PEAK_TWR:.2f})."
        )

    if power_limited_motors and status == "PASS":
        status = "WARNING"
        severity = "LOW"
        failure_reasons.append(
            f"Max V×I exceeds motor continuous power rating on: {', '.join(power_limited_motors)}."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "Insufficient continuous thrust margin" if status == "FAIL" else "Tight propulsion thrust margin",
                "affected_component": "Motors / Propellers",
                "suggested_modification": "Select higher-thrust motor/propeller combinations or reduce total takeoff mass.",
                "expected_effect": f"Raising continuous TWR above {MIN_SAFE_CONTINUOUS_TWR:.1f} restores pitch/roll/wind control authority.",
            }
        )

    return EngineeringTestOutput(
        test_code="TEST_02",
        test_name="Motor and Thrust Capacity",
        objective="Determine whether the propulsion system can generate sufficient hover and maneuvering thrust.",
        engineering_model="Static Momentum-Scaled Propulsion Model with ISA Altitude Air-Density & 80% Continuous Thermal Derating",
        status=status,
        severity=severity,
        numerical_results={
            "drone_weight_n": round(drone_weight_n, 3),
            "total_peak_thrust_sea_level_n": round(total_peak_thrust_sl_n, 3),
            "total_peak_thrust_altitude_n": round(total_peak_thrust_alt_n, 3),
            "total_continuous_thrust_n": round(total_continuous_thrust_n, 3),
            "peak_twr": round(peak_twr, 3),
            "continuous_twr": round(continuous_twr, 3),
            "hover_thrust_per_motor_n": round(hover_thrust_per_motor_n, 3),
            "hover_throttle_pct": round(hover_throttle_pct, 2),
            "motor_hover_loadings_pct": motor_loadings_pct,
            "max_motor_hover_load_pct": max_motor_hover_load_pct,
            "remaining_continuous_margin_n": round(remaining_continuous_margin_n, 3),
            "remaining_continuous_margin_pct": round(remaining_continuous_margin_pct, 2),
            "air_density_ratio": round(density_ratio, 4),
        },
        acceptance_criteria={
            "min_continuous_twr_pass": MIN_SAFE_CONTINUOUS_TWR,
            "min_continuous_twr_critical": CRITICAL_MIN_CONTINUOUS_TWR,
            "min_peak_twr_pass": MIN_SAFE_PEAK_TWR,
            "max_hover_loading_pct_pass": 65.0,
        },
        assumptions=[
            f"Continuous sustainable thrust is derated to {int(CONTINUOUS_THRUST_DERATE_FACTOR*100)}% of peak static burst thrust.",
            f"Air density evaluated at {altitude_m:.0f} m ISA altitude (ρ/ρ₀ = {density_ratio:.4f}).",
            "Assumes coaxial/aerodynamic interference losses are not modeled unless measured propeller Ct is validated.",
        ],
        failure_explanation=" ".join(failure_reasons) if failure_reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "throttle_pct": [round(float(t * 100.0), 1) for t in throttle_grid],
            "total_thrust_n": [round(val, 3) for val in thrust_curve_n],
            "hover_weight_n": [round(drone_weight_n, 3) for _ in throttle_grid],
        },
    )
