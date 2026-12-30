import math
import shutil
import numpy as np
from scipy.linalg import solve

from app.simulation.common import EngineeringTestOutput, GRAVITY_M_S2


def _section_properties(
    section_type: str,
    outer_dim_m: float,
    wall_thickness_m: float | None,
) -> tuple[float, float, float]:
    """
    Compute (cross_section_area_m2, second_moment_of_area_I_m4, outer_fiber_c_m).
    """
    if section_type == "solid_rect":
        b = outer_dim_m
        area = b * b
        inertia = (b ** 4) / 12.0
        c = b / 2.0
        return area, inertia, c

    t = wall_thickness_m if wall_thickness_m is not None else outer_dim_m * 0.1
    t = min(max(t, 1e-5), outer_dim_m * 0.45)

    if section_type == "hollow_rect":
        b_out = outer_dim_m
        b_in = max(b_out - 2.0 * t, 1e-5)
        area = (b_out ** 2) - (b_in ** 2)
        inertia = ((b_out ** 4) - (b_in ** 4)) / 12.0
        c = b_out / 2.0
        return area, inertia, c

    # hollow_tube default
    r_out = outer_dim_m / 2.0
    r_in = max(r_out - t, 1e-5)
    area = math.pi * (r_out ** 2 - r_in ** 2)
    inertia = (math.pi / 4.0) * (r_out ** 4 - r_in ** 4)
    return area, inertia, r_out


def solve_cantilever_arm_fem(
    arm_length_m: float,
    youngs_modulus_pa: float,
    moment_of_inertia_m4: float,
    tip_load_n: float,
    distributed_load_n_per_m: float,
    n_elements: int = 20,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    1D Euler-Bernoulli Finite Element Method (FEM) cantilever arm solver.
    Returns (node_x_m, nodal_deflection_m, nodal_bending_moment_nm).
    Root node (x = 0) is clamped (w = 0, theta = 0).
    """
    n_nodes = n_elements + 1
    le = arm_length_m / n_elements
    n_dof = 2 * n_nodes
    k_global = np.zeros((n_dof, n_dof), dtype=float)
    f_global = np.zeros(n_dof, dtype=float)

    ei = youngs_modulus_pa * moment_of_inertia_m4
    k_local = (ei / (le ** 3)) * np.array(
        [
            [12.0, 6.0 * le, -12.0, 6.0 * le],
            [6.0 * le, 4.0 * le * le, -6.0 * le, 2.0 * le * le],
            [-12.0, -6.0 * le, 12.0, -6.0 * le],
            [6.0 * le, 2.0 * le * le, -6.0 * le, 4.0 * le * le],
        ],
        dtype=float,
    )
    f_dist_local = (distributed_load_n_per_m * le / 2.0) * np.array(
        [1.0, le / 6.0, 1.0, -le / 6.0], dtype=float
    )

    for elem in range(n_elements):
        idx = [2 * elem, 2 * elem + 1, 2 * elem + 2, 2 * elem + 3]
        for r in range(4):
            f_global[idx[r]] += f_dist_local[r]
            for c_idx in range(4):
                k_global[idx[r], idx[c_idx]] += k_local[r, c_idx]

    # Tip transverse point force at last node
    f_global[2 * (n_nodes - 1)] += tip_load_n

    # Apply clamped root boundary condition (DOF 0 and DOF 1 fixed)
    free_dofs = np.arange(2, n_dof)
    u_free = solve(k_global[np.ix_(free_dofs, free_dofs)], f_global[free_dofs])
    u_full = np.zeros(n_dof, dtype=float)
    u_full[free_dofs] = u_free

    x_nodes = np.linspace(0.0, arm_length_m, n_nodes)
    deflections = u_full[0::2]

    # Compute exact bending moment M(x) at each node from element curvature/statics
    moments = np.zeros(n_nodes, dtype=float)
    for i, x in enumerate(x_nodes):
        rem = arm_length_m - x
        moments[i] = tip_load_n * rem + 0.5 * distributed_load_n_per_m * (rem ** 2)

    return x_nodes, deflections, moments


def solve_3d_space_frame_arms(
    arm_length_m: float,
    num_arms: int,
    youngs_modulus_pa: float,
    moment_of_inertia_m4: float,
    c_m: float,
    per_arm_tip_loads_n: list[float],
    distributed_load_n_per_m: float,
    kt_stress_concentration: float = 1.25,
    n_elements: int = 12,
) -> list[dict]:
    """
    Solve a multi-arm 3D radial UAV frame by discretizing each arm in the XZ plane
    (Y-up world coordinates matching Three.js) using the Euler-Bernoulli FEM solver.
    Returns per-arm nodal coordinates, 3D deflections, and bending stress (MPa).
    """
    arms_data: list[dict] = []
    default_labels_4 = ["Front-left arm", "Front-right arm", "Rear-left arm", "Rear-right arm"]
    angles_4 = [3 * math.pi / 4, math.pi / 4, -3 * math.pi / 4, -math.pi / 4]

    for idx in range(num_arms):
        angle = angles_4[idx] if num_arms == 4 else (2.0 * math.pi * idx / num_arms + math.pi / num_arms)
        label = default_labels_4[idx] if num_arms == 4 else f"Arm {idx + 1}"
        tip_load = per_arm_tip_loads_n[idx] if idx < len(per_arm_tip_loads_n) else per_arm_tip_loads_n[0]

        x_local, deflections, moments = solve_cantilever_arm_fem(
            arm_length_m=arm_length_m,
            youngs_modulus_pa=youngs_modulus_pa,
            moment_of_inertia_m4=moment_of_inertia_m4,
            tip_load_n=tip_load,
            distributed_load_n_per_m=distributed_load_n_per_m,
            n_elements=n_elements,
        )
        stress_mpa = (np.abs(moments) * (c_m / moment_of_inertia_m4) * kt_stress_concentration) / 1e6

        dir_x = math.cos(angle)
        dir_z = math.sin(angle)
        nodes = []
        for x_s, d_y, s_mpa in zip(x_local, deflections, stress_mpa):
            nodes.append(
                {
                    "x_m": round(float(x_s * dir_x), 5),
                    "y_m": 0.0,
                    "z_m": round(float(x_s * dir_z), 5),
                    "deflection_y_m": round(float(d_y), 6),
                    "stress_mpa": round(float(s_mpa), 3),
                }
            )
        arms_data.append(
            {
                "arm_index": idx,
                "label": label,
                "angle_rad": round(angle, 4),
                "tip_load_n": round(float(tip_load), 3),
                "max_stress_mpa": round(float(np.max(stress_mpa)), 3),
                "max_deflection_mm": round(float(np.max(np.abs(deflections)) * 1000.0), 4),
                "nodes": nodes,
            }
        )
    return arms_data


def generate_calculix_inp(config: dict) -> str:
    """
    Generate an exportable CalculiX (.inp) B31 beam finite-element input deck
    for the configured UAV arm geometry and material properties.
    """
    general = config.get("general_params") or {}
    structural = config.get("structural_params") or {}
    motors = config.get("motor_params") or []

    arm_len = float(general["arm_length_m"])
    total_mass_kg = float(general["total_mass_kg"])
    num_arms = max(1, len(motors) or int(general.get("number_of_motors") or 4))
    youngs_pa = float(structural["youngs_modulus_pa"])
    nu = float(structural["poissons_ratio"])
    density = float(structural["density_kg_m3"])
    outer_d = float(structural["arm_outer_diameter_m"])

    tip_load = max(float(m["max_thrust_n"]) for m in motors) if motors else (total_mass_kg * GRAVITY_M_S2 * 2.5 / num_arms)
    n_elems = 10
    lines = [
        "** AeroSim CalculiX Beam Model Deck (SI Units: m, kg, s, N, Pa)",
        "*HEADING",
        f"AeroSim UAV Arm Structural Check ({structural.get('frame_material', 'Unknown')})",
        "*NODE, NSET=ARM_NODES",
    ]
    for i in range(n_elems + 1):
        x = (arm_len * i) / n_elems
        lines.append(f"{i + 1}, {x:.6f}, 0.0, 0.0")
    lines.append("*ELEMENT, TYPE=B31, ELSET=ARM_ELEMS")
    for i in range(1, n_elems + 1):
        lines.append(f"{i}, {i}, {i + 1}")
    lines.extend(
        [
            f"*BEAM SECTION, ELSET=ARM_ELEMS, MATERIAL=FRAME_MAT, SECTION=RECT",
            f"{outer_d:.6f}, {outer_d:.6f}",
            "0.0, 0.0, 1.0",
            "*MATERIAL, NAME=FRAME_MAT",
            "*ELASTIC",
            f"{youngs_pa:.4e}, {nu:.3f}",
            "*DENSITY",
            f"{density:.2f}",
            "*BOUNDARY",
            "1, 1, 6",
            "*STEP",
            "*STATIC",
            "*CLOAD",
            f"{n_elems + 1}, 2, {tip_load:.3f}",
            "*NODE FILE",
            "U",
            "*EL FILE",
            "S",
            "*END STEP",
        ]
    )
    return "\n".join(lines) + "\n"


def run_structural_analysis(config: dict) -> EngineeringTestOutput:
    """
    TEST 01: Structural Strength Analysis.
    Uses a SciPy Euler-Bernoulli Beam FEM solver on the drone arm cross-section
    (notes CalculiX ccx status explicitly without claiming 3D solid FEA if absent).
    """
    general = config.get("general_params") or {}
    structural = config.get("structural_params") or {}
    motors = config.get("motor_params") or []

    total_mass_kg = float(general["total_mass_kg"])
    arm_length_m = float(general["arm_length_m"])
    num_motors = max(1, len(motors) or int(general.get("number_of_motors") or 4))

    material_name = str(structural["frame_material"])
    is_anisotropic = bool(structural.get("is_anisotropic", False))
    density = float(structural["density_kg_m3"])
    youngs_pa = float(structural["youngs_modulus_pa"])
    yield_pa = float(structural["yield_strength_pa"])
    uts_pa = float(structural.get("ultimate_tensile_strength_pa") or yield_pa)
    allowable_deflection_m = float(structural["allowable_deformation_m"])
    sf_req = float(structural["safety_factor_requirement"])

    section_type = str(structural.get("arm_cross_section_type") or "hollow_tube")
    outer_dim_m = float(structural["arm_outer_diameter_m"])
    wall_t = structural.get("arm_wall_thickness_m")
    wall_t_m = float(wall_t) if wall_t is not None else None

    area_m2, inertia_m4, c_m = _section_properties(section_type, outer_dim_m, wall_t_m)
    arm_linear_mass_kg_m = area_m2 * density

    # Evaluate worst-case peak upward thrust load at arm tip (max motor thrust + 2.5g dynamic load factor)
    max_motor_thrust = max(float(m["max_thrust_n"]) for m in motors) if motors else (total_mass_kg * GRAVITY_M_S2 * 2.5 / num_motors)
    hover_tip_load_n = (total_mass_kg * GRAVITY_M_S2) / num_motors
    peak_dynamic_factor = 2.5
    design_tip_load_n = max(max_motor_thrust, hover_tip_load_n * peak_dynamic_factor)
    distributed_self_weight_n_m = -arm_linear_mass_kg_m * GRAVITY_M_S2

    # Stress concentration factor at clamped motor/hub mount fillet
    kt_stress_concentration = 1.25

    x_nodes, deflections_m, moments_nm = solve_cantilever_arm_fem(
        arm_length_m=arm_length_m,
        youngs_modulus_pa=youngs_pa,
        moment_of_inertia_m4=inertia_m4,
        tip_load_n=design_tip_load_n,
        distributed_load_n_per_m=distributed_self_weight_n_m,
        n_elements=20,
    )

    nodal_stress_pa = np.abs(moments_nm) * (c_m / inertia_m4) * kt_stress_concentration
    max_stress_pa = float(np.max(nodal_stress_pa))
    max_deformation_m = float(np.max(np.abs(deflections_m)))

    # Solve 3D radial multi-arm displacement & stress field (with subtle CG offset load weighting)
    cg = general.get("center_of_gravity_m") or [0.0, 0.0, 0.0]
    cg_offset = math.hypot(float(cg[0]), float(cg[1]))
    cg_asym = min(0.25, cg_offset / max(arm_length_m, 0.05))
    per_arm_loads = [
        design_tip_load_n * (1.0 + cg_asym if i == 0 else (1.0 - cg_asym * 0.25))
        for i in range(num_motors)
    ]
    arms_3d_field = solve_3d_space_frame_arms(
        arm_length_m=arm_length_m,
        num_arms=num_motors,
        youngs_modulus_pa=youngs_pa,
        moment_of_inertia_m4=inertia_m4,
        c_m=c_m,
        per_arm_tip_loads_n=per_arm_loads,
        distributed_load_n_per_m=distributed_self_weight_n_m,
        kt_stress_concentration=kt_stress_concentration,
        n_elements=12,
    )
    critical_arm = max(arms_3d_field, key=lambda a: a["max_stress_mpa"])
    max_stress_pa = max(max_stress_pa, float(critical_arm["max_stress_mpa"]) * 1e6)
    max_deformation_m = max(max_deformation_m, float(critical_arm["max_deflection_mm"]) / 1000.0)

    allowable_stress_pa = yield_pa / sf_req
    achieved_safety_factor = yield_pa / max_stress_pa if max_stress_pa > 0 else float("inf")

    # Progressive load ramp time-series (0g -> 3.0g equivalent or peak load) for failure replay
    ramp_steps = 31
    t_ramp = np.linspace(0.0, 3.0, ramp_steps)
    load_scale_series = np.linspace(0.0, 1.35, ramp_steps)
    ramp_stress_mpa: list[float] = []
    ramp_deflection_mm: list[float] = []
    fracture_time_s: float | None = None

    for t_val, scale in zip(t_ramp, load_scale_series):
        s_mpa = (max_stress_pa * scale) / 1e6
        d_mm = (max_deformation_m * scale) * 1000.0
        ramp_stress_mpa.append(round(float(s_mpa), 3))
        ramp_deflection_mm.append(round(float(d_mm), 4))
        if fracture_time_s is None and (max_stress_pa * scale) >= uts_pa:
            fracture_time_s = round(float(t_val), 2)

    ccx_available = shutil.which("ccx") is not None
    solver_label = (
        "SciPy 20-Element Euler-Bernoulli Beam FEM (CalculiX ccx not detected; 3D solid FEA unavailable)"
        if not ccx_available
        else "SciPy 20-Element Euler-Bernoulli Beam FEM (CalculiX ccx detected on host)"
    )

    status = "PASS"
    severity = "NONE"
    reasons: list[str] = []
    recommendations: list[dict] = []

    if max_stress_pa > allowable_stress_pa or max_deformation_m > allowable_deflection_m:
        status = "FAIL"
        severity = "CRITICAL" if max_stress_pa > yield_pa else "HIGH"
        if max_stress_pa > allowable_stress_pa:
            reasons.append(
                f"Peak arm bending stress ({max_stress_pa/1e6:.2f} MPa) exceeds allowable stress ({allowable_stress_pa/1e6:.2f} MPa for SF={sf_req:.1f})."
            )
        if max_deformation_m > allowable_deflection_m:
            reasons.append(
                f"Tip deflection ({max_deformation_m*1000:.2f} mm) exceeds allowable limit ({allowable_deflection_m*1000:.2f} mm)."
            )
    elif achieved_safety_factor < sf_req * 1.2 or max_deformation_m > allowable_deflection_m * 0.85:
        status = "WARNING"
        severity = "MEDIUM"
        reasons.append(
            f"Narrow structural margin: achieved safety factor {achieved_safety_factor:.2f} vs required {sf_req:.2f}, tip deflection {max_deformation_m*1000:.2f} mm."
        )

    if status in ("FAIL", "WARNING"):
        recommendations.append(
            {
                "problem": "High bending stress or excessive arm deflection at root",
                "affected_component": "Frame / Rotor Arms",
                "suggested_modification": "Increase arm outer diameter/wall thickness, shorten arm length, or switch to higher specific-stiffness/strength material.",
                "expected_effect": "Increases section moment of inertia I and lowers peak root bending stress.",
            }
        )

    assumptions = [
        "Arms modeled as cantilevered Euler-Bernoulli beams clamped at central hub with Kt=1.25 root stress concentration factor.",
        "Load case evaluates peak motor thrust / 2.5g dynamic load at arm tip plus arm self-weight.",
        "Simplified 1D beam FEM does not capture complex 3D frame gussets, cutouts, or bolted joint bearing stresses.",
    ]
    if is_anisotropic:
        assumptions.append(
            f"Anisotropic material '{material_name}' evaluated with simplified isotropic equivalent E and yield strength."
        )

    return EngineeringTestOutput(
        test_code="TEST_01",
        test_name="Structural Strength",
        objective="Determine whether the drone arms/frame can withstand peak operational thrust and maneuver loads.",
        engineering_model=solver_label,
        status=status,
        severity=severity,
        numerical_results={
            "applied_tip_load_n": round(design_tip_load_n, 3),
            "max_stress_mpa": round(max_stress_pa / 1e6, 3),
            "allowable_stress_mpa": round(allowable_stress_pa / 1e6, 3),
            "yield_strength_mpa": round(yield_pa / 1e6, 3),
            "ultimate_tensile_strength_mpa": round(uts_pa / 1e6, 3),
            "max_deformation_mm": round(max_deformation_m * 1000.0, 4),
            "allowable_deformation_mm": round(allowable_deflection_m * 1000.0, 4),
            "achieved_safety_factor": round(achieved_safety_factor, 3),
            "required_safety_factor": round(sf_req, 2),
            "section_inertia_mm4": round(inertia_m4 * 1e12, 3),
            "fracture_predicted_at_load_ramp": fracture_time_s is not None,
            "calculix_ccx_available": ccx_available,
        },
        acceptance_criteria={
            "max_allowable_stress_mpa": round(allowable_stress_pa / 1e6, 3),
            "max_allowable_deformation_mm": round(allowable_deflection_m * 1000.0, 4),
            "min_safety_factor": sf_req,
        },
        assumptions=assumptions,
        failure_explanation=" ".join(reasons) if reasons else None,
        recommendations=recommendations,
        timeseries_data={
            "time_s": [round(float(t), 2) for t in t_ramp],
            "stress_mpa": ramp_stress_mpa,
            "deformation_mm": ramp_deflection_mm,
            "arm_x_m": [round(float(x), 4) for x in x_nodes],
            "arm_stress_mpa": [round(float(s / 1e6), 3) for s in nodal_stress_pa],
            "arm_deflection_mm": [round(float(d * 1000.0), 4) for d in deflections_m],
        },
        failure_replay_data={
            "critical_arm_label": critical_arm["label"],
            "critical_arm_index": critical_arm["arm_index"],
            "arms_3d_field": arms_3d_field,
        },
    )
