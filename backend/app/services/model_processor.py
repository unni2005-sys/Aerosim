from dataclasses import dataclass
from pathlib import Path
import numpy as np
import trimesh


SUPPORTED_EXTENSIONS = {"stl", "obj", "glb", "gltf"}


class ModelProcessingError(ValueError):
    """Raised when an uploaded 3D file cannot be validated or parsed."""


@dataclass
class ExtractedSubMesh:
    mesh_name: str
    mesh_index: int
    vertex_count: int
    face_count: int
    is_watertight: bool
    volume: float | None


@dataclass
class ProcessedModelGeometry:
    file_format: str
    file_size_bytes: int
    vertex_count: int
    face_count: int
    mesh_count: int
    bounding_box: dict
    estimated_volume_m3: float | None
    is_watertight: bool
    submeshes: list[ExtractedSubMesh]


def validate_model_extension(filename: str) -> str:
    if not filename or "." not in filename:
        raise ModelProcessingError("Uploaded file must include an extension (.stl, .obj, .glb, .gltf).")
    ext = filename.rsplit(".", 1)[1].lower().strip()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ModelProcessingError(
            f"Unsupported 3D format '.{ext}'. Supported formats: STL, OBJ, GLB, GLTF."
        )
    return ext


def _extract_trimesh_list(loaded: object, ext: str) -> list[tuple[str, trimesh.Trimesh]]:
    if isinstance(loaded, trimesh.Trimesh):
        if len(loaded.vertices) == 0 or len(loaded.faces) == 0:
            raise ModelProcessingError("3D mesh contains no vertices or faces.")
        return [("Primary Mesh", loaded)]

    if isinstance(loaded, trimesh.Scene):
        meshes: list[tuple[str, trimesh.Trimesh]] = []
        # Prefer scene graph node names when available so multi-part GLB/OBJ names match Three.js
        if loaded.geometry:
            for idx, (geom_key, geom) in enumerate(loaded.geometry.items()):
                if isinstance(geom, trimesh.Trimesh) and len(geom.vertices) > 0 and len(geom.faces) > 0:
                    meshes.append((str(geom_key) or f"Mesh_{idx}", geom))
        if not meshes:
            dumped = loaded.dump(concatenate=False)
            for idx, geom in enumerate(dumped):
                if isinstance(geom, trimesh.Trimesh) and len(geom.vertices) > 0 and len(geom.faces) > 0:
                    meshes.append((f"Mesh_{idx}", geom))
        if not meshes:
            raise ModelProcessingError(f"Uploaded {ext.upper()} scene contains no valid triangle meshes.")
        return meshes

    raise ModelProcessingError(f"Unable to extract triangle geometry from .{ext} file.")


def process_3d_model(file_path: Path, file_format: str) -> ProcessedModelGeometry:
    """Parse and inspect purely geometric properties using Trimesh."""
    if not file_path.exists():
        raise ModelProcessingError("Uploaded model file not found on disk.")

    file_size = file_path.stat().st_size
    if file_size == 0:
        raise ModelProcessingError("Uploaded 3D model file is empty.")

    try:
        # STL is triangle soup with unshared vertices; process=True welds vertices
        # so watertightness and volume are computed accurately without affecting sub-meshes.
        load_kwargs: dict = {"process": file_format == "stl"}
        if file_format == "obj":
            load_kwargs["split_object"] = True
            load_kwargs["group_material"] = False
        loaded = trimesh.load(str(file_path), file_type=file_format, **load_kwargs)
    except Exception as exc:
        raise ModelProcessingError(f"Failed to parse {file_format.upper()} geometry: {exc}") from exc

    mesh_entries = _extract_trimesh_list(loaded, file_format)

    # Compute overall bounds from scene when Scene, or from single Trimesh
    if isinstance(loaded, trimesh.Scene) and loaded.bounds is not None:
        bounds = np.asarray(loaded.bounds, dtype=float)
    else:
        all_mins = np.array([m.bounds[0] for _, m in mesh_entries], dtype=float)
        all_maxs = np.array([m.bounds[1] for _, m in mesh_entries], dtype=float)
        bounds = np.vstack([all_mins.min(axis=0), all_maxs.max(axis=0)])

    b_min = [round(float(v), 6) for v in bounds[0]]
    b_max = [round(float(v), 6) for v in bounds[1]]
    dims = [round(float(b_max[i] - b_min[i]), 6) for i in range(3)]
    center = [round(float((b_min[i] + b_max[i]) / 2.0), 6) for i in range(3)]

    submeshes: list[ExtractedSubMesh] = []
    total_vertices = 0
    total_faces = 0
    all_watertight = True
    total_volume = 0.0

    for idx, (name, mesh) in enumerate(mesh_entries):
        v_count = int(len(mesh.vertices))
        f_count = int(len(mesh.faces))
        total_vertices += v_count
        total_faces += f_count

        wt = bool(mesh.is_watertight)
        vol: float | None = None
        if wt:
            try:
                raw_vol = float(abs(mesh.volume))
                if np.isfinite(raw_vol) and raw_vol > 0:
                    vol = raw_vol
                    total_volume += raw_vol
                else:
                    wt = False
            except Exception:
                wt = False

        if not wt:
            all_watertight = False

        submeshes.append(
            ExtractedSubMesh(
                mesh_name=name,
                mesh_index=idx,
                vertex_count=v_count,
                face_count=f_count,
                is_watertight=wt,
                volume=vol,
            )
        )

    return ProcessedModelGeometry(
        file_format=file_format,
        file_size_bytes=file_size,
        vertex_count=total_vertices,
        face_count=total_faces,
        mesh_count=len(submeshes),
        bounding_box={
            "min": b_min,
            "max": b_max,
            "dimensions": dims,
            "center": center,
        },
        estimated_volume_m3=round(total_volume, 9) if all_watertight and total_volume > 0 else None,
        is_watertight=all_watertight,
        submeshes=submeshes,
    )
