import math
import numpy as np
from scipy.integrate import solve_ivp

from app.simulation.common import (
    EngineeringTestOutput,
    GRAVITY_M_S2,
    isa_air_density,
)
from app.simulation.thrust import CONTINUOUS_THRUST_DERATE_FACTOR

# Documented bluff-body aerodynamic drag coefficient for an unstreamlined multirotor frame
DEFAULT_BLUFF_BODY_CD = 1.10
PROJECTED_AREA_SOLIDITY = 0.45


def _simulate_wind_response_ode(
    mass_kg: float,
    max_continuous_thrust_n: float,
    drag_area_cda: float,
    rho: float,
    wind_speed_profile_fn,
    t_end_s: float = 12.0,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Closed-loop 2D horizontal/attitude wind disturbance ODE solved via SciPy RK45.
    State y = [x_pos, vx, theta_rad, omega_pitch]
    Controller commands pitch theta_cmd to hold x = 0 against wind drag force.
    """
    weight_n = mass_kg * GRAVITY_M_S2
    if max_continuous_thrust_n > weight_n:
        max_tilt_rad = min(math.radians(38.0), math.acos(weight_n / max_continuous_thrust_n))
    else:
        max_tilt_rad = 0.0

    # Natural attitude bandwidth (~8 rad/s, critically damped) and PID position-hold outer loop
    wn_att = 8.0
    zeta_att = 0.85
    kp_pos = 1.20
    ki_pos = 0.70
    kd_pos = 1.80

    def rhs(t: float, y: np.ndarray) -> list[float]:
        x, vx, theta, omega, ix_err = y
        v_wind = float(wind_speed_profile_fn(t))
        v_rel = v_wind - vx
        f_drag = 0.5 * rho * drag_area_cda * v_rel * abs(v_rel)

        # Desired forward acceleration to hold x=0 with integral wind-trim
        a_cmd = -kp_pos * x - ki_pos * float(np.clip(ix_err, -15.0, 15.0)) - kd_pos * vx
        # Small-angle/bounded tilt command: a_cmd / g (negative theta pitches into +wind)
        theta_cmd = float(np.clip(a_cmd / GRAVITY_M_S2, -max_tilt_rad, max_tilt_rad))

        # Attitude actuator dynamics
        alpha = (wn_att ** 2) * (theta_cmd - theta) - 2.0 * zeta_att * wn_att * omega

        # Thrust vector required to support weight against tilt, clamped at continuous limit
        t_req = min(max_continuous_thrust_n, weight_n / max(math.cos(theta), 0.35))
        # Horizontal thrust component (+theta pitches nose down toward -X, +X is downwind)
        f_thrust_x = t_req * math.sin(theta)
        ax = (f_drag + f_thrust_x) / mass_kg
        return [vx, ax, omega, alpha, x]

    t_eval = np.linspace(0.0, t_end_s, 121)
    sol = solve_ivp(
        rhs,
        (0.0, t_end_s),
        [0.0, 0.0, 0.0, 0.0, 0.0],
        t_eval=t_eval,
        method="RK45",
        max_step=0.05,
    )
    if not sol.success:
        raise RuntimeError(f"Wind disturbance ODE solver failed: {sol.message}")

    return sol.t, sol.y[0], sol.y[1], np.degrees(sol.y[2])


def run_wind_analysis(config: dict, wind_override_m_s: float | None = None) -> EngineeringTestOutput:
    """
    TEST 04: Wind Resistance Evaluation.
    Simulates steady headwind, crosswind, and 1.4x gust disturbance using an explicitly
    documented bluff-body aerodynamic drag model (Cd=1.10, solidity=0.45) when no CFD/wind-tunnel Cd is supplied.
    """
    general = config.get("general_params") or {}
    motors = config.get("motor_params") or []
    flight = config.get("flight_params") or {}

    mass_kg = float(general["total_mass_kg"])
    altitude_m = float(general.get("max_operating_altitude_m") or 0.0)
    dims = general.get("overall_dimensions_m") or [0.4, 0.4, 0.15]
    length_m, width_m, height_m = float(dims[0]), float(dims[1]), float(dims[2])

    wind_limit_m_s = float(
        wind_override_m_s if wind_override_m_s is not None else flight["wind_operating_limit_m_s"]
    )
    rho = isa_air_density(altitude_m)
    weight_n = mass_kg * GRAVITY_M_S2

    total_peak_thrust_n = sum(float(m["max_thrust_n"]) for m in motors)
    max_continuous_thrust_n = total_peak_thrust_n * CONTINUOUS_THRUST_DERATE_FACTOR

    # Frontal (headwind) and lateral (crosswind) projected areas
    area_headwind_m2 = width_m * height_m * PROJECTED_AREA_SOLIDITY
    area_crosswind_m2 = length_m * height_m * PROJECTED_AREA_SOLIDITY
    governing_area_m2 = max(area_headwind_m2, area_crosswind_m2)
    cda_governing = DEFAULT_BLUFF_BODY_CD * governing_area_m2

    # 1. Steady headwind + 1-cosine gust (peak = 1.4 * wind_limit between t=3s and t=7s)
    gust_peak_m_s = wind_limit_m_s * 1.4

    def gust_profile(t: float) -> float:
        if t < 1.0:
            return wind_limit_m_s * t
        if 3.0 <= t <= 7.0:
            return wind_limit_m_s + 0.4 * wind_limit_m_s * 0.5 * (1.0 - math.cos(2.0 * math.pi * (t - 3.0) / 4.0))
        return wind_limit_m_s

    t_s, x_dev_m, vx_m_s, tilt_deg = _simulate_wind_response_ode(
        mass_kg=mass_kg,
        max_continuous_thrust_n=max_continuous_thrust_n,
        drag_area_cda=cda_governing,
        rho=rho,
        wind_speed_profile_fn=gust_profile,
        t_end_s=12.0,
    )

    max_pos_deviation_m = float(np.max(np.abs(x_dev_m)))
    max_tilt_deg = float(np.max(np.abs(tilt_deg)))
    steady_drag_n = 0.5 * rho * cda_governing * (wind_limit_m_s ** 2)
    gust_drag_n = 0.5 * rho * cda_governing * (gust_peak_m_s ** 2)
    required_thrust_steady_n = math.hypot(weight_n, steady_drag_n)
    required_thrust_gust_n = math.hypot(weight_n, gust_drag_n)
    required_tilt_steady_deg = math.degrees(math.atan2(steady_drag_n, weight_n))
    required_tilt_gust_deg = math.degrees(math.atan2(gust_drag_n, weight_n))

    # Max sustainable wind speed before continuous thrust saturates at 35 deg max practical tilt
    max_tilt_limit_rad = min(
        math.radians(35.0),
        math.acos(min(1.0, weight_n / max_continuous_thrust_n)) if max_continuous_thrust_n > weight_n else 0.0,
    )
    max_resistible_drag_n = weight_n * math.tan(max_tilt_limit_rad)
    max_sustainable_wind_m_s = math.sqrt((2.0 * max_resistible_drag_n) / (rho * cda_governing)) if cda_governing > 0 else 0.0

    # 2. Wind speed sweep (0 .. max(22, 1.8 * wind_limit)) for Wind vs Position Deviation graph
    sweep_max_v = max(22.0, wind_limit_m_s * 1.8)
    wind_sweep = np.linspace(0.0, sweep_max_v, 11)
    sweep_deviations_m: list[float] = []
    sweep_tilt_deg: list[float] = []
    for vw in wind_sweep:
        _, x_w, _, th_w = _simulate_wind_response_ode(
            mass_kg=mass_kg,
            max_continuous_thrust_n=max_continuous_thrust_n,
            drag_area_cda=cda_governing,
            rho=rho,
            wind_speed_profile_fn=lambda t, v=float(vw): v * min(1.0, t / 1.5),
            t_end_s=8.0,
        )
        sweep_deviations_m.append(round(float(np.max(np.abs(x_w))), 3))
        sweep_tilt_deg.append(round(float(np.max(np.abs(th_w))), 2))

    # Build gust velocity array for plotting & failure replay
    wind_profile_series = [round(gust_profile(float(t)), 2) for t in t_s]

    status = "PASS"
    severity = "NONE"
    reasons: list[str] = []
    recommendations: list[dict] = []

    if max_continuous_thrust_n <= weight_n or required_thrust_steady_n > max_continuous_thrust_n:
        status = "FAIL"
        severity = "CRITICAL"
        reasons.append(
            f"Required corrective thrust in {wind_limit_m_s:.1f} m/s steady wind ({required_thrust_steady_n:.1f} N) exceeds continuous thrust ({max_continuous_thrust_n:.1f} N)."
        )
    elif required_tilt_gust_deg > 35.0 or required_thrust_gust_n > total_peak_thrust_n or max_pos_deviation_m > 2.5:
        status = "FAIL"
        severity = "HIGH"
        reasons.append(
            f"1.4× gust ({gust_peak_m_s:.1f} m/s) causes excessive tilt ({required_tilt_gust_deg:.1f}°) or position deviation ({max_pos_deviation_m:.2f} m > 2.5 m limit)."
        )
    elif required_tilt_gust_deg > 22.0 or max_pos_deviation_m > 1.0 or required_thrust_gust_n > max_continuous_thrust_n * 0.9:
        status = "WARNING"
        severity = "MEDIUM"
        reasons.append(
            f"Moderate wind sensitivity: gust tilt reaches {max_tilt_deg:.1f}° with {max_pos_deviation_m:.2f} m position drift."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "Excessive drift or attitude saturation in wind/gusts",
                "affected_component": "Propulsion / Airframe Aerodynamics / Flight Controller",
                "suggested_modification": f"Reduce operating wind limit below {max_sustainable_wind_m_s:.1f} m/s, increase motor thrust margin, or lower side/frontal projected frame drag.",
                "expected_effect": "Increases available horizontal thrust vector for station-keeping.",
            }
        )

    return EngineeringTestOutput(
        test_code="TEST_04",
        test_name="Wind Resistance",
        objective="Evaluate position deviation, attitude tilt, and corrective thrust margin under steady wind and gusts.",
        engineering_model="Bluff-Body Quadratic Aerodynamic Drag (Cd=1.10, Solidity=0.45) + Closed-Loop RK45 Position/Pitch ODE",
        status=status,
        severity=severity,
        numerical_results={
            "configured_wind_limit_m_s": round(wind_limit_m_s, 2),
            "gust_peak_speed_m_s": round(gust_peak_m_s, 2),
            "max_sustainable_wind_m_s": round(max_sustainable_wind_m_s, 2),
            "governing_projected_area_m2": round(governing_area_m2, 4),
            "assumed_drag_coefficient_cd": DEFAULT_BLUFF_BODY_CD,
            "steady_drag_force_n": round(steady_drag_n, 3),
            "gust_drag_force_n": round(gust_drag_n, 3),
            "required_thrust_steady_n": round(required_thrust_steady_n, 3),
            "required_thrust_gust_n": round(required_thrust_gust_n, 3),
            "required_tilt_steady_deg": round(required_tilt_steady_deg, 2),
            "max_gust_tilt_deg": round(max_tilt_deg, 2),
            "max_position_deviation_m": round(max_pos_deviation_m, 3),
        },
        acceptance_criteria={
            "max_position_deviation_m_pass": 1.0,
            "max_position_deviation_m_fail": 2.5,
            "max_tilt_deg_fail": 35.0,
            "max_continuous_thrust_n": round(max_continuous_thrust_n, 2),
        },
        assumptions=[
            f"No wind-tunnel Cd supplied: assumes conservative bluff-body Cd={DEFAULT_BLUFF_BODY_CD:.2f} and {int(PROJECTED_AREA_SOLIDITY*100)}% bounding-box projected solidity.",
            "Evaluates steady wind equal to Wind Operating Limit plus a 1.4× 1-cosine gust over 4 seconds.",
            "Outer-loop position hold assumes nominal GPS/optical-flow feedback without sensor latency.",
        ],
        failure_explanation=" ".join(reasons) if reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "time_s": [round(float(t), 2) for t in t_s],
            "wind_speed_m_s": wind_profile_series,
            "position_deviation_m": [round(float(x), 3) for x in x_dev_m],
            "velocity_m_s": [round(float(v), 3) for v in vx_m_s],
            "tilt_deg": [round(float(th), 2) for th in tilt_deg],
            "sweep_wind_speed_m_s": [round(float(v), 2) for v in wind_sweep],
            "sweep_position_deviation_m": sweep_deviations_m,
            "sweep_tilt_deg": sweep_tilt_deg,
        },
    )
