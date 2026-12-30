from app.schemas.drone_schema import (
    BatteryParams,
    FlightParams,
    GeneralParams,
    MaterialPreset,
    MotorSpec,
    PropellerParams,
    StructuralParams,
    TestReadinessItem,
    ValidationReport,
)


MATERIAL_PRESETS: list[MaterialPreset] = [
    MaterialPreset(
        id="carbon-composite",
        name="Carbon Fibre Composite (CFRP Quasi-Isotropic)",
        density_kg_m3=1550.0,
        youngs_modulus_pa=70.0e9,
        poissons_ratio=0.30,
        yield_strength_pa=500.0e6,
        ultimate_tensile_strength_pa=600.0e6,
        is_anisotropic=True,
        assumption_note=(
            "WARNING: Carbon fibre composite is orthotropic/anisotropic in reality. "
            "Values represent simplified quasi-isotropic equivalent in-plane properties and do not capture delamination or directional ply failure."
        ),
    ),
    MaterialPreset(
        id="carbon-hm",
        name="Carbon Fibre High-Modulus (HM CFRP)",
        density_kg_m3=1600.0,
        youngs_modulus_pa=135.0e9,
        poissons_ratio=0.28,
        yield_strength_pa=750.0e6,
        ultimate_tensile_strength_pa=900.0e6,
        is_anisotropic=True,
        assumption_note=(
            "WARNING: High-modulus CFRP is strongly directional; simplified quasi-isotropic equivalent stiffness and strength are used."
        ),
    ),
    MaterialPreset(
        id="fiberglass-g10",
        name="Fiberglass / G10 (FR-4 Composite)",
        density_kg_m3=1850.0,
        youngs_modulus_pa=22.0e9,
        poissons_ratio=0.22,
        yield_strength_pa=260.0e6,
        ultimate_tensile_strength_pa=310.0e6,
        is_anisotropic=True,
        assumption_note=(
            "Woven fiberglass laminate exhibits directional ply properties; simplified in-plane isotropic properties are assumed."
        ),
    ),
    MaterialPreset(
        id="kevlar-composite",
        name="Kevlar / Aramid Composite",
        density_kg_m3=1380.0,
        youngs_modulus_pa=30.0e9,
        poissons_ratio=0.34,
        yield_strength_pa=380.0e6,
        ultimate_tensile_strength_pa=480.0e6,
        is_anisotropic=True,
        assumption_note=(
            "Aramid composites have lower compressive strength than tensile strength; simplified symmetric bending properties are assumed."
        ),
    ),
    MaterialPreset(
        id="al-6061-t6",
        name="Aluminium Alloy (6061-T6)",
        density_kg_m3=2700.0,
        youngs_modulus_pa=68.9e9,
        poissons_ratio=0.33,
        yield_strength_pa=276.0e6,
        ultimate_tensile_strength_pa=310.0e6,
        is_anisotropic=False,
        assumption_note="Isotropic linear-elastic metallic material assumption.",
    ),
    MaterialPreset(
        id="al-7075-t6",
        name="Aluminium Alloy (7075-T6 Aerospace)",
        density_kg_m3=2810.0,
        youngs_modulus_pa=71.7e9,
        poissons_ratio=0.33,
        yield_strength_pa=503.0e6,
        ultimate_tensile_strength_pa=572.0e6,
        is_anisotropic=False,
        assumption_note="Isotropic high-strength aerospace aluminium alloy.",
    ),
    MaterialPreset(
        id="ti-6al-4v",
        name="Titanium Alloy (Ti-6Al-4V)",
        density_kg_m3=4430.0,
        youngs_modulus_pa=113.8e9,
        poissons_ratio=0.34,
        yield_strength_pa=880.0e6,
        ultimate_tensile_strength_pa=950.0e6,
        is_anisotropic=False,
        assumption_note="Isotropic aerospace titanium alloy.",
    ),
    MaterialPreset(
        id="magnesium-az31b",
        name="Magnesium Alloy (AZ31B)",
        density_kg_m3=1770.0,
        youngs_modulus_pa=45.0e9,
        poissons_ratio=0.35,
        yield_strength_pa=200.0e6,
        ultimate_tensile_strength_pa=260.0e6,
        is_anisotropic=False,
        assumption_note="Lightweight isotropic magnesium structural alloy.",
    ),
    MaterialPreset(
        id="steel-304",
        name="Stainless Steel (304)",
        density_kg_m3=8000.0,
        youngs_modulus_pa=193.0e9,
        poissons_ratio=0.29,
        yield_strength_pa=215.0e6,
        ultimate_tensile_strength_pa=505.0e6,
        is_anisotropic=False,
        assumption_note="Isotropic austenitic stainless steel.",
    ),
    MaterialPreset(
        id="pa12-cf",
        name="Carbon-Reinforced Nylon (PA12-CF)",
        density_kg_m3=1180.0,
        youngs_modulus_pa=6.2e9,
        poissons_ratio=0.35,
        yield_strength_pa=65.0e6,
        ultimate_tensile_strength_pa=76.0e6,
        is_anisotropic=True,
        assumption_note=(
            "3D-printed chopped-carbon nylon is stronger along print layers than across Z-layer boundaries."
        ),
    ),
    MaterialPreset(
        id="nylon-pa12",
        name="Nylon / Polyamide (PA12)",
        density_kg_m3=1010.0,
        youngs_modulus_pa=1.7e9,
        poissons_ratio=0.39,
        yield_strength_pa=44.0e6,
        ultimate_tensile_strength_pa=50.0e6,
        is_anisotropic=False,
        assumption_note="Tough engineering polyamide; SLS/MJF parts behave nearly isotropically.",
    ),
    MaterialPreset(
        id="pla",
        name="PLA (3D Printed Polylactic Acid)",
        density_kg_m3=1240.0,
        youngs_modulus_pa=3.5e9,
        poissons_ratio=0.36,
        yield_strength_pa=45.0e6,
        ultimate_tensile_strength_pa=55.0e6,
        is_anisotropic=True,
        assumption_note=(
            "3D-printed PLA exhibits layer-adhesion anisotropy; isotropic bulk values overestimate Z-axis interlayer strength."
        ),
    ),
    MaterialPreset(
        id="abs",
        name="ABS (Acrylonitrile Butadiene Styrene)",
        density_kg_m3=1040.0,
        youngs_modulus_pa=2.1e9,
        poissons_ratio=0.35,
        yield_strength_pa=36.0e6,
        ultimate_tensile_strength_pa=44.0e6,
        is_anisotropic=False,
        assumption_note="Bulk molded isotropic thermoplastic properties; 3D-printed parts have lower interlayer strength.",
    ),
    MaterialPreset(
        id="petg",
        name="PETG (Polyethylene Terephthalate Glycol)",
        density_kg_m3=1270.0,
        youngs_modulus_pa=2.15e9,
        poissons_ratio=0.37,
        yield_strength_pa=47.0e6,
        ultimate_tensile_strength_pa=52.0e6,
        is_anisotropic=False,
        assumption_note="Bulk thermoplastic properties; verify infill and print orientation for additive frames.",
    ),
    MaterialPreset(
        id="polycarbonate",
        name="Polycarbonate (PC)",
        density_kg_m3=1200.0,
        youngs_modulus_pa=2.3e9,
        poissons_ratio=0.37,
        yield_strength_pa=60.0e6,
        ultimate_tensile_strength_pa=68.0e6,
        is_anisotropic=False,
        assumption_note="High-impact isotropic engineering thermoplastic.",
    ),
    MaterialPreset(
        id="peek",
        name="PEEK (Aerospace High-Temp Polymer)",
        density_kg_m3=1320.0,
        youngs_modulus_pa=3.9e9,
        poissons_ratio=0.38,
        yield_strength_pa=95.0e6,
        ultimate_tensile_strength_pa=105.0e6,
        is_anisotropic=False,
        assumption_note="High-performance aerospace polymer.",
    ),
    MaterialPreset(
        id="birch-plywood",
        name="Birch Plywood (Aircraft Grade)",
        density_kg_m3=680.0,
        youngs_modulus_pa=11.0e9,
        poissons_ratio=0.30,
        yield_strength_pa=42.0e6,
        ultimate_tensile_strength_pa=60.0e6,
        is_anisotropic=True,
        assumption_note=(
            "Cross-laminated wood veneer is orthotropic; properties represent approximate in-plane average."
        ),
    ),
    MaterialPreset(
        id="balsa-wood",
        name="Balsa Wood (Model Aircraft)",
        density_kg_m3=160.0,
        youngs_modulus_pa=3.0e9,
        poissons_ratio=0.25,
        yield_strength_pa=12.0e6,
        ultimate_tensile_strength_pa=18.0e6,
        is_anisotropic=True,
        assumption_note=(
            "Balsa wood is strongly orthotropic; values reflect longitudinal along-grain properties."
        ),
    ),
    MaterialPreset(
        id="epp-foam",
        name="EPP / EPO Structural Foam",
        density_kg_m3=45.0,
        youngs_modulus_pa=0.025e9,
        poissons_ratio=0.15,
        yield_strength_pa=0.35e6,
        ultimate_tensile_strength_pa=0.50e6,
        is_anisotropic=False,
        assumption_note="Closed-cell expanded foam typically used for fixed-wing/VTOL wings and bumpers, not rigid load-bearing arms.",
    ),
]


def _missing_if_none(obj: object | None, fields: list[tuple[str, str]], prefix: str) -> list[str]:
    if obj is None:
        return [f"{prefix}: {label}" for _, label in fields]
    missing: list[str] = []
    for attr, label in fields:
        val = getattr(obj, attr, None)
        if val is None or (isinstance(val, str) and not val.strip()):
            missing.append(f"{prefix}: {label}")
    return missing


def validate_drone_configuration(
    general_raw: dict | None,
    structural_raw: dict | None,
    motor_raw: list[dict] | None,
    propeller_raw: dict | None,
    battery_raw: dict | None,
    flight_raw: dict | None,
) -> ValidationReport:
    """
    Validate engineering consistency, SI physical ranges, and per-test input completeness.
    Never silently invents missing values.
    """
    errors: list[str] = []
    warnings: list[str] = []

    general = GeneralParams.model_validate(general_raw) if general_raw else None
    structural = StructuralParams.model_validate(structural_raw) if structural_raw else None
    motors = [MotorSpec.model_validate(m) for m in motor_raw] if motor_raw else []
    propeller = PropellerParams.model_validate(propeller_raw) if propeller_raw else None
    battery = BatteryParams.model_validate(battery_raw) if battery_raw else None
    flight = FlightParams.model_validate(flight_raw) if flight_raw else None

    # --- Physical Consistency Checks ---
    if general:
        if (
            general.intended_payload_kg is not None
            and general.total_mass_kg is not None
            and general.intended_payload_kg >= general.total_mass_kg
        ):
            errors.append(
                "General: Intended payload mass must be less than total drone mass (total mass includes airframe + battery + payload)."
            )
        if (
            general.overall_dimensions_m is not None
            and any(d <= 0 for d in general.overall_dimensions_m)
        ):
            errors.append("General: Overall dimensions (L, W, H) must all be > 0 m.")
        if general.number_of_motors is not None and motors:
            if len(motors) != general.number_of_motors:
                errors.append(
                    f"Motors: Configured {len(motors)} motor entries, but General 'Number of motors' is {general.number_of_motors}."
                )

    if structural:
        if (
            structural.yield_strength_pa is not None
            and structural.ultimate_tensile_strength_pa is not None
            and structural.yield_strength_pa > structural.ultimate_tensile_strength_pa
        ):
            errors.append(
                "Structural: Yield strength cannot exceed ultimate tensile strength."
            )
        if (
            structural.arm_outer_diameter_m is not None
            and structural.arm_wall_thickness_m is not None
            and structural.arm_cross_section_type.value != "solid_rect"
            and structural.arm_wall_thickness_m * 2.0 >= structural.arm_outer_diameter_m
        ):
            errors.append(
                f"For a hollow arm, 2 × wall thickness ({structural.arm_wall_thickness_m * 2000:.1f} mm) must be smaller than the outer width/diameter ({structural.arm_outer_diameter_m * 1000:.1f} mm). Lower wall thickness (e.g. 2 mm) or switch Arm Shape to Solid Bar."
            )
        if structural.is_anisotropic:
            note = structural.material_assumption_note or "Simplified isotropic equivalent properties are used."
            warnings.append(
                note
                if "anisotropic" in note.lower()
                else f"Anisotropic material notice: {note}"
            )

    if battery:
        if (
            battery.min_operating_voltage_v is not None
            and battery.nominal_voltage_v is not None
            and battery.min_operating_voltage_v >= battery.nominal_voltage_v
        ):
            errors.append("Battery: Minimum operating voltage must be lower than nominal voltage.")
        if (
            battery.nominal_voltage_v is not None
            and battery.max_voltage_v is not None
            and battery.nominal_voltage_v > battery.max_voltage_v
        ):
            errors.append("Battery: Nominal voltage cannot exceed maximum voltage.")

        if battery.chemistry and battery.cell_count and battery.nominal_voltage_v:
            expected_per_cell = {
                "LiPo": 3.7,
                "Li-Ion": 3.6,
                "LiFePO4": 3.2,
                "Solid-State": 3.8,
            }.get(battery.chemistry.value)
            if expected_per_cell:
                expected_nom = expected_per_cell * battery.cell_count
                if abs(battery.nominal_voltage_v - expected_nom) > expected_nom * 0.25:
                    warnings.append(
                        f"Battery: {battery.cell_count}S {battery.chemistry.value} typically has ~{expected_nom:.1f} V nominal (configured {battery.nominal_voltage_v:.1f} V)."
                    )

    if flight and general:
        if (
            flight.max_operating_payload_kg is not None
            and general.intended_payload_kg is not None
            and general.intended_payload_kg > flight.max_operating_payload_kg
        ):
            errors.append(
                "Flight/General: Intended payload exceeds maximum operating payload limit."
            )
        if (
            flight.max_desired_altitude_m is not None
            and general.max_operating_altitude_m is not None
            and flight.max_desired_altitude_m > general.max_operating_altitude_m
        ):
            warnings.append(
                "Flight: Max desired altitude exceeds General max operating altitude."
            )

    # Check motor voltage compatibility against battery max voltage
    if battery and battery.max_voltage_v and motors:
        for m in motors:
            if m.max_voltage_v is not None and battery.max_voltage_v > m.max_voltage_v:
                warnings.append(
                    f"Motor {m.motor_index}: Battery max voltage ({battery.max_voltage_v:.1f} V) exceeds motor max voltage ({m.max_voltage_v:.1f} V)."
                )

    # --- Per-Test Input Completeness Gates ---
    missing_general_base = _missing_if_none(
        general,
        [
            ("number_of_motors", "Number of motors"),
            ("total_mass_kg", "Total mass (kg)"),
        ],
        "General",
    )

    missing_motors: list[str] = []
    if not motors:
        missing_motors.append("Motors: At least one motor specification")
    else:
        for m in motors:
            missing_motors.extend(
                _missing_if_none(
                    m,
                    [
                        ("max_thrust_n", f"Motor {m.motor_index} max thrust (N)"),
                        ("max_current_a", f"Motor {m.motor_index} max current (A)"),
                        ("max_voltage_v", f"Motor {m.motor_index} max voltage (V)"),
                        ("power_rating_w", f"Motor {m.motor_index} power rating (W)"),
                    ],
                    "Motors",
                )
            )

    missing_structural = _missing_if_none(
        structural,
        [
            ("frame_material", "Frame material"),
            ("density_kg_m3", "Material density (kg/m³)"),
            ("youngs_modulus_pa", "Young's modulus (Pa)"),
            ("poissons_ratio", "Poisson's ratio"),
            ("yield_strength_pa", "Yield strength (Pa)"),
            ("allowable_deformation_m", "Allowable deformation (m)"),
            ("safety_factor_requirement", "Safety factor requirement"),
            ("arm_outer_diameter_m", "Arm outer width/diameter (m)"),
        ],
        "Structural",
    ) + _missing_if_none(general, [("arm_length_m", "Arm length (m)")], "General")

    missing_battery = _missing_if_none(
        battery,
        [
            ("nominal_voltage_v", "Nominal voltage (V)"),
            ("min_operating_voltage_v", "Minimum operating voltage (V)"),
            ("capacity_mah", "Capacity (mAh)"),
            ("max_continuous_discharge_c", "Max continuous discharge rate (C)"),
        ],
        "Battery",
    )

    missing_flight_wind = _missing_if_none(
        flight,
        [
            ("wind_operating_limit_m_s", "Wind operating limit (m/s)"),
            ("max_desired_velocity_m_s", "Max desired velocity (m/s)"),
        ],
        "Flight",
    ) + _missing_if_none(
        general,
        [
            ("overall_dimensions_m", "Overall dimensions (m)"),
            ("arm_length_m", "Arm length (m)"),
        ],
        "General",
    )

    missing_prop = _missing_if_none(
        propeller,
        [
            ("diameter_m", "Propeller diameter (m)"),
            ("pitch_m", "Propeller pitch (m)"),
            ("number_of_blades", "Number of blades"),
        ],
        "Propeller",
    )

    missing_endurance_flight = _missing_if_none(
        flight,
        [("target_flight_duration_min", "Target flight duration (min)")],
        "Flight",
    )

    missing_payload = _missing_if_none(
        general,
        [("intended_payload_kg", "Intended payload (kg)")],
        "General",
    ) + _missing_if_none(
        flight,
        [("max_operating_payload_kg", "Max operating payload (kg)")],
        "Flight",
    )

    def _dedup(items: list[str]) -> list[str]:
        return list(dict.fromkeys(items))

    t1_miss = _dedup(missing_general_base + missing_structural + [m for m in missing_motors if "max thrust" in m])
    t2_miss = _dedup(missing_general_base + missing_motors)
    t3_miss = _dedup(missing_general_base + missing_motors + missing_battery + missing_endurance_flight)
    t4_miss = _dedup(missing_general_base + missing_motors + missing_flight_wind)
    t5_miss = _dedup(missing_general_base + missing_motors + missing_prop + _missing_if_none(general, [("arm_length_m", "Arm length (m)")], "General"))
    t6_miss = _dedup(missing_general_base + missing_structural + missing_motors + missing_battery + missing_payload)

    has_blocking_errors = len(errors) > 0

    test_readiness = [
        TestReadinessItem(
            test_code="TEST_01",
            test_name="Structural Strength",
            ready=not has_blocking_errors and len(t1_miss) == 0,
            missing_fields=t1_miss,
        ),
        TestReadinessItem(
            test_code="TEST_02",
            test_name="Motor and Thrust Capacity",
            ready=not has_blocking_errors and len(t2_miss) == 0,
            missing_fields=t2_miss,
        ),
        TestReadinessItem(
            test_code="TEST_03",
            test_name="Battery Endurance",
            ready=not has_blocking_errors and len(t3_miss) == 0,
            missing_fields=t3_miss,
        ),
        TestReadinessItem(
            test_code="TEST_04",
            test_name="Wind Resistance",
            ready=not has_blocking_errors and len(t4_miss) == 0,
            missing_fields=t4_miss,
        ),
        TestReadinessItem(
            test_code="TEST_05",
            test_name="Flight Stability",
            ready=not has_blocking_errors and len(t5_miss) == 0,
            missing_fields=t5_miss,
        ),
        TestReadinessItem(
            test_code="TEST_06",
            test_name="Payload Capacity",
            ready=not has_blocking_errors and len(t6_miss) == 0,
            missing_fields=t6_miss,
        ),
    ]

    all_ready = all(item.ready for item in test_readiness)
    is_valid = (not has_blocking_errors) and all_ready

    return ValidationReport(
        is_valid=is_valid,
        errors=errors,
        warnings=warnings,
        test_readiness=test_readiness,
    )
