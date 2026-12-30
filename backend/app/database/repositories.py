import shutil
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.models import DroneConfiguration, Project, SimulationRun
from app.schemas.project_schema import (
    DashboardSummary,
    ProjectCreate,
    ProjectRead,
    ProjectSimulationSummary,
    ProjectUpdate,
    RecentSimulationEntry,
)


def _to_project_read(project: Project) -> ProjectRead:
    active_config = next((c for c in project.configurations if c.is_active), None)
    has_parameters = bool(
        active_config
        and any(
            [
                active_config.general_params,
                active_config.structural_params,
                active_config.motor_params,
                active_config.propeller_params,
                active_config.battery_params,
                active_config.flight_params,
            ]
        )
    )
    recent_runs = [
        ProjectSimulationSummary.model_validate(run)
        for run in project.simulation_runs[:5]
    ]
    return ProjectRead(
        id=project.id,
        name=project.name,
        drone_type=project.drone_type,
        description=project.description,
        status=project.status,
        thumbnail_url=project.thumbnail_url,
        has_model=project.drone_model is not None,
        model_file_name=project.drone_model.file_name if project.drone_model else None,
        has_parameters=has_parameters,
        parameters_validated=bool(active_config and active_config.is_validated),
        simulation_count=len(project.simulation_runs),
        recent_simulations=recent_runs,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


class ProjectRepository:
    """Repository encapsulating Project and Dashboard persistence queries."""

    def __init__(self, db: Session):
        self.db = db

    def list_projects(self, search: str | None = None, status: str | None = None) -> list[ProjectRead]:
        stmt = (
            select(Project)
            .options(
                selectinload(Project.drone_model),
                selectinload(Project.configurations),
                selectinload(Project.simulation_runs),
            )
            .order_by(Project.updated_at.desc())
        )
        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(Project.name.ilike(pattern) | Project.drone_type.ilike(pattern))
        if status and status != "ALL":
            stmt = stmt.where(Project.status == status)

        projects = self.db.scalars(stmt).all()
        return [_to_project_read(p) for p in projects]

    def get_project_orm(self, project_id: str) -> Project | None:
        stmt = (
            select(Project)
            .where(Project.id == project_id)
            .options(
                selectinload(Project.drone_model),
                selectinload(Project.configurations),
                selectinload(Project.simulation_runs),
            )
        )
        return self.db.scalar(stmt)

    def get_project(self, project_id: str) -> ProjectRead | None:
        project = self.get_project_orm(project_id)
        if not project:
            return None
        return _to_project_read(project)

    def create_project(self, payload: ProjectCreate) -> ProjectRead:
        project = Project(
            name=payload.name,
            drone_type=payload.drone_type.value,
            description=payload.description,
            status="NOT_RUN",
        )
        self.db.add(project)
        self.db.commit()
        created = self.get_project_orm(project.id)
        assert created is not None
        return _to_project_read(created)

    def update_project(self, project_id: str, payload: ProjectUpdate) -> ProjectRead | None:
        project = self.get_project_orm(project_id)
        if not project:
            return None

        if payload.name is not None:
            project.name = payload.name
        if payload.drone_type is not None:
            project.drone_type = payload.drone_type.value
        if payload.description is not None:
            project.description = payload.description.strip() or None

        self.db.commit()
        refreshed = self.get_project_orm(project_id)
        assert refreshed is not None
        return _to_project_read(refreshed)

    def duplicate_project(self, project_id: str, new_name: str | None = None) -> ProjectRead | None:
        source = self.get_project_orm(project_id)
        if not source:
            return None

        duplicate_name = (new_name or f"{source.name} (Copy)").strip()[:120]
        cloned = Project(
            name=duplicate_name,
            drone_type=source.drone_type,
            description=source.description,
            status="NOT_RUN",
            thumbnail_url=None,
        )
        self.db.add(cloned)
        self.db.flush()

        for cfg in source.configurations:
            cloned_cfg = DroneConfiguration(
                project_id=cloned.id,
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
                validation_errors=cfg.validation_errors,
            )
            self.db.add(cloned_cfg)

        self.db.commit()
        refreshed = self.get_project_orm(cloned.id)
        assert refreshed is not None
        return _to_project_read(refreshed)

    def delete_project(self, project_id: str) -> bool:
        project = self.db.get(Project, project_id)
        if not project:
            return False
        self.db.delete(project)
        self.db.commit()
        project_model_dir = settings.models_dir / project_id
        if project_model_dir.exists():
            shutil.rmtree(project_model_dir, ignore_errors=True)
        return True

    def get_dashboard_summary(self) -> DashboardSummary:
        total_projects = self.db.scalar(select(func.count(Project.id))) or 0

        sim_agg = self.db.execute(
            select(
                func.count(SimulationRun.id),
                func.coalesce(func.sum(SimulationRun.passed_tests), 0),
                func.coalesce(func.sum(SimulationRun.failed_tests), 0),
                func.coalesce(func.sum(SimulationRun.warning_tests), 0),
            )
        ).one()

        recent_projects_orm = self.db.scalars(
            select(Project)
            .options(
                selectinload(Project.drone_model),
                selectinload(Project.configurations),
                selectinload(Project.simulation_runs),
            )
            .order_by(Project.updated_at.desc())
            .limit(8)
        ).all()

        recent_runs_rows = self.db.execute(
            select(SimulationRun, Project.name, Project.drone_type)
            .join(Project, SimulationRun.project_id == Project.id)
            .order_by(SimulationRun.created_at.desc())
            .limit(10)
        ).all()

        recent_simulations = [
            RecentSimulationEntry(
                id=run.id,
                project_id=run.project_id,
                project_name=project_name,
                drone_type=drone_type,
                overall_status=run.overall_status,
                total_tests=run.total_tests,
                passed_tests=run.passed_tests,
                failed_tests=run.failed_tests,
                warning_tests=run.warning_tests,
                execution_time_ms=run.execution_time_ms,
                created_at=run.created_at,
            )
            for run, project_name, drone_type in recent_runs_rows
        ]

        return DashboardSummary(
            total_projects=int(total_projects),
            total_simulations=int(sim_agg[0] or 0),
            passed_tests=int(sim_agg[1] or 0),
            failed_tests=int(sim_agg[2] or 0),
            warning_count=int(sim_agg[3] or 0),
            recent_projects=[_to_project_read(p) for p in recent_projects_orm],
            recent_simulations=recent_simulations,
        )
