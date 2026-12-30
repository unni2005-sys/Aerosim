from datetime import datetime, timezone
import uuid
from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.connection import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Project(Base):
    """UAV testing & simulation project."""

    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    drone_type: Mapped[str] = mapped_column(String(64), nullable=False, default="Quadcopter")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="NOT_RUN", index=True)
    thumbnail_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    drone_model: Mapped["DroneModel | None"] = relationship(
        "DroneModel",
        back_populates="project",
        uselist=False,
        cascade="all, delete-orphan",
    )
    components: Mapped[list["MeshComponent"]] = relationship(
        "MeshComponent",
        back_populates="project",
        cascade="all, delete-orphan",
    )
    configurations: Mapped[list["DroneConfiguration"]] = relationship(
        "DroneConfiguration",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="DroneConfiguration.created_at.asc()",
    )
    simulation_runs: Mapped[list["SimulationRun"]] = relationship(
        "SimulationRun",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="SimulationRun.created_at.desc()",
    )
