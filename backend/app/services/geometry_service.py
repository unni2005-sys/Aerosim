import re
from app.schemas.drone_schema import SemanticComponentLabel


def infer_semantic_label_from_name(mesh_name: str, mesh_count: int) -> tuple[str, str]:
    """
    Only infer component labels from explicit mesh names when multiple meshes exist.
    Never pretend to segment or identify arms/motors on a single-mesh model.
    """
    if mesh_count <= 1:
        return SemanticComponentLabel.UNASSIGNED.value, "manual"

    normalized = re.sub(r"[^a-z0-9]+", " ", mesh_name.lower()).strip()
    if not normalized:
        return SemanticComponentLabel.UNASSIGNED.value, "manual"

    has_front = "front" in normalized or "fl" in normalized.split() or "fr" in normalized.split()
    has_rear = "rear" in normalized or "back" in normalized or "rl" in normalized.split() or "rr" in normalized.split()
    has_left = "left" in normalized or "fl" in normalized.split() or "rl" in normalized.split()
    has_right = "right" in normalized or "fr" in normalized.split() or "rr" in normalized.split()

    if "arm" in normalized:
        if has_front and has_left:
            return SemanticComponentLabel.FRONT_LEFT_ARM.value, "name_heuristic"
        if has_front and has_right:
            return SemanticComponentLabel.FRONT_RIGHT_ARM.value, "name_heuristic"
        if has_rear and has_left:
            return SemanticComponentLabel.REAR_LEFT_ARM.value, "name_heuristic"
        if has_rear and has_right:
            return SemanticComponentLabel.REAR_RIGHT_ARM.value, "name_heuristic"

    if "prop" in normalized or "rotor" in normalized or "blade" in normalized:
        return SemanticComponentLabel.PROPELLER.value, "name_heuristic"
    if "motor" in normalized or "stator" in normalized:
        return SemanticComponentLabel.MOTOR.value, "name_heuristic"
    if "battery" in normalized or "lipo" in normalized or "pack" in normalized:
        return SemanticComponentLabel.BATTERY.value, "name_heuristic"
    if "payload" in normalized or "camera" in normalized or "gimbal" in normalized or "lidar" in normalized:
        return SemanticComponentLabel.PAYLOAD.value, "name_heuristic"
    if "frame" in normalized or "chassis" in normalized or "body" in normalized or "fuselage" in normalized:
        return SemanticComponentLabel.FRAME.value, "name_heuristic"

    return SemanticComponentLabel.UNASSIGNED.value, "manual"


def build_geometry_note(mesh_count: int, is_watertight: bool | None) -> str:
    parts = [
        "Geometry only: 3D files do not supply mass, material, motor, or battery properties."
    ]
    if mesh_count == 1:
        parts.append(
            "Single-mesh model detected: individual arms, motors, or propellers cannot be auto-identified; assign a label manually or upload a multi-mesh assembly (GLB/GLTF/OBJ)."
        )
    else:
        parts.append(
            f"Multi-mesh assembly ({mesh_count} meshes): inspect and verify semantic component labels before structural or failure visualization."
        )
    if is_watertight is False:
        parts.append(
            "Mesh is not watertight/closed; geometric volume cannot be reliably computed."
        )
    return " ".join(parts)
