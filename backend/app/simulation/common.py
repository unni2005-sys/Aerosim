from dataclasses import dataclass, field
import math

GRAVITY_M_S2 = 9.80665
SEA_LEVEL_AIR_DENSITY_KG_M3 = 1.225


def isa_air_density(altitude_m: float) -> float:
    """
    International Standard Atmosphere (ISA) tropospheric air density (0 to 11,000 m),
    clamped safely above 11 km using isothermal stratospheric decay.
    """
    h = max(0.0, float(altitude_m))
    t0 = 288.15
    lapse = 0.0065
    g0 = GRAVITY_M_S2
    r_air = 287.058

    if h <= 11000.0:
        t = t0 - lapse * h
        return SEA_LEVEL_AIR_DENSITY_KG_M3 * ((t / t0) ** ((g0 / (r_air * lapse)) - 1.0))

    rho_11k = SEA_LEVEL_AIR_DENSITY_KG_M3 * (
        ((t0 - lapse * 11000.0) / t0) ** ((g0 / (r_air * lapse)) - 1.0)
    )
    t_11k = t0 - lapse * 11000.0
    return rho_11k * math.exp(-g0 * (h - 11000.0) / (r_air * t_11k))


@dataclass
class EngineeringTestOutput:
    test_code: str
    test_name: str
    objective: str
    engineering_model: str
    status: str  # PASS | FAIL | WARNING | UNAVAILABLE | NOT_RUN
    severity: str  # NONE | LOW | MEDIUM | HIGH | CRITICAL
    numerical_results: dict
    acceptance_criteria: dict
    assumptions: list[str] = field(default_factory=list)
    failure_explanation: str | None = None
    recommendations: list[dict] = field(default_factory=list)
    timeseries_data: dict | None = None
    failure_replay_data: dict | None = None
