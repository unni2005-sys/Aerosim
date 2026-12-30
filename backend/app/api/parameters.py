from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models import DroneConfiguration, Project
from app.schemas.drone_schema import (
    DroneConfigurationCreate,
    DroneConfigurationRead,
    DroneConfigurationUpdate,
    MaterialPreset,
    ValidationReport,
)
from app.services.validation_service import (
    MATERIAL_PRESETS,
    validate_drone_configuration,
)

router = APIRouter(tags=["parameters"])


def _get_project_or_404(db: Session, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


def _to_config_read(cfg: DroneConfiguration) -> DroneConfigurationRead:
    report = validate_drone_configuration(
        cfg.general_params,
        cfg.structural_params,
        cfg.motor_params,
        cfg.propeller_params,
        cfg.battery_params,
        cfg.flight_params,
    )
    return DroneConfigurationRead(
        id=cfg.id,
        project_id=cfg.project_id,
        name=cfg.name,
        is_active=cfg.is_active,
        unit_system=cfg.unit_system,
        general_params=cfg.general_params,
        structural_params=cfg.structural_params,
        motor_params=cfg.motor_params,
        propeller_params=cfg.propeller_params,
        battery_params=cfg.battery_params,
        flight_params=cfg.flight_params,
        is_validated=cfg.is_validated,
        validation_errors=cfg.validation_errors or [],
        validation_report=report,
        created_at=cfg.created_at,
        updated_at=cfg.updated_at,
    )


@router.get("/parameters/materials", response_model=list[MaterialPreset])
def list_material_presets() -> list[MaterialPreset]:
    return MATERIAL_PRESETS


@router.get("/projects/{project_id}/configurations", response_model=list[DroneConfigurationRead])
def list_configurations(project_id: str, db: Session = Depends(get_db)) -> list[DroneConfigurationRead]:
    _get_project_or_404(db, project_id)
    configs = db.scalars(
        select(DroneConfiguration)
        .where(DroneConfiguration.project_id == project_id)
        .order_by(DroneConfiguration.created_at.asc())
    ).all()
    return [_to_config_read(c) for c in configs]


@router.get("/projects/{project_id}/configurations/active", response_model=DroneConfigurationRead)
def get_active_configuration(project_id: str, db: Session = Depends(get_db)) -> DroneConfigurationRead:
    _get_project_or_404(db, project_id)
    cfg = db.scalar(
        select(DroneConfiguration)
        .where(DroneConfiguration.project_id == project_id, DroneConfiguration.is_active.is_(True))
        .order_by(DroneConfiguration.updated_at.desc())
    )
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active configuration exists for this project.")
    return _to_config_read(cfg)


@router.post(
    "/projects/{project_id}/configurations",
    response_model=DroneConfigurationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_configuration(
    project_id: str,
    payload: DroneConfigurationCreate,
    db: Session = Depends(get_db),
) -> DroneConfigurationRead:
    _get_project_or_404(db, project_id)

    if payload.activate:
        existing = db.scalars(
            select(DroneConfiguration).where(DroneConfiguration.project_id == project_id)
        ).all()
        for item in existing:
            item.is_active = False

    g_dict = payload.general_params.model_dump(mode="json") if payload.general_params else None
    s_dict = payload.structural_params.model_dump(mode="json") if payload.structural_params else None
    m_list = [m.model_dump(mode="json") for m in payload.motor_params] if payload.motor_params else None
    p_dict = payload.propeller_params.model_dump(mode="json") if payload.propeller_params else None
    b_dict = payload.battery_params.model_dump(mode="json") if payload.battery_params else None
    f_dict = payload.flight_params.model_dump(mode="json") if payload.flight_params else None

    report = validate_drone_configuration(g_dict, s_dict, m_list, p_dict, b_dict, f_dict)

    cfg = DroneConfiguration(
        project_id=project_id,
        name=payload.name.strip(),
        is_active=payload.activate,
        unit_system=payload.unit_system,
        general_params=g_dict,
        structural_params=s_dict,
        motor_params=m_list,
        propeller_params=p_dict,
        battery_params=b_dict,
        flight_params=f_dict,
        is_validated=report.is_valid,
        validation_errors=report.errors,
    )
    db.add(cfg)
    db.commit()
    db.refresh(cfg)
    return _to_config_read(cfg)


@router.put("/projects/{project_id}/configurations/{config_id}", response_model=DroneConfigurationRead)
def update_configuration(
    project_id: str,
    config_id: str,
    payload: DroneConfigurationUpdate,
    db: Session = Depends(get_db),
) -> DroneConfigurationRead:
    _get_project_or_404(db, project_id)
    cfg = db.scalar(
        select(DroneConfiguration).where(
            DroneConfiguration.id == config_id,
            DroneConfiguration.project_id == project_id,
        )
    )
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Configuration not found.")

    if payload.name is not None:
        cfg.name = payload.name.strip()
    if payload.unit_system is not None:
        cfg.unit_system = payload.unit_system
    if payload.general_params is not None:
        cfg.general_params = payload.general_params.model_dump(mode="json")
    if payload.structural_params is not None:
        cfg.structural_params = payload.structural_params.model_dump(mode="json")
    if payload.motor_params is not None:
        cfg.motor_params = [m.model_dump(mode="json") for m in payload.motor_params]
    if payload.propeller_params is not None:
        cfg.propeller_params = payload.propeller_params.model_dump(mode="json")
    if payload.battery_params is not None:
        cfg.battery_params = payload.battery_params.model_dump(mode="json")
    if payload.flight_params is not None:
        cfg.flight_params = payload.flight_params.model_dump(mode="json")

    report = validate_drone_configuration(
        cfg.general_params,
        cfg.structural_params,
        cfg.motor_params,
        cfg.propeller_params,
        cfg.battery_params,
        cfg.flight_params,
    )
    cfg.is_validated = report.is_valid
    cfg.validation_errors = report.errors

    db.commit()
    db.refresh(cfg)
    return _to_config_read(cfg)


@router.post("/projects/{project_id}/configurations/{config_id}/activate", response_model=DroneConfigurationRead)
def activate_configuration(
    project_id: str,
    config_id: str,
    db: Session = Depends(get_db),
) -> DroneConfigurationRead:
    _get_project_or_404(db, project_id)
    configs = db.scalars(
        select(DroneConfiguration).where(DroneConfiguration.project_id == project_id)
    ).all()
    target = next((c for c in configs if c.id == config_id), None)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Configuration not found.")

    for c in configs:
        c.is_active = c.id == config_id
    db.commit()
    db.refresh(target)
    return _to_config_read(target)


@router.post("/projects/{project_id}/configurations/{config_id}/validate", response_model=ValidationReport)
def validate_configuration_endpoint(
    project_id: str,
    config_id: str,
    db: Session = Depends(get_db),
) -> ValidationReport:
    _get_project_or_404(db, project_id)
    cfg = db.scalar(
        select(DroneConfiguration).where(
            DroneConfiguration.id == config_id,
            DroneConfiguration.project_id == project_id,
        )
    )
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Configuration not found.")

    report = validate_drone_configuration(
        cfg.general_params,
        cfg.structural_params,
        cfg.motor_params,
        cfg.propeller_params,
        cfg.battery_params,
        cfg.flight_params,
    )
    cfg.is_validated = report.is_valid
    cfg.validation_errors = report.errors
    db.commit()
    return report


@router.delete("/projects/{project_id}/configurations/{config_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_configuration(
    project_id: str,
    config_id: str,
    db: Session = Depends(get_db),
) -> None:
    _get_project_or_404(db, project_id)
    cfg = db.scalar(
        select(DroneConfiguration).where(
            DroneConfiguration.id == config_id,
            DroneConfiguration.project_id == project_id,
        )
    )
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Configuration not found.")
    was_active = cfg.is_active
    db.delete(cfg)
    db.flush()

    if was_active:
        fallback = db.scalar(
            select(DroneConfiguration)
            .where(DroneConfiguration.project_id == project_id)
            .order_by(DroneConfiguration.updated_at.desc())
        )
        if fallback:
            fallback.is_active = True
    db.commit()
