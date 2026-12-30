from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database.connection import get_db
from app.models import DroneConfiguration, DroneModel, Project, SimulationRun
from app.services.recommendation_service import (
    compare_project_configurations,
    generate_recommendations_for_run,
)
from app.services.report_service import build_engineering_pdf_report

router = APIRouter(tags=["reports"])


def _get_project_full(db: Session, project_id: str) -> Project:
    project = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(
            selectinload(Project.drone_model).selectinload(DroneModel.components),
            selectinload(Project.configurations),
            selectinload(Project.simulation_runs).selectinload(SimulationRun.test_results),
        )
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


@router.get("/projects/{project_id}/recommendations")
def get_project_recommendations(
    project_id: str,
    run_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = _get_project_full(db, project_id)
    if not project.simulation_runs:
        return {"simulation_run_id": None, "recommendations": []}

    sim_run = (
        next((r for r in project.simulation_runs if r.id == run_id), None)
        if run_id
        else project.simulation_runs[0]
    )
    if not sim_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Simulation run not found.")

    return {
        "simulation_run_id": sim_run.id,
        "overall_status": sim_run.overall_status,
        "recommendations": generate_recommendations_for_run(sim_run),
    }


@router.get("/projects/{project_id}/configurations/compare")
def compare_configurations_endpoint(
    project_id: str,
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return compare_project_configurations(db, project_id)


@router.get("/projects/{project_id}/reports/pdf")
def export_pdf_report(
    project_id: str,
    run_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    project = _get_project_full(db, project_id)
    active_cfg = next((c for c in project.configurations if c.is_active), None)
    if not active_cfg and project.configurations:
        active_cfg = project.configurations[0]

    sim_run = None
    if project.simulation_runs:
        sim_run = (
            next((r for r in project.simulation_runs if r.id == run_id), None)
            if run_id
            else project.simulation_runs[0]
        )

    pdf_bytes = build_engineering_pdf_report(project, active_cfg, sim_run)
    safe_name = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in project.name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="AeroSim_Report_{safe_name}.pdf"',
            "Cache-Control": "no-store",
        },
    )
