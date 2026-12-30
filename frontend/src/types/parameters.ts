export type ArmCrossSectionType = "hollow_tube" | "solid_rect" | "hollow_rect";
export type RotationDirection = "CW" | "CCW";
export type BatteryChemistry = "LiPo" | "Li-Ion" | "LiFePO4" | "Solid-State" | "Custom";

export interface GeneralParams {
  drone_name?: string | null;
  drone_type?: string | null;
  number_of_motors?: number | null;
  total_mass_kg?: number | null;
  arm_length_m?: number | null;
  frame_width_m?: number | null;
  frame_length_m?: number | null;
  frame_height_m?: number | null;
  overall_dimensions_m?: [number, number, number] | null;
  center_of_gravity_m?: [number, number, number] | null;
  max_operating_altitude_m?: number | null;
  intended_payload_kg?: number | null;
}

export interface StructuralParams {
  frame_material?: string | null;
  is_anisotropic: boolean;
  material_assumption_note?: string | null;
  density_kg_m3?: number | null;
  youngs_modulus_pa?: number | null;
  poissons_ratio?: number | null;
  yield_strength_pa?: number | null;
  ultimate_tensile_strength_pa?: number | null;
  allowable_deformation_m?: number | null;
  safety_factor_requirement?: number | null;
  arm_cross_section_type: ArmCrossSectionType;
  arm_outer_diameter_m?: number | null;
  arm_wall_thickness_m?: number | null;
}

export interface MotorSpec {
  motor_index: number;
  label: string;
  model_name?: string | null;
  max_thrust_n?: number | null;
  max_rpm?: number | null;
  max_current_a?: number | null;
  max_voltage_v?: number | null;
  power_rating_w?: number | null;
  max_torque_nm?: number | null;
  kv_rating?: number | null;
}

export interface PropellerParams {
  diameter_m?: number | null;
  pitch_m?: number | null;
  number_of_blades?: number | null;
  propeller_mass_kg?: number | null;
  rotation_directions?: RotationDirection[] | null;
  thrust_coefficient?: number | null;
  power_coefficient?: number | null;
}

export interface BatteryParams {
  chemistry?: BatteryChemistry | null;
  cell_count?: number | null;
  nominal_voltage_v?: number | null;
  max_voltage_v?: number | null;
  min_operating_voltage_v?: number | null;
  capacity_mah?: number | null;
  max_continuous_discharge_c?: number | null;
  internal_resistance_ohm?: number | null;
}

export interface FlightParams {
  max_desired_velocity_m_s?: number | null;
  max_desired_altitude_m?: number | null;
  max_operating_payload_kg?: number | null;
  target_flight_duration_min?: number | null;
  wind_operating_limit_m_s?: number | null;
}

export interface TestReadinessItem {
  test_code: string;
  test_name: string;
  ready: boolean;
  missing_fields: string[];
}

export interface ValidationReport {
  is_valid: boolean;
  errors: string[];
  warnings: string[];
  test_readiness: TestReadinessItem[];
}

export interface DroneConfiguration {
  id: string;
  project_id: string;
  name: string;
  is_active: boolean;
  unit_system: string;
  general_params: GeneralParams | null;
  structural_params: StructuralParams | null;
  motor_params: MotorSpec[] | null;
  propeller_params: PropellerParams | null;
  battery_params: BatteryParams | null;
  flight_params: FlightParams | null;
  is_validated: boolean;
  validation_errors: string[];
  validation_report: ValidationReport | null;
  created_at: string;
  updated_at: string;
}

export interface MaterialPreset {
  id: string;
  name: string;
  density_kg_m3: number;
  youngs_modulus_pa: number;
  poissons_ratio: number;
  yield_strength_pa: number;
  ultimate_tensile_strength_pa: number;
  is_anisotropic: boolean;
  assumption_note: string;
}

export interface DroneConfigurationPayload {
  name: string;
  unit_system?: string;
  general_params?: GeneralParams | null;
  structural_params?: StructuralParams | null;
  motor_params?: MotorSpec[] | null;
  propeller_params?: PropellerParams | null;
  battery_params?: BatteryParams | null;
  flight_params?: FlightParams | null;
  activate?: boolean;
}
