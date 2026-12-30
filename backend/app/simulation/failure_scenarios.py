import math
import numpy as np

from app.simulation.battery import DEFAULT_AVIONICS_POWER_W, USABLE_CAPACITY_FRACTION
from app.simulation.common import GRAVITY_M_S2, isa_air_density
from app.simulation.flight_dynamics import simulate_6dof_flight
from app.simulation.structural import _section_properties, solve_3d_space_frame_arms
from app.simulation.thrust import CONTINUOUS_THRUST_DERATE_FACTOR
from app.simulation.wind import (
    DEFAULT_BLUFF_BODY_CD,
    PROJECTED_AREA_SOLIDITY,
    _simulate_wind_response_ode,
)


class FailureScenarioError(ValueError):
    """Raised when required configuration parameters for a failure scenario are missing."""


def _require_fields(config: dict, checks: list[tuple[str, str]]) -> None:
    missing = []
    for section, key in checks:
        sec_obj = config.get(section)
        if isinstance(sec_obj, list):
            if not sec_obj:
                missing.append(f"{section}.{key}")
        elif not isinstance(sec_obj, dict) or sec_obj.get(key) is None:
            missing.append(f"{section}.{key}")
    if missing:
        raise FailureScenarioError(
            "Missing required parameters for failure simulation: " + ", ".join(missing)
        )


def generate_structural_arm_failure_replay(
    config: dict,
    load_multiplier: float | None = None,
) -> dict:
    """
    FAILURE A: Structural Arm Failure.
    Solves progressive load ramp across the multi-arm 3D Euler-Bernoulli FEM space-frame.
    """
    _require_fields(
        config,
        [
            ("general_params", "total_mass_kg"),
            ("general_params", "arm_length_m"),
            ("structural_params", "youngs_modulus_pa"),
            ("structural_params", "yield_strength_pa"),
            ("structural_params", "allowable_deformation_m"),
            ("structural_params", "safety_factor_requirement"),
            ("structural_params", "arm_outer_diameter_m"),
            ("motor_params", "max_thrust_n"),
        ],
    )

    general = config["general_params"]
    structural = config["structural_params"]
    motors = config["motor_params"]

    mass_kg = float(general["total_mass_kg"])
    arm_len = float(general["arm_length_m"])
    num_arms = len(motors)

    youngs_pa = float(structural["youngs_modulus_pa"])
    density = float(structural.get("density_kg_m3") or 1550.0)
    yield_pa = float(structural["yield_strength_pa"])
    uts_pa = float(structural.get("ultimate_tensile_strength_pa") or yield_pa * 1.15)
    allowable_deflection_m = float(structural["allowable_deformation_m"])
    sf_req = float(structural["safety_factor_requirement"])
    section_type = str(structural.get("arm_cross_section_type") or "hollow_tube")
    outer_d = float(structural["arm_outer_diameter_m"])
    wall_t = structural.get("arm_wall_thickness_m")
    wall_t_m = float(wall_t) if wall_t is not None else None

    area_m2, inertia_m4, c_m = _section_properties(section_type, outer_d, wall_t_m)
    distributed_w = -area_m2 * density * GRAVITY_M_S2

    hover_load_n = (mass_kg * GRAVITY_M_S2) / num_arms
    max_motor_n = max(float(m["max_thrust_n"]) for m in motors)
    base_design_load_n = max(max_motor_n, hover_load_n * 2.5)

    # Determine peak ramp load: if user doesn't specify multiplier, ramp up to 1.2x UTS stress OR 3.0x design load
    probe_arms = solve_3d_space_frame_arms(
        arm_length_m=arm_len,
        num_arms=num_arms,
        youngs_modulus_pa=youngs_pa,
        moment_of_inertia_m4=inertia_m4,
        c_m=c_m,
        per_arm_tip_loads_n=[base_design_load_n] * num_arms,
        distributed_load_n_per_m=distributed_w,
        n_elements=10,
    )
    base_stress_pa = max(a["max_stress_mpa"] for a in probe_arms) * 1e6
    if load_multiplier is not None:
        peak_scale = float(load_multiplier)
    else:
        scale_to_uts = (uts_pa / max(base_stress_pa, 1.0)) * 1.15
        peak_scale = min(max(1.5, scale_to_uts), 100.0)

    n_frames = 49
    duration_s = 6.0
    t_grid = np.linspace(0.0, duration_s, n_frames)

    frames = []
    fracture_time_s: float | None = None
    yield_exceeded_time_s: float | None = None
    critical_arm_label = "Front-left arm"

    for t in t_grid:
        ramp_frac = float(t / duration_s)
        # Apply slight asymmetric overload on arm 0 (Front-left arm) representing gust/impact peak
        current_scale = peak_scale * ramp_frac
        tip_loads = [
            base_design_load_n * current_scale * (1.18 if i == 0 else 0.94)
            for i in range(num_arms)
        ]
        arms_field = solve_3d_space_frame_arms(
            arm_length_m=arm_len,
            num_arms=num_arms,
            youngs_modulus_pa=youngs_pa,
            moment_of_inertia_m4=inertia_m4,
            c_m=c_m,
            per_arm_tip_loads_n=tip_loads,
            distributed_load_n_per_m=distributed_w,
            n_elements=10,
        )
        crit = max(arms_field, key=lambda a: a["max_stress_mpa"])
        critical_arm_label = crit["label"]
        max_stress_mpa = float(crit["max_stress_mpa"])
        max_def_mm = float(crit["max_deflection_mm"])
        stress_ratio_uts = (max_stress_mpa * 1e6) / uts_pa
        stress_ratio_yield = (max_stress_mpa * 1e6) / yield_pa

        if yield_exceeded_time_s is None and (max_stress_mpa * 1e6) >= (yield_pa / sf_req):
            yield_exceeded_time_s = round(float(t), 2)
        if fracture_time_s is None and (max_stress_mpa * 1e6) >= uts_pa:
            fracture_time_s = round(float(t), 2)

        fractured = fracture_time_s is not None and float(t) >= fracture_time_s

        frames.append(
            {
                "time_s": round(float(t), 2),
                "applied_load_n": round(float(tip_loads[0]), 2),
                "load_factor_g": round(float(tip_loads[0] / max(hover_load_n, 0.1)), 2),
                "max_stress_mpa": round(max_stress_mpa, 2),
                "max_deformation_mm": round(max_def_mm, 3),
                "stress_ratio_yield": round(stress_ratio_yield, 3),
                "stress_ratio_uts": round(stress_ratio_uts, 3),
                "fractured": fractured,
                "arms_field": arms_field,
            }
        )

    return {
        "scenario_code": "FAILURE_A",
        "scenario_name": "Structural Arm Failure",
        "duration_s": duration_s,
        "failure_occurred": fracture_time_s is not None or yield_exceeded_time_s is not None,
        "failure_time_s": fracture_time_s or yield_exceeded_time_s,
        "fracture_time_s": fracture_time_s,
        "critical_component": critical_arm_label,
        "solver_model": "SciPy 10-Element/Arm Euler-Bernoulli 3D Space-Frame Beam FEM",
        "prediction_status": (
            "Illustrative beam-fracture threshold exceeded (UTS reached in 1D/3D beam FEM; "
            "visual separation represents predicted material failure criterion, not 3D crack-propagation FEA)."
        ),
        "thresholds": {
            "allowable_stress_mpa": round((yield_pa / sf_req) / 1e6, 2),
            "yield_strength_mpa": round(yield_pa / 1e6, 2),
            "ultimate_tensile_strength_mpa": round(uts_pa / 1e6, 2),
            "allowable_deformation_mm": round(allowable_deflection_m * 1000.0, 2),
            "arm_length_m": arm_len,
        },
        "frames": frames,
    }


def generate_motor_failure_replay(
    config: dict,
    failed_motor_index: int = 0,
    failure_time_s: float = 3.0,
) -> dict:
    """
    FAILURE B: Motor Failure.
    Integrates 6-DOF rigid-body dynamics with sudden rotor loss at `failure_time_s`.
    """
    _require_fields(
        config,
        [
            ("general_params", "total_mass_kg"),
            ("general_params", "arm_length_m"),
            ("motor_params", "max_thrust_n"),
        ],
    )
    motors = config["motor_params"]
    m_idx = max(0, min(len(motors) - 1, int(failed_motor_index)))
    duration_s = 10.0

    sim = simulate_6dof_flight(
        config,
        motor_failure_index=m_idx,
        motor_failure_time_s=failure_time_s,
        duration_s=duration_s,
    )

    frames = []
    instability_time_s: float | None = None
    for i, t in enumerate(sim["time_s"]):
        roll = sim["roll_deg"][i]
        pitch = sim["pitch_deg"][i]
        alt = sim["z_m"][i]
        lost_control = float(t) >= failure_time_s and (abs(roll) > 25.0 or abs(pitch) > 25.0 or alt < 0.15)
        if instability_time_s is None and lost_control:
            instability_time_s = float(t)

        frames.append(
            {
                "time_s": t,
                "x_m": sim["x_m"][i],
                "y_m": sim["y_m"][i],
                "z_m": alt,
                "roll_deg": roll,
                "pitch_deg": pitch,
                "yaw_deg": sim["yaw_deg"][i],
                "vz_m_s": sim["vz_m_s"][i],
                "total_thrust_n": sim["total_thrust_n"][i],
                "motor_thrusts_n": [m_arr[i] for m_arr in sim["motor_thrusts_n"]],
                "failed_motor_index": m_idx if float(t) >= failure_time_s else None,
                "stability_lost": instability_time_s is not None and float(t) >= instability_time_s,
            }
        )

    return {
        "scenario_code": "FAILURE_B",
        "scenario_name": f"Motor {m_idx + 1} Failure",
        "duration_s": duration_s,
        "failure_occurred": instability_time_s is not None,
        "failure_time_s": instability_time_s or failure_time_s,
        "motor_cut_time_s": failure_time_s,
        "critical_component": f"Motor {m_idx + 1}",
        "solver_model": "6-DOF Rigid-Body Multirotor ODE (SciPy RK45) + PID Mixer Saturation",
        "prediction_status": "Computed via 6-DOF rigid-body dynamics with motor thrust cut to 0 N.",
        "thresholds": {
            "arm_length_m": float(config["general_params"]["arm_length_m"]),
            "num_motors": len(motors),
            "drone_weight_n": round(float(config["general_params"]["total_mass_kg"]) * GRAVITY_M_S2, 2),
        },
        "frames": frames,
    }


def generate_wind_instability_replay(
    config: dict,
    wind_speed_m_s: float | None = None,
) -> dict:
    """
    FAILURE C: Wind-Induced Instability.
    """
    _require_fields(
        config,
        [
            ("general_params", "total_mass_kg"),
            ("flight_params", "wind_operating_limit_m_s"),
            ("motor_params", "max_thrust_n"),
        ],
    )
    general = config["general_params"]
    flight = config["flight_params"]
    motors = config["motor_params"]

    mass_kg = float(general["total_mass_kg"])
    altitude_m = float(general.get("max_operating_altitude_m") or 0.0)
    dims = general.get("overall_dimensions_m") or [0.4, 0.4, 0.15]
    area_m2 = max(float(dims[0]), float(dims[1])) * float(dims[2]) * PROJECTED_AREA_SOLIDITY
    cda = DEFAULT_BLUFF_BODY_CD * area_m2
    rho = isa_air_density(altitude_m)

    base_wind = float(wind_speed_m_s if wind_speed_m_s is not None else float(flight["wind_operating_limit_m_s"]) * 1.7)
    max_cont_thrust = sum(float(m["max_thrust_n"]) for m in motors) * CONTINUOUS_THRUST_DERATE_FACTOR
    weight_n = mass_kg * GRAVITY_M_S2

    def escalating_gust(t: float) -> float:
        if t < 2.0:
            return base_wind * 0.4 * (t / 2.0)
        if t < 6.0:
            return base_wind * (0.4 + 0.6 * ((t - 2.0) / 4.0))
        return base_wind * (1.0 + 0.25 * math.sin(2.0 * math.pi * (t - 6.0) / 3.0))

    duration_s = 12.0
    t_s, x_dev, vx, tilt_deg = _simulate_wind_response_ode(
        mass_kg=mass_kg,
        max_continuous_thrust_n=max_cont_thrust,
        drag_area_cda=cda,
        rho=rho,
        wind_speed_profile_fn=escalating_gust,
        t_end_s=duration_s,
    )

    instability_time_s: float | None = None
    frames = []
    for i, t in enumerate(t_s):
        vw = escalating_gust(float(t))
        drag = 0.5 * rho * cda * (vw ** 2)
        req_thrust = math.hypot(weight_n, drag)
        unstable = abs(float(x_dev[i])) > 2.5 or abs(float(tilt_deg[i])) > 30.0 or req_thrust > max_cont_thrust
        if instability_time_s is None and unstable:
            instability_time_s = round(float(t), 2)

        # Hover altitude drops slightly when thrust saturates
        alt = 2.5 if req_thrust <= max_cont_thrust else max(0.2, 2.5 - 0.25 * max(0.0, float(t) - (instability_time_s or float(t))))
        frames.append(
            {
                "time_s": round(float(t), 2),
                "x_m": round(float(x_dev[i]), 3),
                "y_m": 0.0,
                "z_m": round(alt, 3),
                "roll_deg": 0.0,
                "pitch_deg": round(float(tilt_deg[i]), 2),
                "yaw_deg": 0.0,
                "vx_m_s": round(float(vx[i]), 3),
                "wind_speed_m_s": round(vw, 2),
                "required_thrust_n": round(req_thrust, 2),
                "available_thrust_n": round(max_cont_thrust, 2),
                "stability_lost": instability_time_s is not None and float(t) >= instability_time_s,
            }
        )

    return {
        "scenario_code": "FAILURE_C",
        "scenario_name": "Wind-Induced Instability",
        "duration_s": duration_s,
        "failure_occurred": instability_time_s is not None,
        "failure_time_s": instability_time_s,
        "critical_component": "Position-Hold Control / Propulsion Thrust Vector",
        "solver_model": "Bluff-Body Aerodynamic Drag (Cd=1.10) + Closed-Loop RK45 Wind ODE",
        "prediction_status": f"Evaluated escalating wind gust up to {base_wind * 1.25:.1f} m/s.",
        "thresholds": {
            "max_position_deviation_m": 2.5,
            "max_continuous_thrust_n": round(max_cont_thrust, 2),
            "arm_length_m": float(general.get("arm_length_m") or 0.25),
        },
        "frames": frames,
    }


def generate_battery_depletion_replay(
    config: dict,
    initial_soc_pct: float = 25.0,
) -> dict:
    """
    FAILURE D: Battery Depletion.
    Simulates end-of-flight battery discharge from `initial_soc_pct` down through low-voltage
    warning and thrust-margin collapse when available voltage/thrust falls below weight.
    """
    _require_fields(
        config,
        [
            ("general_params", "total_mass_kg"),
            ("motor_params", "max_thrust_n"),
            ("motor_params", "power_rating_w"),
            ("battery_params", "nominal_voltage_v"),
            ("battery_params", "min_operating_voltage_v"),
            ("battery_params", "capacity_mah"),
        ],
    )
    general = config["general_params"]
    motors = config["motor_params"]
    battery = config["battery_params"]

    mass_kg = float(general["total_mass_kg"])
    weight_n = mass_kg * GRAVITY_M_S2
    num_motors = len(motors)
    total_max_thrust_n = sum(float(m["max_thrust_n"]) for m in motors)

    v_nom = float(battery["nominal_voltage_v"])
    v_max = float(battery.get("max_voltage_v") or v_nom * 1.135)
    v_min = float(battery["min_operating_voltage_v"])
    cap_ah = float(battery["capacity_mah"]) / 1000.0
    r_int = float(battery.get("internal_resistance_ohm") or 0.015)

    hover_per_m = weight_n / num_motors
    p_hover = sum(
        float(m["power_rating_w"]) * (min(hover_per_m / float(m["max_thrust_n"]), 1.5) ** 1.5)
        for m in motors
    ) + DEFAULT_AVIONICS_POWER_W
    i_hover = p_hover / v_nom

    # Compute real physical remaining time from initial_soc_pct down to 0%, mapped onto a 12s replay scrubber
    real_remaining_s = max(30.0, ((cap_ah * (initial_soc_pct / 100.0)) / max(i_hover, 0.5)) * 3600.0)
    n_frames = 61
    replay_duration_s = 12.0
    t_replay = np.linspace(0.0, replay_duration_s, n_frames)

    frames = []
    alt_m = 3.0
    vz_m_s = 0.0
    low_voltage_time_s: float | None = None
    failure_time_s: float | None = None
    dt_replay = replay_duration_s / (n_frames - 1)

    for i, t_rep in enumerate(t_replay):
        frac = float(t_rep / replay_duration_s)
        sim_elapsed_real_s = frac * real_remaining_s * 1.15
        soc = max(0.0, (initial_soc_pct / 100.0) - (i_hover * (sim_elapsed_real_s / 3600.0)) / cap_ah)

        v_ocv = (v_min * 0.85) + (v_max - v_min * 0.85) * (0.12 + 0.88 * (soc ** 0.72)) if soc > 0 else 0.0
        i_draw = p_hover / max(v_ocv, v_min * 0.5) if soc > 0 else 0.0
        v_term = max(0.0, v_ocv - i_draw * r_int)

        # Available motor thrust scales roughly with (V_term / V_nom)^1.5
        thrust_scale = max(0.0, (v_term / v_nom) ** 1.5)
        avail_thrust_n = total_max_thrust_n * thrust_scale * CONTINUOUS_THRUST_DERATE_FACTOR
        thrust_margin_n = avail_thrust_n - weight_n

        low_v_warn = v_term <= v_min
        if low_voltage_time_s is None and low_v_warn:
            low_voltage_time_s = round(float(t_rep), 2)

        if avail_thrust_n < weight_n:
            if failure_time_s is None:
                failure_time_s = round(float(t_rep), 2)
            net_az = (avail_thrust_n - weight_n) / mass_kg
            vz_m_s += net_az * dt_replay
            alt_m = max(0.0, alt_m + vz_m_s * dt_replay)
            if alt_m <= 0.0:
                vz_m_s = 0.0
        else:
            alt_m = 3.0

        frames.append(
            {
                "time_s": round(float(t_rep), 2),
                "real_elapsed_min": round(sim_elapsed_real_s / 60.0, 2),
                "soc_pct": round(soc * 100.0, 1),
                "voltage_v": round(v_term, 2),
                "current_a": round(i_draw, 2),
                "available_thrust_n": round(avail_thrust_n, 2),
                "required_thrust_n": round(weight_n, 2),
                "thrust_margin_n": round(thrust_margin_n, 2),
                "low_voltage_warning": low_v_warn,
                "z_m": round(alt_m, 3),
                "roll_deg": round(3.5 * math.sin(float(t_rep) * 4.0) if avail_thrust_n < weight_n and alt_m > 0 else 0.0, 2),
                "pitch_deg": round(2.5 * math.cos(float(t_rep) * 3.5) if avail_thrust_n < weight_n and alt_m > 0 else 0.0, 2),
                "yaw_deg": 0.0,
            }
        )

    return {
        "scenario_code": "FAILURE_D",
        "scenario_name": "Battery Depletion & Voltage Sag",
        "duration_s": replay_duration_s,
        "failure_occurred": failure_time_s is not None,
        "failure_time_s": failure_time_s,
        "low_voltage_warning_time_s": low_voltage_time_s,
        "critical_component": "Battery Pack",
        "solver_model": "Theoretical Discharge Curve + Ohmic I·R Voltage Sag + Thrust Derating",
        "prediction_status": f"End-of-charge discharge from {initial_soc_pct:.0f}% SoC (time-compressed to 12s replay).",
        "thresholds": {
            "min_operating_voltage_v": v_min,
            "drone_weight_n": round(weight_n, 2),
            "arm_length_m": float(general.get("arm_length_m") or 0.25),
        },
        "frames": frames,
    }


def generate_payload_overload_replay(
    config: dict,
    overload_payload_kg: float | None = None,
) -> dict:
    """
    FAILURE E: Payload Overload.
    Demonstrates baseline flight followed by excessive payload application, tracking thrust
    saturation, arm structural stress increase, and descent/failure if continuous TWR < 1.0.
    """
    _require_fields(
        config,
        [
            ("general_params", "total_mass_kg"),
            ("general_params", "arm_length_m"),
            ("structural_params", "youngs_modulus_pa"),
            ("structural_params", "yield_strength_pa"),
            ("structural_params", "safety_factor_requirement"),
            ("structural_params", "arm_outer_diameter_m"),
            ("motor_params", "max_thrust_n"),
            ("flight_params", "max_operating_payload_kg"),
        ],
    )

    general = config["general_params"]
    structural = config["structural_params"]
    motors = config["motor_params"]
    flight = config["flight_params"]

    total_mass = float(general["total_mass_kg"])
    intended_payload = float(general.get("intended_payload_kg") or 0.0)
    empty_mass = max(0.1, total_mass - intended_payload)
    max_op_payload = float(flight["max_operating_payload_kg"])

    total_peak_thrust = sum(float(m["max_thrust_n"]) for m in motors)
    total_cont_thrust = total_peak_thrust * CONTINUOUS_THRUST_DERATE_FACTOR

    # Choose an overload mass that genuinely challenges the drone (or user-provided mass)
    if overload_payload_kg is not None:
        target_overload = float(overload_payload_kg)
    else:
        payload_at_twr_1 = max(0.2, (total_cont_thrust / GRAVITY_M_S2) - empty_mass)
        target_overload = round(max(max_op_payload * 1.5, payload_at_twr_1 * 1.15), 2)

    arm_len = float(general["arm_length_m"])
    num_arms = len(motors)
    youngs_pa = float(structural["youngs_modulus_pa"])
    yield_pa = float(structural["yield_strength_pa"])
    sf_req = float(structural["safety_factor_requirement"])
    allowable_stress_mpa = (yield_pa / sf_req) / 1e6
    section_type = str(structural.get("arm_cross_section_type") or "hollow_tube")
    outer_d = float(structural["arm_outer_diameter_m"])
    wall_t = structural.get("arm_wall_thickness_m")
    _, inertia_m4, c_m = _section_properties(section_type, outer_d, float(wall_t) if wall_t else None)

    duration_s = 10.0
    n_frames = 51
    t_grid = np.linspace(0.0, duration_s, n_frames)
    dt = duration_s / (n_frames - 1)
    apply_time_s = 2.5

    alt_m = 2.0
    vz = 0.0
    failure_time_s: float | None = None
    frames = []

    for t in t_grid:
        # Smooth payload step between t=2.5s and t=4.0s
        if float(t) < apply_time_s:
            cur_payload = intended_payload
        elif float(t) < apply_time_s + 1.5:
            frac = (float(t) - apply_time_s) / 1.5
            cur_payload = intended_payload + (target_overload - intended_payload) * frac
        else:
            cur_payload = target_overload

        cur_mass = empty_mass + cur_payload
        req_weight_n = cur_mass * GRAVITY_M_S2
        margin_n = total_cont_thrust - req_weight_n
        cont_twr = total_cont_thrust / req_weight_n

        tip_load = (req_weight_n / num_arms) * 1.5
        arms_field = solve_3d_space_frame_arms(
            arm_length_m=arm_len,
            num_arms=num_arms,
            youngs_modulus_pa=youngs_pa,
            moment_of_inertia_m4=inertia_m4,
            c_m=c_m,
            per_arm_tip_loads_n=[tip_load] * num_arms,
            distributed_load_n_per_m=0.0,
            n_elements=8,
        )
        max_stress_mpa = max(a["max_stress_mpa"] for a in arms_field)
        overloaded = cur_payload > max_op_payload or cont_twr < 1.25 or max_stress_mpa > allowable_stress_mpa

        if failure_time_s is None and overloaded:
            failure_time_s = round(float(t), 2)

        if total_cont_thrust < req_weight_n:
            net_az = (total_cont_thrust - req_weight_n) / cur_mass
            vz += net_az * dt
            alt_m = max(0.0, alt_m + vz * dt)
            if alt_m <= 0.0:
                vz = 0.0

        frames.append(
            {
                "time_s": round(float(t), 2),
                "payload_kg": round(cur_payload, 3),
                "total_mass_kg": round(cur_mass, 3),
                "required_thrust_n": round(req_weight_n, 2),
                "available_continuous_thrust_n": round(total_cont_thrust, 2),
                "thrust_margin_n": round(margin_n, 2),
                "continuous_twr": round(cont_twr, 3),
                "arm_stress_mpa": round(max_stress_mpa, 2),
                "z_m": round(alt_m, 3),
                "overloaded": overloaded,
                "arms_field": arms_field,
            }
        )

    return {
        "scenario_code": "FAILURE_E",
        "scenario_name": "Payload Overload",
        "duration_s": duration_s,
        "failure_occurred": failure_time_s is not None,
        "failure_time_s": failure_time_s,
        "critical_component": "Propulsion Thrust Margin & Rotor Arms",
        "solver_model": "Mass-Budget Propulsion Margin + 3D Beam FEM Structural Stress",
        "prediction_status": f"Tested payload escalation from {intended_payload:.2f} kg to {target_overload:.2f} kg.",
        "thresholds": {
            "max_operating_payload_kg": max_op_payload,
            "allowable_stress_mpa": round(allowable_stress_mpa, 2),
            "min_continuous_twr": 1.25,
            "arm_length_m": arm_len,
        },
        "frames": frames,
    }


def run_failure_scenario(config: dict, scenario_code: str, params: dict | None = None) -> dict:
    p = params or {}
    code = scenario_code.upper().strip()
    if code == "FAILURE_A":
        return generate_structural_arm_failure_replay(
            config,
            load_multiplier=p.get("load_multiplier"),
        )
    if code == "FAILURE_B":
        return generate_motor_failure_replay(
            config,
            failed_motor_index=int(p.get("failed_motor_index", 0)),
            failure_time_s=float(p.get("failure_time_s", 3.0)),
        )
    if code == "FAILURE_C":
        return generate_wind_instability_replay(
            config,
            wind_speed_m_s=p.get("wind_speed_m_s"),
        )
    if code == "FAILURE_D":
        return generate_battery_depletion_replay(
            config,
            initial_soc_pct=float(p.get("initial_soc_pct", 25.0)),
        )
    if code == "FAILURE_E":
        return generate_payload_overload_replay(
            config,
            overload_payload_kg=p.get("overload_payload_kg"),
        )
    raise FailureScenarioError(f"Unknown failure scenario '{scenario_code}'. Expected FAILURE_A..FAILURE_E.")
