from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import DroneConfiguration, SimulationRun, TestResult
from app.services.validation_service import validate_drone_configuration
from app.simulation.battery import run_battery_analysis
from app.simulation.payload import run_payload_analysis
from app.simulation.structural import run_structural_analysis
from app.simulation.thrust import run_thrust_analysis


def generate_recommendations_for_run(sim_run: SimulationRun) -> list[dict]:
    """
    Deterministic, rule-based engineering advisor grounded strictly in actual simulation outputs.
    Never invents metrics or overrides safety-critical test criteria.
    """
    items: list[dict] = []
    by_code: dict[str, TestResult] = {tr.test_code: tr for tr in sim_run.test_results}

    # TEST_01: Structural Strength
    t1 = by_code.get("TEST_01")
    if t1 and t1.status in ("FAIL", "WARNING"):
        n = t1.numerical_results or {}
        max_stress = float(n.get("max_stress_mpa") or 0.0)
        allow_stress = float(n.get("allowable_stress_mpa") or 0.0)
        max_def = float(n.get("max_deformation_mm") or 0.0)
        allow_def = float(n.get("allowable_deformation_mm") or 0.0)
        sf_act = float(n.get("achieved_safety_factor") or 0.0)
        sf_req = float(n.get("required_safety_factor") or 1.5)

        items.append(
            {
                "test_code": "TEST_01",
                "severity": t1.severity,
                "identified_problem": (
                    "Excessive structural bending stress or tip deflection"
                    if t1.status == "FAIL"
                    else "Reduced structural safety margin"
                ),
                "root_cause": (
                    f"Peak root bending stress ({max_stress:.2f} MPa) and/or tip deflection ({max_def:.2f} mm) "
                    f"encroach on allowable limits ({allow_stress:.2f} MPa, {allow_def:.2f} mm) under peak thrust/dynamic loading."
                ),
                "affected_component": "Frame / Rotor Arms",
                "supporting_numerical_result": (
                    f"Achieved SF={sf_act:.2f} vs required SF={sf_req:.2f}; "
                    f"Max Stress={max_stress:.2f} MPa (limit {allow_stress:.2f} MPa); "
                    f"Tip Deflection={max_def:.2f} mm (limit {allow_def:.2f} mm)."
                ),
                "suggested_modification": (
                    "Increase arm outer diameter or wall thickness, shorten arm span, or select a material with higher yield strength and Young's modulus."
                ),
                "expected_effect": (
                    "Increasing hollow tube outer diameter by ~20% raises bending section modulus by ~73%, reducing root bending stress and deflection."
                ),
                "limitations_and_assumptions": (
                    "Based on 1D/3D Euler-Bernoulli cantilever beam FEM with Kt=1.25 root stress concentration; isotropic properties assumed if anisotropic laminate ply layup is not modeled."
                ),
            }
        )

    # TEST_02: Motor and Thrust Capacity
    t2 = by_code.get("TEST_02")
    if t2 and t2.status in ("FAIL", "WARNING"):
        n = t2.numerical_results or {}
        cont_twr = float(n.get("continuous_twr") or 0.0)
        peak_twr = float(n.get("peak_twr") or 0.0)
        weight_n = float(n.get("drone_weight_n") or 0.0)
        cont_thrust_n = float(n.get("total_continuous_thrust_n") or 0.0)
        target_cont_n = weight_n * 1.60
        deficit_n = max(0.0, target_cont_n - cont_thrust_n)
        mass_reduction_kg = max(0.0, (weight_n - (cont_thrust_n / 1.60)) / 9.80665)

        items.append(
            {
                "test_code": "TEST_02",
                "severity": t2.severity,
                "identified_problem": (
                    "Insufficient propulsion thrust margin"
                    if t2.status == "FAIL"
                    else "Marginal continuous thrust-to-weight ratio"
                ),
                "root_cause": (
                    f"80%-derated continuous thrust ({cont_thrust_n:.2f} N) provides continuous TWR={cont_twr:.2f} "
                    f"(peak TWR={peak_twr:.2f}), below the recommended continuous TWR ≥ 1.60 for agile recovery."
                ),
                "affected_component": "Motors / Propellers / Airframe Mass",
                "supporting_numerical_result": (
                    f"Continuous TWR={cont_twr:.2f}, Drone Weight={weight_n:.2f} N, "
                    f"Continuous Thrust={cont_thrust_n:.2f} N (deficit to 1.60 TWR: {deficit_n:.2f} N)."
                ),
                "suggested_modification": (
                    f"Upgrade motors/propellers to add ≥ {deficit_n:.1f} N total continuous thrust "
                    f"(or ≥ {deficit_n / 0.8:.1f} N peak thrust), or reduce total takeoff mass by ~{mass_reduction_kg:.2f} kg."
                ),
                "expected_effect": (
                    "Restores continuous TWR ≥ 1.60, lowering hover throttle and improving wind/attitude control authority."
                ),
                "limitations_and_assumptions": (
                    "Assumes 80% continuous thermal derating of static peak thrust and ISA air density at configured operating altitude."
                ),
            }
        )

    # TEST_03: Battery Endurance
    t3 = by_code.get("TEST_03")
    if t3 and t3.status in ("FAIL", "WARNING"):
        n = t3.numerical_results or {}
        est_min = float(n.get("theoretical_endurance_min") or 0.0)
        tgt_min = float(n.get("target_duration_min") or 0.0)
        hover_a = float(n.get("hover_current_a") or 0.0)
        max_a = float(n.get("max_continuous_current_a") or 0.0)
        usable_wh = float(n.get("usable_energy_wh") or 0.0)
        hover_w = float(n.get("estimated_hover_power_w") or 0.0)
        needed_wh = (hover_w * (tgt_min * 1.15 / 60.0)) / 0.80

        items.append(
            {
                "test_code": "TEST_03",
                "severity": t3.severity,
                "identified_problem": (
                    "Short theoretical endurance or battery C-rate exceedance"
                    if t3.status == "FAIL"
                    else "Narrow battery endurance reserve margin"
                ),
                "root_cause": (
                    f"Estimated hover draw ({hover_w:.1f} W / {hover_a:.1f} A) yields {est_min:.1f} min theoretical endurance "
                    f"with 20% reserve vs {tgt_min:.1f} min mission target (max continuous discharge {max_a:.1f} A)."
                ),
                "affected_component": "Battery Pack / Propulsion Efficiency",
                "supporting_numerical_result": (
                    f"Theoretical Endurance={est_min:.1f} min vs Target={tgt_min:.1f} min; "
                    f"Usable Energy={usable_wh:.1f} Wh; Hover Current={hover_a:.1f} A (limit {max_a:.1f} A)."
                ),
                "suggested_modification": (
                    f"Increase pack energy toward ~{needed_wh:.0f} Wh gross (higher mAh or cell count if voltage-compatible) "
                    f"and verify C-rating supports > {hover_a * 1.5:.1f} A peak draw, watching added battery mass."
                ),
                "expected_effect": (
                    "Extends usable flight time above 1.15× target duration while keeping terminal voltage above minimum cutoff."
                ),
                "limitations_and_assumptions": (
                    "Theoretical hover-power estimate only (20% reserve); forward flight, aggressive maneuvers, cold temperatures, and cell aging reduce real-world endurance."
                ),
            }
        )

    # TEST_04: Wind Resistance
    t4 = by_code.get("TEST_04")
    if t4 and t4.status in ("FAIL", "WARNING"):
        n = t4.numerical_results or {}
        max_wind = float(n.get("max_sustainable_wind_m_s") or 0.0)
        cfg_wind = float(n.get("configured_wind_limit_m_s") or 0.0)
        drift_m = float(n.get("max_position_deviation_m") or 0.0)
        tilt_deg = float(n.get("max_gust_tilt_deg") or 0.0)

        items.append(
            {
                "test_code": "TEST_04",
                "severity": t4.severity,
                "identified_problem": "Wind gust drift or attitude saturation",
                "root_cause": (
                    f"Under {cfg_wind:.1f} m/s steady wind with 1.4× gust, aerodynamic drag forces require {tilt_deg:.1f}° tilt "
                    f"and produce {drift_m:.2f} m peak position deviation."
                ),
                "affected_component": "Airframe Drag Profile / Propulsion / Position Controller",
                "supporting_numerical_result": (
                    f"Max Deviation={drift_m:.2f} m, Max Gust Tilt={tilt_deg:.1f}°, "
                    f"Estimated Max Sustainable Wind={max_wind:.1f} m/s vs Limit={cfg_wind:.1f} m/s."
                ),
                "suggested_modification": (
                    f"Restrict operating wind limit below {max_wind:.1f} m/s, streamline frontal fuselage area, or increase thrust-to-weight ratio for steeper wind-penetration tilt."
                ),
                "expected_effect": (
                    "Keeps position drift < 1.0 m and prevents thrust saturation during gusts."
                ),
                "limitations_and_assumptions": (
                    "Uses documented bluff-body drag estimate (Cd=1.10, 45% bounding-box solidity); validate Cd via wind-tunnel or CFD testing for streamlined enclosures."
                ),
            }
        )

    # TEST_05: Flight Stability
    t5 = by_code.get("TEST_05")
    if t5 and t5.status in ("FAIL", "WARNING"):
        n = t5.numerical_results or {}
        alt_rmse = float(n.get("altitude_rmse_m") or 0.0)
        max_roll = float(n.get("max_roll_deg") or 0.0)
        max_pitch = float(n.get("max_pitch_deg") or 0.0)

        items.append(
            {
                "test_code": "TEST_05",
                "severity": t5.severity,
                "identified_problem": "Closed-loop flight tracking or disturbance settling degradation",
                "root_cause": (
                    f"6-DOF closed-loop simulation recorded altitude RMSE={alt_rmse:.3f} m and peak roll/pitch={max(max_roll, max_pitch):.1f}°."
                ),
                "affected_component": "Flight Controller PID / Rotor Control Authority",
                "supporting_numerical_result": (
                    f"Altitude RMSE={alt_rmse:.3f} m, Max Roll={max_roll:.1f}°, Max Pitch={max_pitch:.1f}°."
                ),
                "suggested_modification": (
                    "Re-tune attitude rate damping (Kd_att) and altitude integral/derivative gains, and verify center-of-gravity alignment."
                ),
                "expected_effect": (
                    "Improves disturbance settling time and reduces attitude overshoot."
                ),
                "limitations_and_assumptions": (
                    "Rigid-body symmetric rotor model with estimated inertia tensor; excludes motor ESC lag, airframe vibration, and sensor noise."
                ),
            }
        )

    # TEST_06: Payload Capacity
    t6 = by_code.get("TEST_06")
    if t6 and t6.status in ("FAIL", "WARNING"):
        n = t6.numerical_results or {}
        intended = float(n.get("intended_payload_kg") or 0.0)
        max_feas = float(n.get("max_feasible_payload_kg") or 0.0)
        bat_imp = float(n.get("estimated_battery_impact_pct") or 0.0)

        items.append(
            {
                "test_code": "TEST_06",
                "severity": t6.severity,
                "identified_problem": "Payload exceeds safe propulsion or operating envelope",
                "root_cause": (
                    f"Configured payload ({intended:.2f} kg) leaves insufficient continuous thrust margin (max feasible payload at 1.25 continuous TWR ≈ {max_feas:.2f} kg)."
                ),
                "affected_component": "Payload Integration / Propulsion",
                "supporting_numerical_result": (
                    f"Intended Payload={intended:.2f} kg, Max Feasible Payload={max_feas:.2f} kg, "
                    f"Endurance Impact=-{bat_imp:.1f}%."
                ),
                "suggested_modification": (
                    f"Reduce payload mass to ≤ {max_feas:.2f} kg or increase propulsion thrust capacity."
                ),
                "expected_effect": (
                    "Restores hover control margin and reduces structural/battery overload."
                ),
                "limitations_and_assumptions": (
                    "Assumes payload is mounted near center of gravity; off-axis mounting creates asymmetric motor loading."
                ),
            }
        )

    if not items and sim_run.total_tests > 0:
        items.append(
            {
                "test_code": "ALL",
                "severity": "INFO",
                "identified_problem": "No numerical failures or warnings detected in executed suite",
                "root_cause": "All executed engineering models satisfied configured acceptance thresholds.",
                "affected_component": "Complete UAV Configuration",
                "supporting_numerical_result": f"{sim_run.passed_tests}/{sim_run.total_tests} tests passed.",
                "suggested_modification": (
                    "Proceed to experimental bench thrust testing, battery discharge verification, and tethered hover trials before untethered flight."
                ),
                "expected_effect": "Validates simplified simulation assumptions against physical hardware measurements.",
                "limitations_and_assumptions": (
                    "Simulated PASS results are numerical pre-screening only and do not certify real-world airworthiness or flight safety."
                ),
            }
        )

    return items


def compare_project_configurations(db: Session, project_id: str) -> dict:
    """
    Compare all saved DroneConfigurations for a project across key engineering metrics.
    Uses latest persisted SimulationRun per config when available, or evaluates ready
    analytical solvers (thrust, battery, structural, payload) in memory without mutating user configs.
    """
    configs = db.scalars(
        select(DroneConfiguration)
        .where(DroneConfiguration.project_id == project_id)
        .order_by(DroneConfiguration.created_at.asc())
    ).all()

    runs = db.scalars(
        select(SimulationRun)
        .where(SimulationRun.project_id == project_id)
        .options(selectinload(SimulationRun.test_results))
        .order_by(SimulationRun.created_at.desc())
    ).all()

    latest_run_by_cfg: dict[str, SimulationRun] = {}
    for r in runs:
        if r.configuration_id and r.configuration_id not in latest_run_by_cfg:
            latest_run_by_cfg[r.configuration_id] = r

    rows: list[dict] = []
    for cfg in configs:
        gen = cfg.general_params or {}
        motors = cfg.motor_params or []
        bat = cfg.battery_params or {}
        flight = cfg.flight_params or {}

        total_mass = gen.get("total_mass_kg")
        intended_payload = gen.get("intended_payload_kg")
        max_thrust = sum(float(m["max_thrust_n"]) for m in motors if m.get("max_thrust_n") is not None) if motors else None
        cap_mah = bat.get("capacity_mah")

        twr = (
            round(max_thrust / (float(total_mass) * 9.80665), 3)
            if (max_thrust is not None and total_mass)
            else None
        )

        # Pull metrics from persisted run if present; else run ready phase-4 checks in memory
        run = latest_run_by_cfg.get(cfg.id)
        endurance_min = None
        safety_factor = None
        payload_margin_kg = None
        failed_tests: int | None = None
        source = "untested"

        if run:
            source = "simulation_run"
            failed_tests = run.failed_tests
            by_code = {t.test_code: t for t in run.test_results}
            if by_code.get("TEST_03") and by_code["TEST_03"].numerical_results:
                endurance_min = by_code["TEST_03"].numerical_results.get("theoretical_endurance_min")
            if by_code.get("TEST_01") and by_code["TEST_01"].numerical_results:
                safety_factor = by_code["TEST_01"].numerical_results.get("achieved_safety_factor")
            if by_code.get("TEST_06") and by_code["TEST_06"].numerical_results:
                max_feas = by_code["TEST_06"].numerical_results.get("max_feasible_payload_kg")
                if max_feas is not None and intended_payload is not None:
                    payload_margin_kg = round(float(max_feas) - float(intended_payload), 3)
        else:
            report = validate_drone_configuration(
                cfg.general_params,
                cfg.structural_params,
                cfg.motor_params,
                cfg.propeller_params,
                cfg.battery_params,
                cfg.flight_params,
            )
            if not report.errors:
                ready_map = {t.test_code: t.ready for t in report.test_readiness}
                cfg_dict = {
                    "general_params": gen,
                    "structural_params": cfg.structural_params,
                    "motor_params": motors,
                    "propeller_params": cfg.propeller_params,
                    "battery_params": bat,
                    "flight_params": flight,
                }
                fail_cnt = 0
                ran_any = False
                if ready_map.get("TEST_01"):
                    res1 = run_structural_analysis(cfg_dict)
                    safety_factor = res1.numerical_results.get("achieved_safety_factor")
                    fail_cnt += 1 if res1.status == "FAIL" else 0
                    ran_any = True
                if ready_map.get("TEST_02"):
                    res2 = run_thrust_analysis(cfg_dict)
                    fail_cnt += 1 if res2.status == "FAIL" else 0
                    ran_any = True
                if ready_map.get("TEST_03"):
                    res3 = run_battery_analysis(cfg_dict)
                    endurance_min = res3.numerical_results.get("theoretical_endurance_min")
                    fail_cnt += 1 if res3.status == "FAIL" else 0
                    ran_any = True
                if ready_map.get("TEST_06"):
                    res6 = run_payload_analysis(cfg_dict)
                    max_feas = res6.numerical_results.get("max_feasible_payload_kg")
                    if max_feas is not None and intended_payload is not None:
                        payload_margin_kg = round(float(max_feas) - float(intended_payload), 3)
                    fail_cnt += 1 if res6.status == "FAIL" else 0
                    ran_any = True
                if ran_any:
                    failed_tests = fail_cnt
                    source = "analytical_preview"

        rows.append(
            {
                "configuration_id": cfg.id,
                "name": cfg.name,
                "is_active": cfg.is_active,
                "is_validated": cfg.is_validated,
                "metric_source": source,
                "total_weight_kg": round(float(total_mass), 3) if total_mass is not None else None,
                "max_thrust_n": round(float(max_thrust), 2) if max_thrust is not None else None,
                "thrust_to_weight_ratio": twr,
                "battery_capacity_mah": round(float(cap_mah), 0) if cap_mah is not None else None,
                "estimated_endurance_min": endurance_min,
                "structural_safety_factor": safety_factor,
                "payload_margin_kg": payload_margin_kg,
                "failed_tests": failed_tests,
            }
        )

    # Compute deltas relative to first configuration (baseline)
    baseline = rows[0] if rows else None
    for row in rows:
        if not baseline or row["configuration_id"] == baseline["configuration_id"]:
            row["deltas_vs_baseline"] = {}
            continue
        deltas: dict[str, float | int | None] = {}
        for key in [
            "total_weight_kg",
            "max_thrust_n",
            "thrust_to_weight_ratio",
            "battery_capacity_mah",
            "estimated_endurance_min",
            "structural_safety_factor",
            "payload_margin_kg",
            "failed_tests",
        ]:
            cur = row.get(key)
            base = baseline.get(key)
            deltas[key] = round(cur - base, 3) if (cur is not None and base is not None) else None
        row["deltas_vs_baseline"] = deltas

    return {
        "baseline_configuration_id": baseline["configuration_id"] if baseline else None,
        "configurations": rows,
    }
