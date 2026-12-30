import base64
from pathlib import Path
import shutil
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database.connection import get_db
from app.models import DroneConfiguration, DroneModel, MeshComponent, Project
from app.schemas.drone_schema import (
    ComponentLabelBulkUpdate,
    DroneModelRead,
    MeshComponentRead,
    ModelScaleUpdate,
)
from app.services.builtin_models import (
    BUILTIN_DRONE_CATALOG,
    build_builtin_glb_bytes,
    build_starter_config_payload,
)
from app.services.geometry_service import (
    build_geometry_note,
    infer_semantic_label_from_name,
)
from app.services.model_processor import (
    ModelProcessingError,
    process_3d_model,
    validate_model_extension,
)
from app.services.validation_service import validate_drone_configuration

router = APIRouter(tags=["models"])

_BUILTIN_GLB_CACHE: dict[str, tuple[str, bytes]] = {}


def _get_cached_builtin_glb(model_id: str) -> tuple[str, bytes]:
    key = model_id.strip().lower()
    if key not in _BUILTIN_GLB_CACHE:
        _BUILTIN_GLB_CACHE[key] = build_builtin_glb_bytes(key)
    return _BUILTIN_GLB_CACHE[key]

MEDIA_TYPES = {
    "stl": "model/stl",
    "obj": "text/plain",
    "glb": "model/gltf-binary",
    "gltf": "model/gltf+json",
}


class ThumbnailUpload(BaseModel):
    data_url: str


def _get_project_or_404(db: Session, project_id: str) -> Project:
    project = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(selectinload(Project.drone_model).selectinload(DroneModel.components))
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


def _to_model_read(model: DroneModel) -> DroneModelRead:
    ordered_components = sorted(model.components, key=lambda c: c.mesh_index)
    return DroneModelRead(
        id=model.id,
        project_id=model.project_id,
        file_name=model.file_name,
        file_format=model.file_format,
        file_size_bytes=model.file_size_bytes,
        vertex_count=model.vertex_count,
        face_count=model.face_count,
        mesh_count=model.mesh_count,
        bounding_box=model.bounding_box,
        estimated_volume_m3=model.estimated_volume_m3,
        scale_factor=model.scale_factor,
        is_watertight=model.is_watertight,
        uploaded_at=model.uploaded_at,
        file_url=f"/api/projects/{model.project_id}/model/file",
        components=[MeshComponentRead.model_validate(c) for c in ordered_components],
        geometry_note=build_geometry_note(model.mesh_count, model.is_watertight),
    )


def attach_model_bytes_to_project(
    db: Session,
    project: Project,
    original_name: str,
    ext: str,
    content: bytes,
) -> DroneModelRead:
    """Shared pipeline for uploaded and built-in 3D model persistence & Trimesh inspection."""
    project_id = project.id
    project_model_dir = settings.models_dir / project_id
    project_model_dir.mkdir(parents=True, exist_ok=True)
    target_path = project_model_dir / f"model.{ext}"
    temp_path = project_model_dir / f"upload_tmp.{ext}"
    temp_path.write_bytes(content)

    try:
        geometry = process_3d_model(temp_path, ext)
    except ModelProcessingError as exc:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    for existing in project_model_dir.glob("model.*"):
        existing.unlink(missing_ok=True)
    shutil.move(str(temp_path), str(target_path))

    if project.drone_model is not None:
        db.delete(project.drone_model)
        db.flush()

    drone_model = DroneModel(
        project_id=project_id,
        file_name=original_name,
        file_format=geometry.file_format,
        storage_path=str(target_path),
        file_size_bytes=geometry.file_size_bytes,
        vertex_count=geometry.vertex_count,
        face_count=geometry.face_count,
        mesh_count=geometry.mesh_count,
        bounding_box=geometry.bounding_box,
        estimated_volume_m3=geometry.estimated_volume_m3,
        scale_factor=1.0,
        is_watertight=geometry.is_watertight,
    )
    db.add(drone_model)
    db.flush()

    for sub in geometry.submeshes:
        label, source = infer_semantic_label_from_name(sub.mesh_name, geometry.mesh_count)
        comp = MeshComponent(
            project_id=project_id,
            drone_model_id=drone_model.id,
            mesh_name=sub.mesh_name,
            mesh_index=sub.mesh_index,
            semantic_label=label,
            vertex_count=sub.vertex_count,
            face_count=sub.face_count,
            assignment_source=source,
        )
        db.add(comp)

    project.thumbnail_url = None
    db.commit()
    db.expire_all()

    refreshed = _get_project_or_404(db, project_id)
    assert refreshed.drone_model is not None
    return _to_model_read(refreshed.drone_model)


def attach_starter_config_to_project(
    db: Session,
    project: Project,
    model_id_or_type: str,
) -> DroneConfiguration:
    cfg_payload = build_starter_config_payload(model_id_or_type, drone_name=project.name)
    existing = db.scalars(
        select(DroneConfiguration).where(DroneConfiguration.project_id == project.id)
    ).all()
    for item in existing:
        item.is_active = False

    report = validate_drone_configuration(
        cfg_payload["general_params"],
        cfg_payload["structural_params"],
        cfg_payload["motor_params"],
        cfg_payload["propeller_params"],
        cfg_payload["battery_params"],
        cfg_payload["flight_params"],
    )

    cfg = DroneConfiguration(
        project_id=project.id,
        name=cfg_payload["name"],
        is_active=True,
        unit_system="SI",
        general_params=cfg_payload["general_params"],
        structural_params=cfg_payload["structural_params"],
        motor_params=cfg_payload["motor_params"],
        propeller_params=cfg_payload["propeller_params"],
        battery_params=cfg_payload["battery_params"],
        flight_params=cfg_payload["flight_params"],
        is_validated=report.is_valid,
        validation_errors=report.errors,
    )
    db.add(cfg)
    db.commit()
    db.expire_all()
    db.refresh(cfg)
    return cfg


@router.get("/models/builtin")
def list_builtin_models() -> list[dict]:
    return [
        {
            "id": item["id"],
            "name": item["name"],
            "drone_type": item["drone_type"],
            "motor_count": item["motor_count"],
            "description": item["description"],
            "total_mass_kg": item["total_mass_kg"],
            "arm_length_m": item["arm_length_m"],
        }
        for item in BUILTIN_DRONE_CATALOG
    ]


@router.post("/projects/{project_id}/model/builtin/{model_id}", response_model=DroneModelRead, status_code=status.HTTP_201_CREATED)
def apply_builtin_model(
    project_id: str,
    model_id: str,
    include_specs: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> DroneModelRead:
    valid_ids = {item["id"] for item in BUILTIN_DRONE_CATALOG}
    if model_id.strip().lower() not in valid_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Built-in model '{model_id}' not found. Available: {', '.join(sorted(valid_ids))}.",
        )

    project = _get_project_or_404(db, project_id)
    filename, glb_bytes = build_builtin_glb_bytes(model_id)
    model_read = attach_model_bytes_to_project(db, project, filename, "glb", glb_bytes)

    if include_specs:
        refreshed_proj = _get_project_or_404(db, project_id)
        attach_starter_config_to_project(db, refreshed_proj, model_id)

    return model_read


@router.post("/projects/{project_id}/model", response_model=DroneModelRead, status_code=status.HTTP_201_CREATED)
async def upload_drone_model(
    project_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> DroneModelRead:
    project = _get_project_or_404(db, project_id)
    original_name = Path(file.filename or "").name

    try:
        ext = validate_model_extension(original_name)
    except ModelProcessingError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_ENTITY_TOO_LARGE
            if hasattr(status, "HTTP_413_CONTENT_ENTITY_TOO_LARGE")
            else 413,
            detail=f"Model exceeds maximum size of {settings.max_upload_size_mb} MB.",
        )

    return attach_model_bytes_to_project(db, project, original_name, ext, content)


@router.get("/projects/{project_id}/model", response_model=DroneModelRead)
def get_drone_model(project_id: str, db: Session = Depends(get_db)) -> DroneModelRead:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    fname = project.drone_model.file_name or ""
    if fname.startswith("builtin_") and fname.endswith(".glb"):
        model_id = fname[len("builtin_"):-len(".glb")]
        filename, latest_bytes = _get_cached_builtin_glb(model_id)
        if project.drone_model.file_size_bytes != len(latest_bytes):
            saved_scale = project.drone_model.scale_factor
            refreshed = attach_model_bytes_to_project(db, project, filename, "glb", latest_bytes)
            if saved_scale != 1.0:
                proj_after = _get_project_or_404(db, project_id)
                if proj_after.drone_model:
                    proj_after.drone_model.scale_factor = saved_scale
                    db.commit()
                    refreshed = _to_model_read(proj_after.drone_model)
            return refreshed

    return _to_model_read(project.drone_model)


@router.get("/projects/{project_id}/model/file")
def download_drone_model_file(project_id: str, db: Session = Depends(get_db)) -> FileResponse:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    file_path = Path(project.drone_model.storage_path)
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="3D model file missing from disk.")

    media_type = MEDIA_TYPES.get(project.drone_model.file_format, "application/octet-stream")
    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=project.drone_model.file_name,
        headers={"Cache-Control": "no-store"},
    )


@router.patch("/projects/{project_id}/model/scale", response_model=DroneModelRead)
def update_model_scale(
    project_id: str,
    payload: ModelScaleUpdate,
    db: Session = Depends(get_db),
) -> DroneModelRead:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    project.drone_model.scale_factor = payload.scale_factor
    db.commit()
    db.expire_all()

    refreshed = _get_project_or_404(db, project_id)
    assert refreshed.drone_model is not None
    return _to_model_read(refreshed.drone_model)


@router.patch("/projects/{project_id}/model/components", response_model=DroneModelRead)
def update_component_labels(
    project_id: str,
    payload: ComponentLabelBulkUpdate,
    db: Session = Depends(get_db),
) -> DroneModelRead:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    component_map = {c.id: c for c in project.drone_model.components}
    for item in payload.assignments:
        comp = component_map.get(item.component_id)
        if not comp:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Mesh component '{item.component_id}' not found on this model.",
            )
        comp.semantic_label = item.semantic_label.value
        comp.assignment_source = "manual"

    db.commit()
    db.expire_all()
    refreshed = _get_project_or_404(db, project_id)
    assert refreshed.drone_model is not None
    return _to_model_read(refreshed.drone_model)


@router.post("/projects/{project_id}/model/thumbnail")
def save_model_thumbnail(
    project_id: str,
    payload: ThumbnailUpload,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    prefix = "data:image/png;base64,"
    if not payload.data_url.startswith(prefix):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Thumbnail must be a PNG data URL.")

    try:
        raw_png = base64.b64decode(payload.data_url[len(prefix):], validate=True)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid base64 PNG thumbnail.") from exc

    thumb_dir = settings.models_dir / project_id
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb_path = thumb_dir / "thumbnail.png"
    thumb_path.write_bytes(raw_png)

    thumb_url = f"/api/projects/{project_id}/model/thumbnail?v={int(project.drone_model.uploaded_at.timestamp())}"
    project.thumbnail_url = thumb_url
    db.commit()
    return {"thumbnail_url": thumb_url}


@router.get("/projects/{project_id}/model/thumbnail")
def get_model_thumbnail(project_id: str) -> FileResponse:
    thumb_path = settings.models_dir / project_id / "thumbnail.png"
    if not thumb_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thumbnail not found.")
    return FileResponse(path=thumb_path, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.delete("/projects/{project_id}/model", status_code=status.HTTP_204_NO_CONTENT)
def delete_drone_model(project_id: str, db: Session = Depends(get_db)) -> None:
    project = _get_project_or_404(db, project_id)
    if project.drone_model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model uploaded for this project.")

    db.delete(project.drone_model)
    project.thumbnail_url = None
    db.commit()

    project_model_dir = settings.models_dir / project_id
    if project_model_dir.exists():
        shutil.rmtree(project_model_dir, ignore_errors=True)
