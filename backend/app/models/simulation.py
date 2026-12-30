from datetime import datetime, timezone
import uuid
from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.connection import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SimulationRun(Base):
    """Single execution of the automated UAV test laboratory."""

    __tablename__ = "simulation_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    configuration_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("drone_configurations.id", ondelete="SET NULL"), nullable=True
    )
    overall_status: Mapped[str] = mapped_column(String(24), nullable=False, default="NOT_RUN")
    total_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    passed_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    warning_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    execution_time_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    config_snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    project = relationship("Project", back_populates="simulation_runs")
    test_results: Mapped[list["TestResult"]] = relationship(
        "TestResult",
        back_populates="simulation_run",
        cascade="all, delete-orphan",
    )


class TestResult(Base):
    """Individual engineering test result within a SimulationRun."""

    __tablename__ = "test_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    simulation_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("simulation_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    test_code: Mapped[str] = mapped_column(String(32), nullable=False)
    test_name: Mapped[str] = mapped_column(String(120), nullable=False)
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    engineering_model: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="NOT_RUN")
    severity: Mapped[str] = mapped_column(String(24), nullable=False, default="NONE")
    numerical_results: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    acceptance_criteria: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    failure_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommendations: Mapped[list | None] = mapped_column(JSON, nullable=True)
    timeseries_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    failure_replay_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    simulation_run = relationship("SimulationRun", back_populates="test_results")
