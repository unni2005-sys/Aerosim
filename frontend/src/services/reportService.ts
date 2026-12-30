import { apiRequest, resolveApiUrl } from "./apiClient";

export interface DeterministicRecommendation {
  test_code: string;
  severity: string;
  identified_problem: string;
  root_cause: string;
  affected_component: string;
  supporting_numerical_result: string;
  suggested_modification: string;
  expected_effect: string;
  limitations_and_assumptions: string;
}

export interface RecommendationsResponse {
  simulation_run_id: string | null;
  overall_status?: string;
  recommendations: DeterministicRecommendation[];
}

export interface ConfigurationComparisonRow {
  configuration_id: string;
  name: string;
  is_active: boolean;
  is_validated: boolean;
  metric_source: "simulation_run" | "analytical_preview" | "untested";
  total_weight_kg: number | null;
  max_thrust_n: number | null;
  thrust_to_weight_ratio: number | null;
  battery_capacity_mah: number | null;
  estimated_endurance_min: number | null;
  structural_safety_factor: number | null;
  payload_margin_kg: number | null;
  failed_tests: number | null;
  deltas_vs_baseline: Record<string, number | null>;
}

export interface ConfigurationComparisonResponse {
  baseline_configuration_id: string | null;
  configurations: ConfigurationComparisonRow[];
}

export const reportService = {
  getRecommendations(
    projectId: string,
    runId?: string | null
  ): Promise<RecommendationsResponse> {
    const qs = runId ? `?run_id=${encodeURIComponent(runId)}` : "";
    return apiRequest<RecommendationsResponse>(
      `/projects/${projectId}/recommendations${qs}`
    );
  },

  compareConfigurations(projectId: string): Promise<ConfigurationComparisonResponse> {
    return apiRequest<ConfigurationComparisonResponse>(
      `/projects/${projectId}/configurations/compare`
    );
  },

  getPdfDownloadUrl(projectId: string, runId?: string | null): string {
    const qs = runId ? `?run_id=${encodeURIComponent(runId)}` : "";
    return resolveApiUrl(`/projects/${projectId}/reports/pdf${qs}`);
  },
};
