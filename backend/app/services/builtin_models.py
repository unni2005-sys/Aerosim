import math
import numpy as np
import trimesh


BUILTIN_DRONE_CATALOG: list[dict] = [
    {
        "id": "tricopter",
        "name": "Tricopter (Y3)",
        "drone_type": "Tricopter",
        "motor_count": 3,
        "description": "3-rotor Y-frame agile UAV with twin front arms and tail rotor.",
        "arm_length_m": 0.26,
        "total_mass_kg": 1.65,
        "intended_payload_kg": 0.25,
        "max_operating_payload_kg": 0.5,
        "motor_thrust_n": 16.0,
        "motor_power_w": 420.0,
        "motor_current_a": 20.0,
        "battery_mah": 4500.0,
        "cell_count": 4,
        "nominal_voltage_v": 14.8,
        "max_voltage_v": 16.8,
        "min_voltage_v": 13.2,
        "prop_diameter_m": 0.254,
        "target_duration_min": 12.0,
        "wind_limit_m_s": 7.0,
        "livery_rgba": [220, 38, 38, 255],  # Racing Crimson Red
    },
    {
        "id": "quadcopter",
        "name": "Quadcopter (X4)",
        "drone_type": "Quadcopter",
        "motor_count": 4,
        "description": "4-rotor X-frame multirotor for mapping, inspection, and general flight.",
        "arm_length_m": 0.25,
        "total_mass_kg": 2.2,
        "intended_payload_kg": 0.4,
        "max_operating_payload_kg": 0.8,
        "motor_thrust_n": 18.5,
        "motor_power_w": 500.0,
        "motor_current_a": 24.0,
        "battery_mah": 6000.0,
        "cell_count": 4,
        "nominal_voltage_v": 14.8,
        "max_voltage_v": 16.8,
        "min_voltage_v": 13.2,
        "prop_diameter_m": 0.254,
        "target_duration_min": 14.0,
        "wind_limit_m_s": 8.0,
        "livery_rgba": [37, 99, 235, 255],  # Aerospace Cobalt Blue
    },
    {
        "id": "pentacopter",
        "name": "Pentacopter (5-Rotor)",
        "drone_type": "Pentacopter",
        "motor_count": 5,
        "description": "5-rotor radial star UAV balancing extra lift and compact footprint.",
        "arm_length_m": 0.28,
        "total_mass_kg": 2.75,
        "intended_payload_kg": 0.55,
        "max_operating_payload_kg": 1.1,
        "motor_thrust_n": 19.0,
        "motor_power_w": 520.0,
        "motor_current_a": 24.0,
        "battery_mah": 7000.0,
        "cell_count": 4,
        "nominal_voltage_v": 14.8,
        "max_voltage_v": 16.8,
        "min_voltage_v": 13.2,
        "prop_diameter_m": 0.254,
        "target_duration_min": 14.0,
        "wind_limit_m_s": 9.0,
        "livery_rgba": [13, 148, 136, 255],  # Precision Emerald Teal
    },
    {
        "id": "hexacopter",
        "name": "Hexacopter (6-Rotor)",
        "drone_type": "Hexacopter",
        "motor_count": 6,
        "description": "6-rotor heavy-lift UAV with higher payload margin and redundancy.",
        "arm_length_m": 0.34,
        "total_mass_kg": 3.8,
        "intended_payload_kg": 0.9,
        "max_operating_payload_kg": 1.8,
        "motor_thrust_n": 22.0,
        "motor_power_w": 620.0,
        "motor_current_a": 26.0,
        "battery_mah": 10000.0,
        "cell_count": 6,
        "nominal_voltage_v": 22.2,
        "max_voltage_v": 25.2,
        "min_voltage_v": 19.8,
        "prop_diameter_m": 0.3048,
        "target_duration_min": 16.0,
        "wind_limit_m_s": 10.0,
        "livery_rgba": [234, 88, 12, 255],  # Industrial Rescue Orange
    },
    {
        "id": "octocopter",
        "name": "Octocopter (8-Rotor)",
        "drone_type": "Octocopter",
        "motor_count": 8,
        "description": "8-rotor heavy-cargo / cinema rig designed for maximum lift capacity.",
        "arm_length_m": 0.42,
        "total_mass_kg": 5.8,
        "intended_payload_kg": 1.8,
        "max_operating_payload_kg": 3.2,
        "motor_thrust_n": 24.0,
        "motor_power_w": 700.0,
        "motor_current_a": 28.0,
        "battery_mah": 14000.0,
        "cell_count": 6,
        "nominal_voltage_v": 22.2,
        "max_voltage_v": 25.2,
        "min_voltage_v": 19.8,
        "prop_diameter_m": 0.3302,
        "target_duration_min": 15.0,
        "wind_limit_m_s": 11.0,
        "livery_rgba": [217, 119, 6, 255],  # Cinema Gold-Amber
    },
    {
        "id": "vtol",
        "name": "Fixed-Wing VTOL",
        "drone_type": "Fixed-Wing VTOL",
        "motor_count": 4,
        "description": "Hybrid quad-plane VTOL with main wing, tailplane, and 4 vertical lift rotors.",
        "arm_length_m": 0.30,
        "total_mass_kg": 3.1,
        "intended_payload_kg": 0.6,
        "max_operating_payload_kg": 1.2,
        "motor_thrust_n": 21.0,
        "motor_power_w": 550.0,
        "motor_current_a": 24.0,
        "battery_mah": 8500.0,
        "cell_count": 6,
        "nominal_voltage_v": 22.2,
        "max_voltage_v": 25.2,
        "min_voltage_v": 19.8,
        "prop_diameter_m": 0.2794,
        "target_duration_min": 18.0,
        "wind_limit_m_s": 11.0,
        "livery_rgba": [37, 99, 235, 255],  # Aero White & Cobalt Blue
    },
]


# Palette constants (RGBA 0..255)
_CARBON_DARK = [30, 41, 59, 255]
_CARBON_MID = [51, 65, 85, 255]
_CARBON_BLACK = [20, 27, 38, 255]
_ALUMINUM = [203, 213, 225, 255]
_COPPER = [217, 119, 6, 255]
_ORANGE_TIP = [249, 115, 22, 255]
_CYAN_TIP = [56, 189, 248, 255]
_LED_FRONT = [16, 185, 129, 255]
_LED_REAR = [239, 68, 68, 255]
_AERO_WHITE = [241, 245, 249, 255]
_LENS_GLASS = [56, 189, 248, 255]

_ROT_Z_TO_Y = trimesh.transformations.rotation_matrix(-np.pi / 2.0, [1, 0, 0])
_ROT_Z_TO_NEG_Z = trimesh.transformations.rotation_matrix(np.pi, [1, 0, 0])


def get_builtin_spec_by_id_or_type(model_id_or_type: str) -> dict:
    key = model_id_or_type.strip().lower()
    for item in BUILTIN_DRONE_CATALOG:
        if item["id"] == key or item["drone_type"].lower() == key:
            return item
    return BUILTIN_DRONE_CATALOG[1]


def _arm_angles(spec: dict) -> list[tuple[str, float]]:
    """Orient front of every drone toward -Z (Three.js chase/FPV forward)."""
    n = spec["motor_count"]
    if n == 3:
        return [
            ("front_left_arm", -3 * math.pi / 4),
            ("front_right_arm", -math.pi / 4),
            ("rear_tail_arm", math.pi / 2),
        ]
    if n == 4:
        return [
            ("front_left_arm", -3 * math.pi / 4),
            ("front_right_arm", -math.pi / 4),
            ("rear_left_arm", 3 * math.pi / 4),
            ("rear_right_arm", math.pi / 4),
        ]
    return [
        (f"arm_{i + 1}", (2.0 * math.pi * i / n) - (math.pi / 2.0) + (math.pi / n if n % 2 == 0 else 0.0))
        for i in range(n)
    ]


def _cylinder_y(radius: float, height: float, sections: int = 18) -> trimesh.Trimesh:
    """Create a cylinder oriented vertically along +Y, centered at origin."""
    cyl = trimesh.creation.cylinder(radius=radius, height=height, sections=sections)
    cyl.apply_transform(_ROT_Z_TO_Y)
    return cyl


def _cone_up(radius: float, height: float, sections: int = 16) -> trimesh.Trimesh:
    """Create a cone whose base sits at y=0 and apex points to +Y."""
    cone = trimesh.creation.cone(radius=radius, height=height, sections=sections)
    cone.apply_transform(_ROT_Z_TO_Y)
    return cone


def _cone_fwd(radius: float, height: float, sections: int = 16) -> trimesh.Trimesh:
    """Create a cone whose base sits at z=0 and apex points forward toward -Z."""
    cone = trimesh.creation.cone(radius=radius, height=height, sections=sections)
    cone.apply_transform(_ROT_Z_TO_NEG_Z)
    return cone


def _cylinder_between(
    p1: list[float] | tuple[float, float, float],
    p2: list[float] | tuple[float, float, float],
    radius: float,
    sections: int = 14,
) -> trimesh.Trimesh:
    """Create a cylinder connecting exact 3D points p1 and p2 with zero alignment error."""
    a = np.asarray(p1, dtype=float)
    b = np.asarray(p2, dtype=float)
    vec = b - a
    length = float(np.linalg.norm(vec))
    cyl = trimesh.creation.cylinder(radius=radius, height=max(length, 1e-4), sections=sections)
    if length > 1e-6:
        mat = trimesh.geometry.align_vectors([0.0, 0.0, 1.0], vec / length)
        cyl.apply_transform(mat)
    cyl.apply_translation((a + b) * 0.5)
    return cyl


def _with_pbr(
    mesh: trimesh.Trimesh,
    rgba: list[int],
    metallic: float = 0.25,
    roughness: float = 0.42,
) -> trimesh.Trimesh:
    mesh.visual = trimesh.visual.TextureVisuals(
        material=trimesh.visual.material.PBRMaterial(
            baseColorFactor=rgba,
            metallicFactor=metallic,
            roughnessFactor=roughness,
        )
    )
    return mesh


def _colored_part(mesh: trimesh.Trimesh, rgba: list[int]) -> trimesh.Trimesh:
    part = mesh.copy()
    part.unmerge_vertices()
    part.visual.face_colors = np.tile(np.array(rgba, dtype=np.uint8), (len(part.faces), 1))
    return part


def _merge_colored(parts: list[tuple[trimesh.Trimesh, list[int]]]) -> trimesh.Trimesh:
    return trimesh.util.concatenate([_colored_part(m, c) for m, c in parts])


def _build_motor_mesh(is_front: bool, livery_rgba: list[int]) -> trimesh.Trimesh:
    parts: list[tuple[trimesh.Trimesh, list[int]]] = []

    base = _cylinder_y(radius=0.022, height=0.008, sections=20)
    base.apply_translation([0.0, -0.010, 0.0])
    parts.append((base, _CARBON_BLACK))

    stator = _cylinder_y(radius=0.0185, height=0.012, sections=20)
    stator.apply_translation([0.0, 0.0, 0.0])
    parts.append((stator, _COPPER))

    bell = _cylinder_y(radius=0.0215, height=0.012, sections=20)
    bell.apply_translation([0.0, 0.011, 0.0])
    parts.append((bell, _ALUMINUM if is_front else _CARBON_MID))

    trim = _cylinder_y(radius=0.0222, height=0.0035, sections=20)
    trim.apply_translation([0.0, 0.007, 0.0])
    parts.append((trim, livery_rgba if is_front else _CARBON_DARK))

    shaft = _cylinder_y(radius=0.0045, height=0.012, sections=12)
    shaft.apply_translation([0.0, 0.020, 0.0])
    parts.append((shaft, _ALUMINUM))

    return _merge_colored(parts)


def _build_propeller_mesh(prop_d: float, idx: int, is_front: bool) -> trimesh.Trimesh:
    prop_r = prop_d * 0.5
    tip_color = _ORANGE_TIP if is_front else _CYAN_TIP
    spin_dir = 1.0 if idx % 2 == 0 else -1.0
    parts: list[tuple[trimesh.Trimesh, list[int]]] = []

    hub = _cylinder_y(radius=0.012, height=0.009, sections=16)
    parts.append((hub, _CARBON_BLACK))

    cone = _cone_up(radius=0.0095, height=0.013, sections=16)
    cone.apply_translation([0.0, 0.004, 0.0])
    parts.append((cone, _ALUMINUM))

    for side in (-1.0, 1.0):
        shank = trimesh.creation.box(extents=[prop_r * 0.28, 0.0045, 0.014])
        shank.apply_transform(trimesh.transformations.rotation_matrix(0.10 * side * spin_dir, [1, 0, 0]))
        shank.apply_translation([side * prop_r * 0.16, 0.0, 0.0])
        parts.append((shank, _CARBON_BLACK))

        mid = trimesh.creation.box(extents=[prop_r * 0.56, 0.0032, 0.026])
        mid.apply_transform(trimesh.transformations.rotation_matrix(0.24 * side * spin_dir, [1, 0, 0]))
        mid.apply_translation([side * prop_r * 0.54, 0.0005, side * spin_dir * -0.004])
        parts.append((mid, _CARBON_DARK))

        tip = trimesh.creation.box(extents=[prop_r * 0.21, 0.0024, 0.017])
        tip.apply_transform(trimesh.transformations.rotation_matrix(0.18 * side * spin_dir, [1, 0, 0]))
        tip.apply_translation([side * prop_r * 0.89, 0.001, side * spin_dir * -0.007])
        parts.append((tip, tip_color))

    prop = _merge_colored(parts)
    prop.apply_transform(trimesh.transformations.rotation_matrix(0.45 * spin_dir, [0, 1, 0]))
    return prop


def _build_landing_gear(hub_r: float, arm_len: float) -> trimesh.Trimesh:
    parts: list[tuple[trimesh.Trimesh, list[int]]] = []
    skid_x = max(0.088, arm_len * 0.36)
    skid_len = max(0.22, arm_len * 0.86)
    skid_y = -0.084
    top_x = hub_r * 0.56
    top_y = -0.008

    for sx in (-1.0, 1.0):
        # Twin diagonal legs directly joining underside of chassis to skid runner
        for lz_ratio in (-0.28, 0.28):
            lz = skid_len * lz_ratio
            leg = _cylinder_between(
                [sx * top_x, top_y, lz * 0.78],
                [sx * skid_x, skid_y, lz],
                radius=0.006,
                sections=10,
            )
            parts.append((leg, _CARBON_DARK))

        # Horizontal skid runner along Z
        runner = _cylinder_between(
            [sx * skid_x, skid_y, -skid_len * 0.48],
            [sx * skid_x, skid_y, skid_len * 0.48],
            radius=0.0075,
            sections=12,
        )
        parts.append((runner, _CARBON_MID))

        # Front & rear end-stop caps
        for fz in (-skid_len * 0.48, skid_len * 0.48):
            cap = trimesh.creation.icosphere(subdivisions=1, radius=0.0105)
            cap.apply_translation([sx * skid_x, skid_y, fz])
            parts.append((cap, _ORANGE_TIP if fz < 0 else _CARBON_BLACK))

    return _merge_colored(parts)


def _build_gimbal_camera(nose_z: float) -> trimesh.Trimesh:
    parts: list[tuple[trimesh.Trimesh, list[int]]] = []

    mount_y = -0.028
    mount_z = nose_z * 0.56

    plate = trimesh.creation.box(extents=[0.044, 0.008, 0.038])
    plate.apply_translation([0.0, mount_y + 0.016, mount_z])
    parts.append((plate, _ALUMINUM))

    yoke = trimesh.creation.box(extents=[0.042, 0.024, 0.010])
    yoke.apply_translation([0.0, mount_y + 0.004, mount_z + 0.012])
    parts.append((yoke, _CARBON_MID))

    cam_ball = trimesh.creation.icosphere(subdivisions=2, radius=0.022)
    cam_ball.apply_translation([0.0, mount_y - 0.004, mount_z])
    parts.append((cam_ball, _CARBON_BLACK))

    barrel = trimesh.creation.cylinder(radius=0.0135, height=0.016, sections=18)
    barrel.apply_translation([0.0, mount_y - 0.004, mount_z - 0.017])
    parts.append((barrel, _CARBON_DARK))

    lens = trimesh.creation.cylinder(radius=0.0105, height=0.005, sections=18)
    lens.apply_translation([0.0, mount_y - 0.004, mount_z - 0.025])
    parts.append((lens, _LENS_GLASS))

    return _merge_colored(parts)


def build_builtin_glb_bytes(model_id_or_type: str) -> tuple[str, bytes]:
    """
    Generate a detailed, properly joined multi-colored GLB 3D assembly for any built-in drone
    (Tricopter, Quadcopter, Pentacopter, Hexacopter, Octocopter, Fixed-Wing VTOL).
    """
    spec = get_builtin_spec_by_id_or_type(model_id_or_type)
    arm_len = float(spec["arm_length_m"])
    prop_d = float(spec["prop_diameter_m"])
    livery = spec.get("livery_rgba", [37, 99, 235, 255])

    scene = trimesh.Scene()

    if spec["id"] == "vtol":
        # Composite Fixed-Wing VTOL Airframe
        nose_cone = _cone_fwd(radius=0.056, height=0.20, sections=18)
        nose_cone.apply_translation([0.0, 0.0, -0.26])
        fuselage = _merge_colored([
            (trimesh.creation.box(extents=[0.11, 0.068, 0.56]), _AERO_WHITE),
            (nose_cone, _AERO_WHITE),
        ])
        scene.add_geometry(fuselage, node_name="central_frame", geom_name="central_frame")

        cockpit = trimesh.creation.icosphere(subdivisions=2, radius=0.052)
        cockpit.apply_scale([0.92, 0.62, 2.2])
        cockpit.apply_translation([0.0, 0.032, -0.13])
        _with_pbr(cockpit, livery, metallic=0.3, roughness=0.22)
        scene.add_geometry(cockpit, node_name="canopy_frame", geom_name="canopy_frame")

        wing = _merge_colored([
            (trimesh.creation.box(extents=[1.02, 0.020, 0.21]).apply_translation([0.0, 0.022, -0.02]), _AERO_WHITE),
            (trimesh.creation.box(extents=[0.12, 0.018, 0.17]).apply_translation([-0.55, 0.024, 0.0]), _ORANGE_TIP),
            (trimesh.creation.box(extents=[0.12, 0.018, 0.17]).apply_translation([0.55, 0.024, 0.0]), _ORANGE_TIP),
            (trimesh.creation.box(extents=[0.96, 0.022, 0.030]).apply_translation([0.0, 0.023, -0.115]), livery),
        ])
        scene.add_geometry(wing, node_name="main_wing_frame", geom_name="main_wing_frame")

        tail = _merge_colored([
            (trimesh.creation.box(extents=[0.48, 0.014, 0.11]).apply_translation([0.0, 0.055, 0.34]), _AERO_WHITE),
            (trimesh.creation.box(extents=[0.014, 0.11, 0.12]).apply_translation([-0.24, 0.075, 0.34]), livery),
            (trimesh.creation.box(extents=[0.014, 0.11, 0.12]).apply_translation([0.24, 0.075, 0.34]), livery),
        ])
        scene.add_geometry(tail, node_name="tail_frame", geom_name="tail_frame")

        vtol_mounts = [
            ("front_left_arm", [-0.26, 0.026, -0.28], [-0.26, 0.018, -0.02]),
            ("front_right_arm", [0.26, 0.026, -0.28], [0.26, 0.018, -0.02]),
            ("rear_left_arm", [-0.26, 0.026, 0.25], [-0.26, 0.018, 0.02]),
            ("rear_right_arm", [0.26, 0.026, 0.25], [0.26, 0.018, 0.02]),
        ]
        for idx, (bname, motor_pt, wing_pt) in enumerate(vtol_mounts):
            is_front = motor_pt[2] < 0
            boom = _cylinder_between(wing_pt, [motor_pt[0], 0.018, motor_pt[2]], radius=0.010, sections=14)
            pod = _cylinder_y(radius=0.024, height=0.016, sections=18)
            pod.apply_translation([motor_pt[0], 0.018, motor_pt[2]])
            arm_asm = _merge_colored([(boom, _CARBON_DARK), (pod, livery)])
            scene.add_geometry(arm_asm, node_name=bname, geom_name=bname)

            motor = _build_motor_mesh(is_front, livery)
            motor.apply_translation([motor_pt[0], 0.036, motor_pt[2]])
            scene.add_geometry(motor, node_name=f"motor_{idx + 1}", geom_name=f"motor_{idx + 1}")

            prop = _build_propeller_mesh(prop_d, idx, is_front)
            prop.apply_translation([motor_pt[0], 0.059, motor_pt[2]])
            scene.add_geometry(prop, node_name=f"propeller_{idx + 1}", geom_name=f"propeller_{idx + 1}")

        gear = _build_landing_gear(0.11, arm_len * 0.85)
        scene.add_geometry(gear, node_name="landing_gear_frame", geom_name="landing_gear_frame")

        pay = _build_gimbal_camera(-0.34)
        scene.add_geometry(pay, node_name="camera_payload", geom_name="camera_payload")

        bat_body = trimesh.creation.box(extents=[0.068, 0.030, 0.14])
        bat_body.apply_translation([0.0, -0.024, 0.05])
        bat_strap = trimesh.creation.box(extents=[0.072, 0.032, 0.022])
        bat_strap.apply_translation([0.0, -0.024, 0.05])
        bat = _merge_colored([(bat_body, _CARBON_BLACK), (bat_strap, livery)])
        scene.add_geometry(bat, node_name="lipo_battery", geom_name="lipo_battery")
    else:
        hub_r = max(0.088, arm_len * 0.34)

        # Carbon-fiber main chassis deck
        chassis = _cylinder_y(
            radius=hub_r,
            height=0.026,
            sections=max(8, spec["motor_count"] * 2),
        )
        _with_pbr(chassis, _CARBON_DARK, metallic=0.35, roughness=0.45)
        scene.add_geometry(chassis, node_name="central_frame", geom_name="central_frame")

        # Sleek colored upper canopy fairing + nose optical visor (-Z front)
        canopy_dome = trimesh.creation.icosphere(subdivisions=2, radius=hub_r * 0.74)
        canopy_dome.apply_scale([0.90, 0.38, 1.18])
        canopy_dome.apply_translation([0.0, 0.018, -hub_r * 0.06])

        nose_wedge = trimesh.creation.box(extents=[hub_r * 0.82, 0.016, hub_r * 0.38])
        nose_wedge.apply_translation([0.0, 0.012, -hub_r * 0.62])

        visor = trimesh.creation.box(extents=[hub_r * 0.76, 0.014, 0.024])
        visor.apply_translation([0.0, 0.006, -hub_r * 0.90])

        canopy_full = _merge_colored([
            (canopy_dome, livery),
            (nose_wedge, _CARBON_BLACK),
            (visor, _LED_FRONT),
        ])
        scene.add_geometry(canopy_full, node_name="canopy_frame", geom_name="canopy_frame")

        # Rear GPS Mast & Compass Disc cleanly mounted on top rear deck
        gps_z = hub_r * 0.66
        gps_stem = _cylinder_between([0.0, 0.012, gps_z], [0.0, 0.070, gps_z], radius=0.005, sections=10)
        gps_puck = _cylinder_y(radius=0.026, height=0.010, sections=18)
        gps_puck.apply_translation([0.0, 0.074, gps_z])
        gps_arrow = _cone_fwd(radius=0.007, height=0.015, sections=4)
        gps_arrow.apply_translation([0.0, 0.081, gps_z + 0.004])
        gps_mesh = _merge_colored([
            (gps_stem, _CARBON_MID),
            (gps_puck, _AERO_WHITE),
            (gps_arrow, _ORANGE_TIP),
        ])
        scene.add_geometry(gps_mesh, node_name="gps_mast_frame", geom_name="gps_mast_frame")

        # Exact radial tubular carbon arms + motor mount pods + motors + swept propellers
        for idx, (aname, angle) in enumerate(_arm_angles(spec)):
            dx = math.cos(angle)
            dz = math.sin(angle)
            is_front = dz < -0.05
            mx = dx * arm_len
            mz = dz * arm_len

            boom = _cylinder_between(
                [dx * hub_r * 0.68, 0.0, dz * hub_r * 0.68],
                [mx, 0.0, mz],
                radius=0.010,
                sections=14,
            )

            pod = _cylinder_y(radius=0.025, height=0.018, sections=18)
            pod.apply_translation([mx, 0.002, mz])

            led = _cylinder_y(radius=0.015, height=0.006, sections=14)
            led.apply_translation([mx, -0.008, mz])

            arm_assembly = _merge_colored([
                (boom, _CARBON_DARK),
                (pod, livery),
                (led, _LED_FRONT if is_front else _LED_REAR),
            ])
            scene.add_geometry(arm_assembly, node_name=aname, geom_name=aname)

            motor = _build_motor_mesh(is_front, livery)
            motor.apply_translation([mx, 0.024, mz])
            scene.add_geometry(motor, node_name=f"motor_{idx + 1}", geom_name=f"motor_{idx + 1}")

            prop = _build_propeller_mesh(prop_d, idx, is_front)
            prop.apply_translation([mx, 0.047, mz])
            scene.add_geometry(prop, node_name=f"propeller_{idx + 1}", geom_name=f"propeller_{idx + 1}")

        # Landing skids & under-nose gimbal camera
        gear = _build_landing_gear(hub_r, arm_len)
        scene.add_geometry(gear, node_name="landing_gear_frame", geom_name="landing_gear_frame")
        pay = _build_gimbal_camera(-hub_r)
        scene.add_geometry(pay, node_name="camera_payload", geom_name="camera_payload")

        # Underslung LiPo battery cleanly between skids behind the gimbal (no top canopy collision)
        bat_body = trimesh.creation.box(extents=[hub_r * 0.64, 0.028, hub_r * 0.84])
        bat_body.apply_translation([0.0, -0.026, hub_r * 0.22])
        bat_strap = trimesh.creation.box(extents=[hub_r * 0.68, 0.030, 0.018])
        bat_strap.apply_translation([0.0, -0.026, hub_r * 0.22])
        bat = _merge_colored([
            (bat_body, _CARBON_BLACK),
            (bat_strap, livery),
        ])
        scene.add_geometry(bat, node_name="lipo_battery", geom_name="lipo_battery")

    filename = f"builtin_{spec['id']}.glb"
    return filename, scene.export(file_type="glb")


def build_starter_config_payload(model_id_or_type: str, drone_name: str | None = None) -> dict:
    """Build a complete, valid SI-unit DroneConfiguration dict matching a built-in drone model."""
    spec = get_builtin_spec_by_id_or_type(model_id_or_type)
    n = spec["motor_count"]
    arm_len = spec["arm_length_m"]
    span = round(arm_len * 2.1 + spec["prop_diameter_m"] * 0.4, 3)

    return {
        "name": f"{spec['name']} Starter Setup",
        "unit_system": "SI",
        "general_params": {
            "drone_name": drone_name or spec["name"],
            "drone_type": spec["drone_type"],
            "number_of_motors": n,
            "total_mass_kg": spec["total_mass_kg"],
            "arm_length_m": arm_len,
            "frame_width_m": round(arm_len * 1.8, 3),
            "frame_length_m": round(arm_len * 1.8, 3),
            "frame_height_m": 0.16,
            "overall_dimensions_m": [span, span, 0.18],
            "center_of_gravity_m": [0.0, 0.0, 0.02],
            "max_operating_altitude_m": 150.0,
            "intended_payload_kg": spec["intended_payload_kg"],
        },
        "structural_params": {
            "frame_material": "Carbon Fibre Composite (CFRP Quasi-Isotropic)",
            "is_anisotropic": True,
            "material_assumption_note": (
                "WARNING: Carbon fibre composite is orthotropic/anisotropic in reality. "
                "Values represent simplified quasi-isotropic equivalent in-plane properties and do not capture delamination or directional ply failure."
            ),
            "density_kg_m3": 1550.0,
            "youngs_modulus_pa": 70.0e9,
            "poissons_ratio": 0.30,
            "yield_strength_pa": 500.0e6,
            "ultimate_tensile_strength_pa": 600.0e6,
            "allowable_deformation_m": 0.005,
            "safety_factor_requirement": 2.0,
            "arm_cross_section_type": "hollow_tube",
            "arm_outer_diameter_m": 0.020,
            "arm_wall_thickness_m": 0.002,
        },
        "motor_params": [
            {
                "motor_index": i + 1,
                "label": f"M{i + 1}",
                "model_name": "Brushless Outrunner",
                "max_thrust_n": spec["motor_thrust_n"],
                "max_rpm": 12000,
                "max_current_a": spec["motor_current_a"],
                "max_voltage_v": spec["max_voltage_v"],
                "power_rating_w": spec["motor_power_w"],
                "max_torque_nm": 0.4,
                "kv_rating": 700.0,
            }
            for i in range(n)
        ],
        "propeller_params": {
            "diameter_m": spec["prop_diameter_m"],
            "pitch_m": round(spec["prop_diameter_m"] * 0.45, 4),
            "number_of_blades": 2,
            "propeller_mass_kg": 0.016,
            "rotation_directions": ["CW" if i % 2 == 0 else "CCW" for i in range(n)],
        },
        "battery_params": {
            "chemistry": "LiPo",
            "cell_count": spec["cell_count"],
            "nominal_voltage_v": spec["nominal_voltage_v"],
            "max_voltage_v": spec["max_voltage_v"],
            "min_operating_voltage_v": spec["min_voltage_v"],
            "capacity_mah": spec["battery_mah"],
            "max_continuous_discharge_c": 30.0,
            "internal_resistance_ohm": 0.015,
        },
        "flight_params": {
            "max_desired_velocity_m_s": 16.0,
            "max_desired_altitude_m": 120.0,
            "max_operating_payload_kg": spec["max_operating_payload_kg"],
            "target_flight_duration_min": spec["target_duration_min"],
            "wind_operating_limit_m_s": spec["wind_limit_m_s"],
        },
    }
