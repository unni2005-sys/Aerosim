from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class PidOverrides(BaseModel):
    kp_alt: float | None = Field(default=None, gt=0.0, le=500.0)
    ki_alt: float | None = Field(default=None, ge=0.0, le=200.0)
    kd_alt: float | None = Field(default=None, gt=0.0, le=500.0)
    kp_att: float | None = Field(default=None, gt=0.0, le=500.0)
    kd_att: float | None = Field(default=None, gt=0.0, le=200.0)
    kp_yaw: float | None = Field(default=None, gt=0.0, le=200.0)
    kd_yaw: float | None = Field(default=None, gt=0.0, le=200.0)


class RunTestSuiteRequest(BaseModel):
    configuration_id: str | None = None
    selected_tests: list[str] = Field(
        default_factory=lambda: [
            "TEST_01",
            "TEST_02",
            "TEST_03",
            "TEST_04",
            "TEST_05",
            "TEST_06",
        ]
    )
    pid_overrides: PidOverrides | None = None
    wind_override_m_s: float | None = Field(default=None, ge=0.0, le=60.0)


class TestResultRead(BaseModel):
    id: str
    test_code: str
    test_name: str
    objective: str
    engineering_model: str
    status: str
    severity: str
    numerical_results: dict | None = None
    acceptance_criteria: dict | None = None
    failure_explanation: str | None = None
    recommendations: list | None = None
    timeseries_data: dict | None = None
    failure_replay_data: dict | None = None

    model_config = ConfigDict(from_attributes=True)


class SimulationRunRead(BaseModel):
    id: str
    project_id: str
    configuration_id: str | None = None
    overall_status: str
    total_tests: int
    passed_tests: int
    failed_tests: int
    warning_tests: int
    execution_time_ms: float
    config_snapshot: dict | None = None
    created_at: datetime
    test_results: list[TestResultRead] = []

    model_config = ConfigDict(from_attributes=True)
