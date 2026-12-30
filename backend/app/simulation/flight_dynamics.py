import math
import numpy as np
from scipy.integrate import solve_ivp

from app.simulation.common import EngineeringTestOutput, GRAVITY_M_S2


def estimate_inertia_tensor(config: dict) -> tuple[float, float, float]:
    """
    Estimate principal moments of inertia [Ixx, Iyy, Izz] in kg*m^2
    from total mass, arm length, and overall dimensions.
    Models central hub (~65% mass) as a cuboid and N rotor pods (~35% mass) at radius arm_length_m.
    """
    general = config.get("general_params") or {}
    mass_kg = float(general["total_mass_kg"])
    arm_len = float(general["arm_length_m"])
    dims = general.get("overall_dimensions_m") or [arm_len * 2.0, arm_len * 2.0, 0.15]

    body_l = min(float(dims[0]), arm_len * 1.2)
    body_w = min(float(dims[1]), arm_len * 1.2)
    body_h = float(dims[2])

    m_body = 0.65 * mass_kg
    m_arms_motors = 0.35 * mass_kg

    ixx_body = (1.0 / 12.0) * m_body * (body_w ** 2 + body_h ** 2)
    iyy_body = (1.0 / 12.0) * m_body * (body_l ** 2 + body_h ** 2)
    izz_body = (1.0 / 12.0) * m_body * (body_l ** 2 + body_w ** 2)

    # 4 or N symmetric pods at angle 45 deg -> average sin^2 = 0.5 for X/Y, 1.0 for Z
    ixx = max(1e-4, ixx_body + 0.5 * m_arms_motors * (arm_len ** 2))
    iyy = max(1e-4, iyy_body + 0.5 * m_arms_motors * (arm_len ** 2))
    izz = max(1e-4, izz_body + 1.0 * m_arms_motors * (arm_len ** 2))
    return ixx, iyy, izz


def simulate_6dof_flight(
    config: dict,
    pid_overrides: dict | None = None,
    motor_failure_index: int | None = None,
    motor_failure_time_s: float = 5.0,
    duration_s: float = 20.0,
) -> dict:
    """
    6-DOF Rigid-Body Multirotor Dynamics Simulation with PID attitude & altitude control.
    Integrates 12 states [x, y, z, vx, vy, vz, phi, theta, psi, p, q, r] via SciPy RK45.
    Supports optional motor failure injection for Phase 7 failure replay!
    """
    general = config.get("general_params") or {}
    motors = config.get("motor_params") or []

    mass_kg = float(general["total_mass_kg"])
    arm_len = float(general["arm_length_m"])
    num_motors = len(motors)
    ixx, iyy, izz = estimate_inertia_tensor(config)

    per_motor_max_n = np.array([float(m["max_thrust_n"]) for m in motors], dtype=float)
    total_max_thrust_n = float(np.sum(per_motor_max_n))
    weight_n = mass_kg * GRAVITY_M_S2

    # Torque-to-thrust ratio from motor max torque if supplied, else documented 0.015 m effective drag arm
    k_tau = float(
        np.mean(
            [
                (float(m["max_torque_nm"]) / float(m["max_thrust_n"]))
                if m.get("max_torque_nm")
                else 0.015
                for m in motors
            ]
        )
    )

    # Symmetric X-configuration motor geometry angles (radians from +X forward axis)
    if num_motors == 4:
        angles = np.array([math.pi / 4, 3 * math.pi / 4, -3 * math.pi / 4, -math.pi / 4])
        spin_dirs = np.array([-1.0, 1.0, -1.0, 1.0])  # alternating CW/CCW reaction yaw
    else:
        angles = np.array([(2.0 * math.pi * i / num_motors) + (math.pi / num_motors) for i in range(num_motors)])
        spin_dirs = np.array([1.0 if i % 2 == 0 else -1.0 for i in range(num_motors)])

    # Mixer matrix B: [T_total, tau_roll, tau_pitch, tau_yaw]^T = B @ thrusts
    # Roll moment (+phi right wing down): -y_i * T_i where y_i = arm_len * sin(angle)
    # Pitch moment (+theta nose up): x_i * T_i where x_i = arm_len * cos(angle)
    b_mat = np.zeros((4, num_motors), dtype=float)
    b_mat[0, :] = 1.0
    b_mat[1, :] = -arm_len * np.sin(angles)
    b_mat[2, :] = arm_len * np.cos(angles)
    b_mat[3, :] = spin_dirs * k_tau
    b_pinv = np.linalg.pinv(b_mat)

    # PID controller gains (auto-scaled to mass & inertia, overridable)
    ov = pid_overrides or {}
    kp_z = float(ov.get("kp_alt", 4.2 * mass_kg))
    ki_z = float(ov.get("ki_alt", 1.1 * mass_kg))
    kd_z = float(ov.get("kd_alt", 3.6 * mass_kg))

    kp_att = float(ov.get("kp_att", 16.0 * ixx))
    kd_att = float(ov.get("kd_att", 5.8 * ixx))
    kp_yaw = float(ov.get("kp_yaw", 6.0 * izz))
    kd_yaw = float(ov.get("kd_yaw", 3.2 * izz))

    def mission_references(t: float) -> tuple[float, float, float, float, float]:
        """Returns (z_ref, roll_ref_rad, pitch_ref_rad, yaw_ref_rad, roll_disturbance_nm)."""
        if motor_failure_index is not None:
            # Hover flight mission for motor-loss replay
            z_ref = min(2.5, 2.5 * (t / 2.0))
            return z_ref, 0.0, 0.0, 0.0, 0.0

        # Standard multi-phase test flight profile
        if t < 3.0:
            z_ref = 2.0 * (t / 3.0)
        elif t < 16.0:
            z_ref = 2.0
        else:
            z_ref = max(0.0, 2.0 * (1.0 - (t - 16.0) / 4.0))

        roll_ref = math.radians(10.0) if 6.0 <= t < 7.5 else 0.0
        pitch_ref = math.radians(-10.0) if 7.5 <= t < 9.0 else 0.0
        yaw_ref = math.radians(30.0) if 9.0 <= t < 16.0 else 0.0
        disturbance_roll = 0.35 * mass_kg * arm_len if 12.2 <= t <= 12.45 else 0.0
        return z_ref, roll_ref, pitch_ref, yaw_ref, disturbance_roll

    # 13th state = integral of altitude error e_z
    def rhs(t: float, state: np.ndarray) -> list[float]:
        x, y, z, vx, vy, vz, phi, theta, psi, p, q, r, iz_err = state
        z_ref, phi_ref, theta_ref, psi_ref, dist_roll = mission_references(t)

        # Clamp attitude states slightly inside +/- 85 deg only to avoid tan(90) singularity; track divergence
        phi_c = float(np.clip(phi, -1.48, 1.48))
        theta_c = float(np.clip(theta, -1.48, 1.48))

        # Altitude & attitude PID
        e_z = z_ref - z
        u_thrust = weight_n + kp_z * e_z + ki_z * np.clip(iz_err, -5.0, 5.0) - kd_z * vz
        u_thrust = float(np.clip(u_thrust, 0.0, total_max_thrust_n))

        tau_x = kp_att * (phi_ref - phi) - kd_att * p
        tau_y = kp_att * (theta_ref - theta) - kd_att * q
        tau_z = kp_yaw * (psi_ref - psi) - kd_yaw * r

        cmd_wrench = np.array([u_thrust, tau_x, tau_y, tau_z], dtype=float)
        motor_cmds = b_pinv @ cmd_wrench
        motor_thrusts = np.clip(motor_cmds, 0.0, per_motor_max_n)

        if motor_failure_index is not None and t >= motor_failure_time_s:
            if 0 <= motor_failure_index < num_motors:
                motor_thrusts[motor_failure_index] = 0.0

        actual_wrench = b_mat @ motor_thrusts
        t_actual = float(actual_wrench[0])
        tx_act = float(actual_wrench[1]) + dist_roll
        ty_act = float(actual_wrench[2])
        tz_act = float(actual_wrench[3])

        # Body-to-inertial thrust vector (Z-up inertial frame)
        c_ph, s_ph = math.cos(phi_c), math.sin(phi_c)
        c_th, s_th = math.cos(theta_c), math.sin(theta_c)
        c_ps, s_ps = math.cos(psi), math.sin(psi)

        fx = t_actual * (c_ps * s_th * c_ph + s_ps * s_ph)
        fy = t_actual * (s_ps * s_th * c_ph - c_ps * s_ph)
        fz = t_actual * (c_th * c_ph) - weight_n

        # Linear drag damping (0.15 N/(m/s))
        ax = (fx - 0.15 * vx) / mass_kg
        ay = (fy - 0.15 * vy) / mass_kg
        az = (fz - 0.15 * vz) / mass_kg

        # Ground contact constraint at z = 0
        if z <= 0.0 and az < 0.0 and vz <= 0.0:
            az = 0.0
            vz = 0.0

        # Euler rigid-body rotational dynamics
        dp = (tx_act - (izz - iyy) * q * r) / ixx
        dq = (ty_act - (ixx - izz) * p * r) / iyy
        dr = (tz_act - (iyy - ixx) * p * q) / izz

        t_th = math.tan(theta_c)
        dphi = p + q * s_ph * t_th + r * c_ph * t_th
        dtheta = q * c_ph - r * s_ph
        dpsi = (q * s_ph + r * c_ph) / max(abs(c_th), 0.15)

        return [vx, vy, vz, ax, ay, az, dphi, dtheta, dpsi, dp, dq, dr, e_z]

    t_eval = np.linspace(0.0, duration_s, int(duration_s / 0.1) + 1)
    y0 = np.zeros(13, dtype=float)

    sol = solve_ivp(
        rhs,
        (0.0, duration_s),
        y0,
        t_eval=t_eval,
        method="RK45",
        max_step=0.05,
    )

    if not sol.success:
        raise RuntimeError(f"6-DOF flight dynamics solver failed: {sol.message}")

    # Reconstruct motor thrust history for telemetry & charts
    z_refs = []
    total_thrust_series = []
    motor_thrusts_series = [[] for _ in range(num_motors)]
    for idx_t, t_val in enumerate(sol.t):
        z_ref, phi_ref, theta_ref, psi_ref, _ = mission_references(float(t_val))
        z_refs.append(round(z_ref, 3))
        z_i = sol.y[2, idx_t]
        vz_i = sol.y[5, idx_t]
        phi_i, theta_i, psi_i = sol.y[6, idx_t], sol.y[7, idx_t], sol.y[8, idx_t]
        p_i, q_i, r_i = sol.y[9, idx_t], sol.y[10, idx_t], sol.y[11, idx_t]
        iz_i = sol.y[12, idx_t]

        u_t = float(np.clip(weight_n + kp_z * (z_ref - z_i) + ki_z * np.clip(iz_i, -5.0, 5.0) - kd_z * vz_i, 0.0, total_max_thrust_n))
        tx = kp_att * (phi_ref - phi_i) - kd_att * p_i
        ty = kp_att * (theta_ref - theta_i) - kd_att * q_i
        tz = kp_yaw * (psi_ref - psi_i) - kd_yaw * r_i
        m_thr = np.clip(b_pinv @ np.array([u_t, tx, ty, tz]), 0.0, per_motor_max_n)
        if motor_failure_index is not None and float(t_val) >= motor_failure_time_s:
            if 0 <= motor_failure_index < num_motors:
                m_thr[motor_failure_index] = 0.0
        total_thrust_series.append(round(float(np.sum(m_thr)), 3))
        for m_idx in range(num_motors):
            motor_thrusts_series[m_idx].append(round(float(m_thr[m_idx]), 3))

    return {
        "ixx": ixx,
        "iyy": iyy,
        "izz": izz,
        "time_s": [round(float(v), 2) for v in sol.t],
        "x_m": [round(float(v), 3) for v in sol.y[0]],
        "y_m": [round(float(v), 3) for v in sol.y[1]],
        "z_m": [round(float(max(0.0, v)), 3) for v in sol.y[2]],
        "target_altitude_m": z_refs,
        "vx_m_s": [round(float(v), 3) for v in sol.y[3]],
        "vy_m_s": [round(float(v), 3) for v in sol.y[4]],
        "vz_m_s": [round(float(v), 3) for v in sol.y[5]],
        "roll_deg": [round(float(math.degrees(v)), 2) for v in sol.y[6]],
        "pitch_deg": [round(float(math.degrees(v)), 2) for v in sol.y[7]],
        "yaw_deg": [round(float(math.degrees(v)), 2) for v in sol.y[8]],
        "total_thrust_n": total_thrust_series,
        "motor_thrusts_n": motor_thrusts_series,
        "pid_gains": {
            "kp_alt": round(kp_z, 3),
            "ki_alt": round(ki_z, 3),
            "kd_alt": round(kd_z, 3),
            "kp_att": round(kp_att, 4),
            "kd_att": round(kd_att, 4),
            "kp_yaw": round(kp_yaw, 4),
            "kd_yaw": round(kd_yaw, 4),
        },
    }


def run_flight_stability_analysis(
    config: dict, pid_overrides: dict | None = None
) -> EngineeringTestOutput:
    """
    TEST 05: Flight Stability & Control Response Analysis.
    Executes a 20-second 6-DOF closed-loop mission covering Takeoff, Hover, Roll/Pitch
    step response, Yaw step, Disturbance recovery, and Controlled Landing.
    """
    general = config.get("general_params") or {}
    motors = config.get("motor_params") or []
    mass_kg = float(general["total_mass_kg"])
    weight_n = mass_kg * GRAVITY_M_S2
    total_max_thrust_n = sum(float(m["max_thrust_n"]) for m in motors)

    if total_max_thrust_n <= weight_n:
        return EngineeringTestOutput(
            test_code="TEST_05",
            test_name="Flight Stability",
            objective="Evaluate 6-DOF closed-loop takeoff, hover, attitude tracking, disturbance recovery, and landing.",
            engineering_model="6-DOF Rigid-Body Multirotor ODE (SciPy RK45) + Cascaded Attitude/Altitude PID",
            status="FAIL",
            severity="CRITICAL",
            numerical_results={
                "max_altitude_reached_m": 0.0,
                "max_attitude_angle_deg": 0.0,
                "altitude_rmse_m": 0.0,
                "landing_touchdown_speed_m_s": 0.0,
            },
            acceptance_criteria={"min_twr_for_takeoff": 1.0, "max_attitude_overshoot_deg": 25.0},
            assumptions=["Total motor thrust does not exceed aircraft weight; takeoff is physically impossible."],
            failure_explanation=f"Total thrust ({total_max_thrust_n:.2f} N) <= weight ({weight_n:.2f} N); drone cannot take off.",
            recommendations=[
                {
                    "problem": "Zero lift-off capability",
                    "affected_component": "Motors / Mass",
                    "suggested_modification": "Increase propulsion thrust or reduce total takeoff mass.",
                    "expected_effect": "Enables positive climb thrust margin.",
                }
            ],
            timeseries_data={
                "time_s": [0.0, 1.0, 2.0],
                "x_m": [0.0, 0.0, 0.0],
                "y_m": [0.0, 0.0, 0.0],
                "z_m": [0.0, 0.0, 0.0],
                "target_altitude_m": [0.0, 0.67, 1.33],
                "roll_deg": [0.0, 0.0, 0.0],
                "pitch_deg": [0.0, 0.0, 0.0],
                "yaw_deg": [0.0, 0.0, 0.0],
                "total_thrust_n": [total_max_thrust_n] * 3,
                "motor_thrusts_n": [[float(m["max_thrust_n"])] * 3 for m in motors],
            },
        )

    sim = simulate_6dof_flight(config, pid_overrides=pid_overrides, duration_s=20.0)

    z_arr = np.array(sim["z_m"])
    z_ref_arr = np.array(sim["target_altitude_m"])
    roll_arr = np.array(sim["roll_deg"])
    pitch_arr = np.array(sim["pitch_deg"])
    vz_arr = np.array(sim["vz_m_s"])

    max_alt = float(np.max(z_arr))
    alt_rmse = float(np.sqrt(np.mean((z_arr - z_ref_arr) ** 2)))
    max_roll = float(np.max(np.abs(roll_arr)))
    max_pitch = float(np.max(np.abs(pitch_arr)))
    max_att = max(max_roll, max_pitch)
    final_alt = float(z_arr[-1])
    touchdown_vz = float(abs(vz_arr[-1]))

    # Disturbance recovery check (between t=13.5s and t=15.5s, index 135..155)
    recovery_roll_max = float(np.max(np.abs(roll_arr[140:160]))) if len(roll_arr) > 160 else max_roll

    status = "PASS"
    severity = "NONE"
    reasons: list[str] = []
    recommendations: list[dict] = []

    if max_att > 45.0 or alt_rmse > 0.75 or max_alt < 1.0:
        status = "FAIL"
        severity = "HIGH"
        reasons.append(
            f"Unstable or poorly damped flight response: max attitude {max_att:.1f}°, altitude RMSE {alt_rmse:.2f} m, max altitude {max_alt:.2f} m."
        )
    elif recovery_roll_max > 5.0 or final_alt > 0.35 or touchdown_vz > 1.2:
        status = "WARNING"
        severity = "MEDIUM"
        reasons.append(
            f"Slow disturbance recovery or rough landing (settled roll {recovery_roll_max:.1f}°, final alt {final_alt:.2f} m, touchdown |Vz| {touchdown_vz:.2f} m/s)."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "Sub-optimal closed-loop stability or control authority",
                "affected_component": "Flight Controller PID / Propulsion Margin",
                "suggested_modification": "Tune attitude/altitude PID gains or increase motor thrust-to-weight ratio.",
                "expected_effect": "Reduces attitude overshoot and speeds disturbance settling.",
            }
        )

    return EngineeringTestOutput(
        test_code="TEST_05",
        test_name="Flight Stability",
        objective="Evaluate 6-DOF closed-loop takeoff, hover, roll/pitch/yaw tracking, disturbance recovery, and landing.",
        engineering_model="6-DOF Rigid-Body Multirotor ODE (SciPy RK45) + Cascaded Attitude/Altitude PID",
        status=status,
        severity=severity,
        numerical_results={
            "estimated_ixx_kg_m2": round(sim["ixx"], 5),
            "estimated_iyy_kg_m2": round(sim["iyy"], 5),
            "estimated_izz_kg_m2": round(sim["izz"], 5),
            "max_altitude_reached_m": round(max_alt, 3),
            "altitude_rmse_m": round(alt_rmse, 3),
            "max_roll_deg": round(max_roll, 2),
            "max_pitch_deg": round(max_pitch, 2),
            "post_disturbance_roll_deg": round(recovery_roll_max, 2),
            "final_altitude_m": round(final_alt, 3),
            "landing_touchdown_speed_m_s": round(touchdown_vz, 3),
            "pid_gains": sim["pid_gains"],
        },
        acceptance_criteria={
            "max_attitude_angle_deg": 45.0,
            "max_altitude_rmse_m": 0.75,
            "max_post_disturbance_roll_deg": 5.0,
            "max_touchdown_speed_m_s": 1.2,
        },
        assumptions=[
            "Inertia tensor [Ixx, Iyy, Izz] estimated from 65% central body mass and 35% rotor-arm pod mass at arm_length_m.",
            "Symmetric rotor layout assumed with linear aerodynamic damping (0.15 N/(m/s)).",
            "Mission profile: Takeoff (0-3s), Hover (3-6s), +10° Roll (6-7.5s), -10° Pitch (7.5-9s), +30° Yaw (9-16s), Roll Torque Pulse (12.2-12.45s), Landing (16-20s).",
        ],
        failure_explanation=" ".join(reasons) if reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "time_s": sim["time_s"],
            "x_m": sim["x_m"],
            "y_m": sim["y_m"],
            "z_m": sim["z_m"],
            "target_altitude_m": sim["target_altitude_m"],
            "vx_m_s": sim["vx_m_s"],
            "vy_m_s": sim["vy_m_s"],
            "vz_m_s": sim["vz_m_s"],
            "roll_deg": sim["roll_deg"],
            "pitch_deg": sim["pitch_deg"],
            "yaw_deg": sim["yaw_deg"],
            "total_thrust_n": sim["total_thrust_n"],
            "motor_thrusts_n": sim["motor_thrusts_n"],
        },
    )
