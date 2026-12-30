import math
import pytest
from app.simulation.structural import run_structural_analysis, solve_cantilever_arm_fem


def test_fem_cantilever_matches_analytical_euler_bernoulli():
    length = 0.25
    e_mod = 70e9
    inertia = (math.pi / 4.0) * (0.010**4 - 0.008**4)
    tip_load = 20.0

    x, deflections, moments = solve_cantilever_arm_fem(
        arm_length_m=length,
        youngs_modulus_pa=e_mod,
        moment_of_inertia_m4=inertia,
        tip_load_n=tip_load,
        distributed_load_n_per_m=0.0,
        n_elements=20,
    )
    analytical_tip_deflection = (tip_load * (length**3)) / (3.0 * e_mod * inertia)
    assert deflections[-1] == pytest.approx(analytical_tip_deflection, rel=1e-4)
    assert moments[0] == pytest.approx(tip_load * length, rel=1e-6)
    assert deflections[0] == 0.0


def test_structural_carbon_tube_passes_and_pla_thin_arm_fails():
    carbon_cfg = {
        "general_params": {"total_mass_kg": 2.2, "arm_length_m": 0.24, "number_of_motors": 4},
        "motor_params": [{"motor_index": i + 1, "max_thrust_n": 16.0} for i in range(4)],
        "structural_params": {
            "frame_material": "Carbon Fibre Composite",
            "is_anisotropic": True,
            "density_kg_m3": 1550.0,
            "youngs_modulus_pa": 70e9,
            "poissons_ratio": 0.30,
            "yield_strength_pa": 500e6,
            "ultimate_tensile_strength_pa": 600e6,
            "allowable_deformation_m": 0.005,
            "safety_factor_requirement": 2.0,
            "arm_cross_section_type": "hollow_tube",
            "arm_outer_diameter_m": 0.020,
            "arm_wall_thickness_m": 0.002,
        },
    }
    res_c = run_structural_analysis(carbon_cfg)
    assert res_c.status == "PASS"
    assert res_c.numerical_results["achieved_safety_factor"] > 2.0

    # Weak thin PLA arm should fail
    pla_cfg = {
        **carbon_cfg,
        "structural_params": {
            "frame_material": "PLA",
            "is_anisotropic": True,
            "density_kg_m3": 1240.0,
            "youngs_modulus_pa": 3.5e9,
            "poissons_ratio": 0.36,
            "yield_strength_pa": 40e6,
            "ultimate_tensile_strength_pa": 50e6,
            "allowable_deformation_m": 0.002,
            "safety_factor_requirement": 2.0,
            "arm_cross_section_type": "hollow_tube",
            "arm_outer_diameter_m": 0.010,
            "arm_wall_thickness_m": 0.001,
        },
    }
    res_p = run_structural_analysis(pla_cfg)
    assert res_p.status == "FAIL"
