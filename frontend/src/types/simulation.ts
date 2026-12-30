import type { TestStatus } from "./project";

export type FailureSeverity = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface PidOverrides {
  kp_alt?: number;
  ki_alt?: number;
  kd_alt?: number;
  kp_att?: number;
  kd_att?: number;
  kp_yaw?: number;
  kd_yaw?: number;
}

export interface RunTestSuitePayload {
  configuration_id?: string | null;
  selected_tests?: string[];
  pid_overrides?: PidOverrides | null;
  wind_override_m_s?: number | null;
}

export interface RecommendationItem {
  problem: string;
  affected_component: string;
  suggested_modification: string;
  expected_effect: string;
}

export interface TestResult {
  id: string;
  test_code: string;
  test_name: string;
  objective: string;
  engineering_model: string;
  status: TestStatus;
  severity: FailureSeverity;
  numerical_results: Record<string, unknown> | null;
  acceptance_criteria: Record<string, unknown> | null;
  failure_explanation: string | null;
  recommendations: RecommendationItem[] | null;
  timeseries_data: Record<string, unknown> | null;
  failure_replay_data: Record<string, unknown> | null;
}

export interface SimulationRun {
  id: string;
  project_id: string;
  configuration_id: string | null;
  overall_status: TestStatus;
  total_tests: number;
  passed_tests: number;
  failed_tests: number;
  warning_tests: number;
  execution_time_ms: number;
  config_snapshot: Record<string, unknown> | null;
  created_at: string;
  test_results: TestResult[];
}

export type FailureScenarioCode =
  | "FAILURE_A"
  | "FAILURE_B"
  | "FAILURE_C"
  | "FAILURE_D"
  | "FAILURE_E";

export interface ArmNodeField {
  x_m: number;
  y_m: number;
  z_m: number;
  deflection_y_m: number;
  stress_mpa: number;
}

export interface ArmStressField {
  arm_index: number;
  label: string;
  angle_rad: number;
  tip_load_n: number;
  max_stress_mpa: number;
  max_deflection_mm: number;
  nodes: ArmNodeField[];
}

export interface FailureFrame {
  time_s: number;
  applied_load_n?: number;
  load_factor_g?: number;
  max_stress_mpa?: number;
  max_deformation_mm?: number;
  stress_ratio_yield?: number;
  stress_ratio_uts?: number;
  fractured?: boolean;
  arms_field?: ArmStressField[];
  x_m?: number;
  y_m?: number;
  z_m?: number;
  roll_deg?: number;
  pitch_deg?: number;
  yaw_deg?: number;
  vz_m_s?: number;
  vx_m_s?: number;
  total_thrust_n?: number;
  motor_thrusts_n?: number[];
  failed_motor_index?: number | null;
  stability_lost?: boolean;
  wind_speed_m_s?: number;
  required_thrust_n?: number;
  available_thrust_n?: number;
  available_continuous_thrust_n?: number;
  thrust_margin_n?: number;
  real_elapsed_min?: number;
  soc_pct?: number;
  voltage_v?: number;
  current_a?: number;
  low_voltage_warning?: boolean;
  payload_kg?: number;
  total_mass_kg?: number;
  continuous_twr?: number;
  arm_stress_mpa?: number;
  overloaded?: boolean;
}

export interface FailureSimulationPayload {
  scenario_code: FailureScenarioCode;
  scenario_name: string;
  duration_s: number;
  failure_occurred: boolean;
  failure_time_s: number | null;
  fracture_time_s?: number | null;
  motor_cut_time_s?: number | null;
  low_voltage_warning_time_s?: number | null;
  critical_component: string;
  solver_model: string;
  prediction_status: string;
  thresholds: Record<string, number>;
  frames: FailureFrame[];
}

export interface FailureSimulationRequest {
  scenario_code: FailureScenarioCode;
  configuration_id?: string | null;
  load_multiplier?: number | null;
  failed_motor_index?: number | null;
  failure_time_s?: number | null;
  wind_speed_m_s?: number | null;
  initial_soc_pct?: number | null;
  overload_payload_kg?: number | null;
}
