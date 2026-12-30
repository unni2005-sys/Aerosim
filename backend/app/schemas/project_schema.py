from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field, field_validator


class DroneType(str, Enum):
    TRICOPTER = "Tricopter"
    QUADCOPTER = "Quadcopter"
    PENTACOPTER = "Pentacopter"
    HEXACOPTER = "Hexacopter"
    OCTOCOPTER = "Octocopter"
    FIXED_WING_VTOL = "Fixed-Wing VTOL"
    CUSTOM_UAV = "Custom UAV"


class TestStatus(str, Enum):
    NOT_RUN = "NOT_RUN"
    PASS = "PASS"
    FAIL = "FAIL"
    WARNING = "WARNING"


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    drone_type: DroneType = DroneType.QUADCOPTER
    description: str | None = Field(default=None, max_length=2000)
    include_builtin_setup: bool = False

    @field_validator("name")
    @classmethod
    def strip_and_validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Project name must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    drone_type: DroneType | None = None
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def strip_and_validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Project name must contain at least 2 non-whitespace characters.")
        return cleaned


class ProjectSimulationSummary(BaseModel):
    id: str
    overall_status: str
    total_tests: int
    passed_tests: int
    failed_tests: int
    warning_tests: int
    execution_time_ms: float
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectRead(BaseModel):
    id: str
    name: str
    drone_type: str
    description: str | None
    status: str
    thumbnail_url: str | None
    has_model: bool = False
    model_file_name: str | None = None
    has_parameters: bool = False
    parameters_validated: bool = False
    simulation_count: int = 0
    recent_simulations: list[ProjectSimulationSummary] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RecentSimulationEntry(BaseModel):
    id: str
    project_id: str
    project_name: str
    drone_type: str
    overall_status: str
    total_tests: int
    passed_tests: int
    failed_tests: int
    warning_tests: int
    execution_time_ms: float
    created_at: datetime


class DashboardSummary(BaseModel):
    total_projects: int
    total_simulations: int
    passed_tests: int
    failed_tests: int
    warning_count: int
    recent_projects: list[ProjectRead]
    recent_simulations: list[RecentSimulationEntry]
