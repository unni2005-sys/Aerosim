import importlib.util
import platform
import shutil
from fastapi import APIRouter
from pydantic import BaseModel

from app.config import settings

router = APIRouter(prefix="/system", tags=["system"])


class SolverCapability(BaseModel):
    name: str
    available: bool
    detail: str


class SystemStatusResponse(BaseModel):
    app_name: str
    version: str
    python_version: str
    database_engine: str
    unit_system: str
    data_directory: str
    capabilities: list[SolverCapability]
    disclaimer: str


def _has_module(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


@router.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "aerosim-backend", "version": settings.app_version}


@router.get("/status", response_model=SystemStatusResponse)
def get_system_status() -> SystemStatusResponse:
    db_engine = "PostgreSQL" if settings.database_url.startswith("postgresql") else "SQLite"
    ccx_path = shutil.which("ccx")
    jsbsim_available = _has_module("jsbsim") or shutil.which("JSBSim") is not None

    capabilities = [
        SolverCapability(
            name="NumPy / SciPy Numerical Engine",
            available=_has_module("numpy") and _has_module("scipy"),
            detail="Installed" if (_has_module("numpy") and _has_module("scipy")) else "Scheduled in Phase 4-5",
        ),
        SolverCapability(
            name="Trimesh 3D Processor",
            available=_has_module("trimesh"),
            detail="Installed" if _has_module("trimesh") else "Scheduled in Phase 2",
        ),
        SolverCapability(
            name="CalculiX FEA Binary (ccx)",
            available=ccx_path is not None,
            detail=ccx_path if ccx_path else "Not detected on PATH (Phase 6 will use SciPy beam/frame FEM + optional ccx)",
        ),
        SolverCapability(
            name="JSBSim Flight Dynamics",
            available=jsbsim_available,
            detail="Available" if jsbsim_available else "Not installed (Phase 5 uses custom 6-DOF rigid-body quadcopter solver)",
        ),
        SolverCapability(
            name="PDF Report Engine",
            available=_has_module("reportlab"),
            detail="Installed" if _has_module("reportlab") else "Scheduled in Phase 8",
        ),
    ]

    return SystemStatusResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        python_version=platform.python_version(),
        database_engine=db_engine,
        unit_system="SI (m, kg, s, N, V, A)",
        data_directory=str(settings.data_dir),
        capabilities=capabilities,
        disclaimer=(
            "AeroSim provides engineering pre-screening simulations under documented mathematical assumptions. "
            "Simulated PASS results do not certify a real-world UAV as airworthy or flight-safe."
        ),
    )
