from datetime import datetime, timezone
import uuid
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.connection import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class DroneModel(Base):
    """Uploaded 3D CAD/mesh asset metadata (strictly separated from physical params)."""

    __tablename__ = "drone_models"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_format: Mapped[str] = mapped_column(String(16), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    vertex_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    face_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mesh_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    bounding_box: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    estimated_volume_m3: Mapped[float | None] = mapped_column(Float, nullable=True)
    scale_factor: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    is_watertight: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    project = relationship("Project", back_populates="drone_model")
    components = relationship(
        "MeshComponent",
        back_populates="drone_model",
        cascade="all, delete-orphan",
    )


class DroneConfiguration(Base):
    """Manually entered physical and engineering parameter configuration."""

    __tablename__ = "drone_configurations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="Baseline Configuration")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    unit_system: Mapped[str] = mapped_column(String(16), nullable=False, default="SI")

    general_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    structural_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    motor_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    propeller_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    battery_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    flight_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    is_validated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    validation_errors: Mapped[list | None] = mapped_column(JSON, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    project = relationship("Project", back_populates="configurations")
