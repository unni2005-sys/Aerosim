export type DroneType =
  | "Tricopter"
  | "Quadcopter"
  | "Pentacopter"
  | "Hexacopter"
  | "Octocopter"
  | "Fixed-Wing VTOL"
  | "Custom UAV";

export type TestStatus = "NOT_RUN" | "PASS" | "FAIL" | "WARNING";

export type NavSection =
  | "dashboard"
  | "projects"
  | "model-workspace"
  | "parameters"
  | "test-laboratory"
  | "results"
  | "fly-drone"
  | "failure-analysis"
  | "reports";

export interface ProjectSimulationSummary {
  id: string;
  overall_status: TestStatus;
  total_tests: number;
  passed_tests: number;
  failed_tests: number;
  warning_tests: number;
  execution_time_ms: number;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  drone_type: DroneType;
  description: string | null;
  status: TestStatus;
  thumbnail_url: string | null;
  has_model: boolean;
  model_file_name: string | null;
  has_parameters: boolean;
  parameters_validated: boolean;
  simulation_count: number;
  recent_simulations: ProjectSimulationSummary[];
  created_at: string;
  updated_at: string;
}

export interface RecentSimulationEntry {
  id: string;
  project_id: string;
  project_name: string;
  drone_type: string;
  overall_status: TestStatus;
  total_tests: number;
  passed_tests: number;
  failed_tests: number;
  warning_tests: number;
  execution_time_ms: number;
  created_at: string;
}

export interface DashboardSummary {
  total_projects: number;
  total_simulations: number;
  passed_tests: number;
  failed_tests: number;
  warning_count: number;
  recent_projects: Project[];
  recent_simulations: RecentSimulationEntry[];
}

export interface ProjectCreatePayload {
  name: string;
  drone_type: DroneType;
  description?: string | null;
  include_builtin_setup?: boolean;
}

export interface ProjectUpdatePayload {
  name?: string;
  drone_type?: DroneType;
  description?: string | null;
}
