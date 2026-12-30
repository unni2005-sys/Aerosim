from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.models import attach_model_bytes_to_project, attach_starter_config_to_project
from app.database.connection import get_db
from app.database.repositories import ProjectRepository
from app.schemas.project_schema import (
    DashboardSummary,
    ProjectCreate,
    ProjectRead,
    ProjectUpdate,
)
from app.services.builtin_models import build_builtin_glb_bytes

router = APIRouter(tags=["projects"])


class DuplicateProjectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)


@router.get("/dashboard", response_model=DashboardSummary)
def get_dashboard(db: Session = Depends(get_db)) -> DashboardSummary:
    repo = ProjectRepository(db)
    return repo.get_dashboard_summary()


@router.get("/projects", response_model=list[ProjectRead])
def list_projects(
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[ProjectRead]:
    repo = ProjectRepository(db)
    return repo.list_projects(search=search, status=status_filter)


@router.post("/projects", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)) -> ProjectRead:
    repo = ProjectRepository(db)
    created = repo.create_project(payload)
    if payload.include_builtin_setup:
        project_orm = repo.get_project_orm(created.id)
        if project_orm is not None:
            filename, glb_bytes = build_builtin_glb_bytes(payload.drone_type.value)
            attach_model_bytes_to_project(db, project_orm, filename, "glb", glb_bytes)
            refreshed_orm = repo.get_project_orm(created.id)
            if refreshed_orm is not None:
                attach_starter_config_to_project(db, refreshed_orm, payload.drone_type.value)
            refreshed = repo.get_project(created.id)
            if refreshed is not None:
                return refreshed
    return created


@router.get("/projects/{project_id}", response_model=ProjectRead)
def get_project(project_id: str, db: Session = Depends(get_db)) -> ProjectRead:
    repo = ProjectRepository(db)
    project = repo.get_project(project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


@router.patch("/projects/{project_id}", response_model=ProjectRead)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    db: Session = Depends(get_db),
) -> ProjectRead:
    repo = ProjectRepository(db)
    updated = repo.update_project(project_id, payload)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return updated


@router.post("/projects/{project_id}/duplicate", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def duplicate_project(
    project_id: str,
    payload: DuplicateProjectRequest | None = None,
    db: Session = Depends(get_db),
) -> ProjectRead:
    repo = ProjectRepository(db)
    new_name = payload.name if payload else None
    cloned = repo.duplicate_project(project_id, new_name=new_name)
    if not cloned:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return cloned


@router.delete("/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: str, db: Session = Depends(get_db)) -> None:
    repo = ProjectRepository(db)
    deleted = repo.delete_project(project_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
