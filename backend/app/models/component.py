import uuid
from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.connection import Base


class MeshComponent(Base):
    """Individual sub-mesh within an uploaded 3D model and its semantic assignment."""

    __tablename__ = "mesh_components"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    drone_model_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("drone_models.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mesh_name: Mapped[str] = mapped_column(String(128), nullable=False)
    mesh_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    semantic_label: Mapped[str] = mapped_column(String(64), nullable=False, default="Unassigned")
    vertex_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    face_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    assignment_source: Mapped[str] = mapped_column(String(24), nullable=False, default="manual")

    project = relationship("Project", back_populates="components")
    drone_model = relationship("DroneModel", back_populates="components")
