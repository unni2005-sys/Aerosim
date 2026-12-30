import time
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import DroneConfiguration, Project, SimulationRun, TestResult
from app.schemas.simulation_schema import RunTestSuiteRequest
from app.services.validation_service import validate_drone_configuration
from app.simulation.battery import run_battery_analysis
from app.simulation.common import EngineeringTestOutput
from app.simulation.flight_dynamics import run_flight_stability_analysis
from app.simulation.payload import run_payload_analysis
from app.simulation.structural import run_structural_analysis
from app.simulation.thrust import run_thrust_analysis
from app.simulation.wind import run_wind_analysis

ALL_TEST_CODES = ["TEST_01", "TEST_02", "TEST_03", "TEST_04", "TEST_05", "TEST_06"]


class SimulationExecutionError(ValueError):
    """Raised when configuration cannot execute requested tests."""


def execute_test_suite(
    db: Session,
    project: Project,
    config: DroneConfiguration,
    request: RunTestSuiteRequest,
) -> SimulationRun:
    """
    Validate readiness, execute selected automated tests, persist SimulationRun + TestResults,
    and update Project.status deterministically.
    """
    config_dict = {
        "name": config.name,
        "general_params": config.general_params,
        "structural_params": config.structural_params,
        "motor_params": config.motor_params,
        "propeller_params": config.propeller_params,
        "battery_params": config.battery_params,
        "flight_params": config.flight_params,
    }

    report = validate_drone_configuration(
        config.general_params,
        config.structural_params,
        config.motor_params,
        config.propeller_params,
        config.battery_params,
        config.flight_params,
    )

    if report.errors:
        raise SimulationExecutionError(
            "Configuration contains validation errors: " + " | ".join(report.errors)
        )

    readiness_map = {item.test_code: item for item in report.test_readiness}
    requested_codes = [c for c in request.selected_tests if c in ALL_TEST_CODES]
    if not requested_codes:
        raise SimulationExecutionError("Select at least one valid engineering test (TEST_01..TEST_06).")

    unready = [
        f"{code} (missing: {', '.join(readiness_map[code].missing_fields)})"
        for code in requested_codes
        if not readiness_map[code].ready
    ]
    if unready:
        raise SimulationExecutionError(
            "Cannot execute tests with missing required inputs: " + "; ".join(unready)
        )

    pid_dict = request.pid_overrides.model_dump(exclude_none=True) if request.pid_overrides else None

    runners = {
        "TEST_01": lambda: run_structural_analysis(config_dict),
        "TEST_02": lambda: run_thrust_analysis(config_dict),
        "TEST_03": lambda: run_battery_analysis(config_dict),
        "TEST_04": lambda: run_wind_analysis(config_dict, wind_override_m_s=request.wind_override_m_s),
        "TEST_05": lambda: run_flight_stability_analysis(config_dict, pid_overrides=pid_dict),
        "TEST_06": lambda: run_payload_analysis(config_dict),
    }

    start_ns = time.perf_counter_ns()
    outputs: list[EngineeringTestOutput] = []
    for code in ALL_TEST_CODES:
        if code in requested_codes:
            outputs.append(runners[code]())
        else:
            meta = readiness_map[code]
            outputs.append(
                EngineeringTestOutput(
                    test_code=code,
                    test_name=meta.test_name,
                    objective="Test deselected for this run.",
                    engineering_model="Not executed",
                    status="NOT_RUN",
                    severity="NONE",
                    numerical_results={},
                    acceptance_criteria={},
                )
            )
    elapsed_ms = (time.perf_counter_ns() - start_ns) / 1e6

    executed = [o for o in outputs if o.status != "NOT_RUN"]
    passed_count = sum(1 for o in executed if o.status == "PASS")
    failed_count = sum(1 for o in executed if o.status == "FAIL")
    warning_count = sum(1 for o in executed if o.status == "WARNING")

    if failed_count > 0:
        overall_status = "FAIL"
    elif warning_count > 0:
        overall_status = "WARNING"
    elif passed_count > 0:
        overall_status = "PASS"
    else:
        overall_status = "NOT_RUN"

    sim_run = SimulationRun(
        project_id=project.id,
        configuration_id=config.id,
        overall_status=overall_status,
        total_tests=len(executed),
        passed_tests=passed_count,
        failed_tests=failed_count,
        warning_tests=warning_count,
        execution_time_ms=round(elapsed_ms, 2),
        config_snapshot=config_dict,
    )
    db.add(sim_run)
    db.flush()

    for out in outputs:
        num_payload = dict(out.numerical_results)
        if out.assumptions:
            num_payload["assumptions"] = out.assumptions

        tr = TestResult(
            simulation_run_id=sim_run.id,
            test_code=out.test_code,
            test_name=out.test_name,
            objective=out.objective,
            engineering_model=out.engineering_model,
            status=out.status,
            severity=out.severity,
            numerical_results=num_payload,
            acceptance_criteria=out.acceptance_criteria,
            failure_explanation=out.failure_explanation,
            recommendations=out.recommendations,
            timeseries_data=out.timeseries_data,
            failure_replay_data=out.failure_replay_data,
        )
        db.add(tr)

    project.status = overall_status
    db.commit()
    db.expire_all()

    saved = db.scalar(
        select(SimulationRun)
        .where(SimulationRun.id == sim_run.id)
        .options(selectinload(SimulationRun.test_results))
    )
    assert saved is not None
    return saved
