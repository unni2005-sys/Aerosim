import base64
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database.connection import get_db
from app.models import DroneConfiguration, Project, SimulationRun
from app.schemas.simulation_schema import SimulationRunRead
from app.simulation.failure_scenarios import FailureScenarioError, run_failure_scenario
from app.simulation.structural import generate_calculix_inp

router = APIRouter(tags=["simulations"])


class FailureSimulationRequest(BaseModel):
    scenario_code: str = Field(..., description="FAILURE_A .. FAILURE_E")
    configuration_id: str | None = None
    load_multiplier: float | None = Field(default=None, gt=0.1, le=50.0)
    failed_motor_index: int | None = Field(default=0, ge=0, le=15)
    failure_time_s: float | None = Field(default=3.0, ge=0.5, le=15.0)
    wind_speed_m_s: float | None = Field(default=None, ge=0.0, le=60.0)
    initial_soc_pct: float | None = Field(default=25.0, gt=1.0, le=100.0)
    overload_payload_kg: float | None = Field(default=None, ge=0.0, le=2000.0)


def _resolve_project_config(
    db: Session, project_id: str, configuration_id: str | None = None
) -> DroneConfiguration:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    if configuration_id:
        cfg = db.scalar(
            select(DroneConfiguration).where(
                DroneConfiguration.id == configuration_id,
                DroneConfiguration.project_id == project_id,
            )
        )
    else:
        cfg = db.scalar(
            select(DroneConfiguration)
            .where(DroneConfiguration.project_id == project_id, DroneConfiguration.is_active.is_(True))
            .order_by(DroneConfiguration.updated_at.desc())
        )
    if not cfg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No physical configuration found for this project.",
        )
    return cfg


def _config_to_dict(cfg: DroneConfiguration) -> dict:
    return {
        "name": cfg.name,
        "general_params": cfg.general_params,
        "structural_params": cfg.structural_params,
        "motor_params": cfg.motor_params,
        "propeller_params": cfg.propeller_params,
        "battery_params": cfg.battery_params,
        "flight_params": cfg.flight_params,
    }


@router.get("/projects/{project_id}/simulations", response_model=list[SimulationRunRead])
def list_project_simulations(
    project_id: str, db: Session = Depends(get_db)
) -> list[SimulationRunRead]:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    runs = db.scalars(
        select(SimulationRun)
        .where(SimulationRun.project_id == project_id)
        .options(selectinload(SimulationRun.test_results))
        .order_by(SimulationRun.created_at.desc())
    ).all()
    return [SimulationRunRead.model_validate(r) for r in runs]


@router.get("/simulations/{run_id}", response_model=SimulationRunRead)
def get_simulation_run(run_id: str, db: Session = Depends(get_db)) -> SimulationRunRead:
    run = db.scalar(
        select(SimulationRun)
        .where(SimulationRun.id == run_id)
        .options(selectinload(SimulationRun.test_results))
    )
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Simulation run not found.")
    return SimulationRunRead.model_validate(run)


@router.post("/projects/{project_id}/failures/simulate")
def simulate_failure_replay(
    project_id: str,
    payload: FailureSimulationRequest,
    db: Session = Depends(get_db),
) -> dict:
    cfg = _resolve_project_config(db, project_id, payload.configuration_id)
    cfg_dict = _config_to_dict(cfg)
    params = payload.model_dump(exclude={"scenario_code", "configuration_id"}, exclude_none=True)

    try:
        return run_failure_scenario(cfg_dict, payload.scenario_code, params=params)
    except FailureScenarioError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/projects/{project_id}/structural/calculix-inp", response_class=PlainTextResponse)
def download_calculix_deck(
    project_id: str,
    configuration_id: str | None = None,
    db: Session = Depends(get_db),
) -> PlainTextResponse:
    cfg = _resolve_project_config(db, project_id, configuration_id)
    cfg_dict = _config_to_dict(cfg)
    try:
        inp_text = generate_calculix_inp(cfg_dict)
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Missing structural/general parameters required for CalculiX .inp export: {exc}",
        ) from exc

    return PlainTextResponse(
        content=inp_text,
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="aerosim_{project_id[:8]}.inp"'},
    )


class FailureScreenshotUpload(BaseModel):
    scenario_code: str
    data_url: str


@router.post("/projects/{project_id}/failures/screenshot")
def save_failure_screenshot(
    project_id: str,
    payload: FailureScreenshotUpload,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    prefix = "data:image/png;base64,"
    if not payload.data_url.startswith(prefix):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Screenshot must be a PNG data URL.")

    code = payload.scenario_code.upper().strip()
    if code not in {"FAILURE_A", "FAILURE_B", "FAILURE_C", "FAILURE_D", "FAILURE_E"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid scenario code.")

    raw_png = base64.b64decode(payload.data_url[len(prefix):], validate=True)
    shot_dir = settings.models_dir / project_id / "screenshots"
    shot_dir.mkdir(parents=True, exist_ok=True)
    shot_path = shot_dir / f"{code}.png"
    shot_path.write_bytes(raw_png)
    return {"screenshot_url": f"/api/projects/{project_id}/failures/screenshot/{code}"}


@router.get("/projects/{project_id}/failures/screenshot/{scenario_code}")
def get_failure_screenshot(project_id: str, scenario_code: str) -> FileResponse:
    code = scenario_code.upper().strip()
    shot_path = settings.models_dir / project_id / "screenshots" / f"{code}.png"
    if not shot_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Screenshot not found.")
    return FileResponse(path=shot_path, media_type="image/png", headers={"Cache-Control": "no-store"})
