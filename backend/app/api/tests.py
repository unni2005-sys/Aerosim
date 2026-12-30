from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models import DroneConfiguration, Project
from app.schemas.simulation_schema import RunTestSuiteRequest, SimulationRunRead
from app.services.simulation_orchestrator import (
    SimulationExecutionError,
    execute_test_suite,
)

router = APIRouter(prefix="/projects/{project_id}/tests", tags=["tests"])


@router.post("/run", response_model=SimulationRunRead, status_code=status.HTTP_201_CREATED)
def run_automated_test_suite(
    project_id: str,
    payload: RunTestSuiteRequest | None = None,
    db: Session = Depends(get_db),
) -> SimulationRunRead:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    req = payload or RunTestSuiteRequest()
    if req.configuration_id:
        config = db.scalar(
            select(DroneConfiguration).where(
                DroneConfiguration.id == req.configuration_id,
                DroneConfiguration.project_id == project_id,
            )
        )
    else:
        config = db.scalar(
            select(DroneConfiguration)
            .where(DroneConfiguration.project_id == project_id, DroneConfiguration.is_active.is_(True))
            .order_by(DroneConfiguration.updated_at.desc())
        )

    if not config:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No physical configuration found for this project. Configure parameters first.",
        )

    try:
        run = execute_test_suite(db, project, config, req)
    except SimulationExecutionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return SimulationRunRead.model_validate(run)
