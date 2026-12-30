from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field


class SemanticComponentLabel(str, Enum):
    UNASSIGNED = "Unassigned"
    FRAME = "Frame"
    FRONT_LEFT_ARM = "Front-left arm"
    FRONT_RIGHT_ARM = "Front-right arm"
    REAR_LEFT_ARM = "Rear-left arm"
    REAR_RIGHT_ARM = "Rear-right arm"
    MOTOR = "Motor"
    PROPELLER = "Propeller"
    BATTERY = "Battery"
    PAYLOAD = "Payload"


class BoundingBoxRead(BaseModel):
    min: list[float]
    max: list[float]
    dimensions: list[float]
    center: list[float]


class MeshComponentRead(BaseModel):
    id: str
    project_id: str
    drone_model_id: str
    mesh_name: str
    mesh_index: int
    semantic_label: str
    vertex_count: int
    face_count: int
    assignment_source: str

    model_config = ConfigDict(from_attributes=True)


class DroneModelRead(BaseModel):
    id: str
    project_id: str
    file_name: str
    file_format: str
    file_size_bytes: int
    vertex_count: int
    face_count: int
    mesh_count: int
    bounding_box: BoundingBoxRead | None = None
    estimated_volume_m3: float | None = None
    scale_factor: float
    is_watertight: bool | None = None
    uploaded_at: datetime
    file_url: str
    components: list[MeshComponentRead] = Field(default_factory=list)
    geometry_note: str

    model_config = ConfigDict(from_attributes=True)


class ModelScaleUpdate(BaseModel):
    scale_factor: float = Field(..., gt=0.00001, le=10000.0)


class ComponentLabelUpdateItem(BaseModel):
    component_id: str
    semantic_label: SemanticComponentLabel


class ComponentLabelBulkUpdate(BaseModel):
    assignments: list[ComponentLabelUpdateItem] = Field(..., min_length=1)


# --- Phase 3: Physical & Engineering Parameter Schemas (SI Base Units) ---


class GeneralParams(BaseModel):
    drone_name: str | None = Field(default=None, max_length=120)
    drone_type: str | None = Field(default=None, max_length=64)
    number_of_motors: int | None = Field(default=None, ge=1, le=16)
    total_mass_kg: float | None = Field(default=None, gt=0.0, le=5000.0)
    arm_length_m: float | None = Field(default=None, gt=0.0, le=20.0)
    frame_width_m: float | None = Field(default=None, gt=0.0, le=30.0)
    frame_length_m: float | None = Field(default=None, gt=0.0, le=30.0)
    frame_height_m: float | None = Field(default=None, gt=0.0, le=10.0)
    overall_dimensions_m: list[float] | None = Field(default=None, min_length=3, max_length=3)
    center_of_gravity_m: list[float] | None = Field(default=None, min_length=3, max_length=3)
    max_operating_altitude_m: float | None = Field(default=None, ge=0.0, le=30000.0)
    intended_payload_kg: float | None = Field(default=None, ge=0.0, le=2000.0)


class ArmCrossSectionType(str, Enum):
    HOLLOW_TUBE = "hollow_tube"
    SOLID_RECT = "solid_rect"
    HOLLOW_RECT = "hollow_rect"


class StructuralParams(BaseModel):
    frame_material: str | None = Field(default=None, max_length=120)
    is_anisotropic: bool = False
    material_assumption_note: str | None = Field(default=None, max_length=500)
    density_kg_m3: float | None = Field(default=None, gt=0.0, le=30000.0)
    youngs_modulus_pa: float | None = Field(default=None, gt=0.0, le=2e12)
    poissons_ratio: float | None = Field(default=None, gt=0.0, lt=0.5)
    yield_strength_pa: float | None = Field(default=None, gt=0.0, le=1e10)
    ultimate_tensile_strength_pa: float | None = Field(default=None, gt=0.0, le=1e10)
    allowable_deformation_m: float | None = Field(default=None, gt=0.0, le=1.0)
    safety_factor_requirement: float | None = Field(default=None, ge=1.0, le=20.0)
    arm_cross_section_type: ArmCrossSectionType = ArmCrossSectionType.HOLLOW_TUBE
    arm_outer_diameter_m: float | None = Field(default=None, gt=0.0, le=0.5)
    arm_wall_thickness_m: float | None = Field(default=None, gt=0.0, le=0.1)


class MotorSpec(BaseModel):
    motor_index: int = Field(..., ge=1, le=16)
    label: str = Field(default="", max_length=64)
    model_name: str | None = Field(default=None, max_length=120)
    max_thrust_n: float | None = Field(default=None, gt=0.0, le=5000.0)
    max_rpm: float | None = Field(default=None, gt=0.0, le=200000.0)
    max_current_a: float | None = Field(default=None, gt=0.0, le=1000.0)
    max_voltage_v: float | None = Field(default=None, gt=0.0, le=200.0)
    power_rating_w: float | None = Field(default=None, gt=0.0, le=50000.0)
    max_torque_nm: float | None = Field(default=None, gt=0.0, le=200.0)
    kv_rating: float | None = Field(default=None, gt=0.0, le=50000.0)


class RotationDirection(str, Enum):
    CW = "CW"
    CCW = "CCW"


class PropellerParams(BaseModel):
    diameter_m: float | None = Field(default=None, gt=0.0, le=5.0)
    pitch_m: float | None = Field(default=None, gt=0.0, le=5.0)
    number_of_blades: int | None = Field(default=None, ge=1, le=8)
    propeller_mass_kg: float | None = Field(default=None, gt=0.0, le=5.0)
    rotation_directions: list[RotationDirection] | None = None
    thrust_coefficient: float | None = Field(default=None, gt=0.0, le=2.0)
    power_coefficient: float | None = Field(default=None, gt=0.0, le=2.0)


class BatteryChemistry(str, Enum):
    LIPO = "LiPo"
    LI_ION = "Li-Ion"
    LIFEPO4 = "LiFePO4"
    SOLID_STATE = "Solid-State"
    CUSTOM = "Custom"


class BatteryParams(BaseModel):
    chemistry: BatteryChemistry | None = None
    cell_count: int | None = Field(default=None, ge=1, le=32)
    nominal_voltage_v: float | None = Field(default=None, gt=0.0, le=200.0)
    max_voltage_v: float | None = Field(default=None, gt=0.0, le=250.0)
    min_operating_voltage_v: float | None = Field(default=None, gt=0.0, le=200.0)
    capacity_mah: float | None = Field(default=None, gt=0.0, le=500000.0)
    max_continuous_discharge_c: float | None = Field(default=None, gt=0.0, le=200.0)
    internal_resistance_ohm: float | None = Field(default=None, gt=0.0, le=10.0)


class FlightParams(BaseModel):
    max_desired_velocity_m_s: float | None = Field(default=None, gt=0.0, le=200.0)
    max_desired_altitude_m: float | None = Field(default=None, ge=0.0, le=30000.0)
    max_operating_payload_kg: float | None = Field(default=None, ge=0.0, le=2000.0)
    target_flight_duration_min: float | None = Field(default=None, gt=0.0, le=600.0)
    wind_operating_limit_m_s: float | None = Field(default=None, ge=0.0, le=60.0)


class TestReadinessItem(BaseModel):
    test_code: str
    test_name: str
    ready: bool
    missing_fields: list[str] = Field(default_factory=list)


class ValidationReport(BaseModel):
    is_valid: bool
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    test_readiness: list[TestReadinessItem] = Field(default_factory=list)


class DroneConfigurationCreate(BaseModel):
    name: str = Field(default="Baseline Configuration", min_length=1, max_length=120)
    unit_system: str = Field(default="SI", max_length=16)
    general_params: GeneralParams | None = None
    structural_params: StructuralParams | None = None
    motor_params: list[MotorSpec] | None = None
    propeller_params: PropellerParams | None = None
    battery_params: BatteryParams | None = None
    flight_params: FlightParams | None = None
    activate: bool = True


class DroneConfigurationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    unit_system: str | None = Field(default=None, max_length=16)
    general_params: GeneralParams | None = None
    structural_params: StructuralParams | None = None
    motor_params: list[MotorSpec] | None = None
    propeller_params: PropellerParams | None = None
    battery_params: BatteryParams | None = None
    flight_params: FlightParams | None = None


class DroneConfigurationRead(BaseModel):
    id: str
    project_id: str
    name: str
    is_active: bool
    unit_system: str
    general_params: dict | None = None
    structural_params: dict | None = None
    motor_params: list[dict] | None = None
    propeller_params: dict | None = None
    battery_params: dict | None = None
    flight_params: dict | None = None
    is_validated: bool
    validation_errors: list[str] = Field(default_factory=list)
    validation_report: ValidationReport | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DroneConfigurationSummary(BaseModel):
    id: str
    project_id: str
    name: str
    is_active: bool
    unit_system: str
    is_validated: bool
    validation_errors: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MaterialPreset(BaseModel):
    id: str
    name: str
    density_kg_m3: float
    youngs_modulus_pa: float
    poissons_ratio: float
    yield_strength_pa: float
    ultimate_tensile_strength_pa: float
    is_anisotropic: bool
    assumption_note: str
