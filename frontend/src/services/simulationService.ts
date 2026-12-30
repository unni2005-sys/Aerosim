import { apiRequest } from "./apiClient";
import type {
  FailureScenarioCode,
  FailureSimulationPayload,
  FailureSimulationRequest,
  RunTestSuitePayload,
  SimulationRun,
} from "../types/simulation";

export const simulationService = {
  runTestSuite(projectId: string, payload: RunTestSuitePayload = {}): Promise<SimulationRun> {
    return apiRequest<SimulationRun>(`/projects/${projectId}/tests/run`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  listProjectSimulations(projectId: string): Promise<SimulationRun[]> {
    return apiRequest<SimulationRun[]>(`/projects/${projectId}/simulations`);
  },

  getSimulationRun(runId: string): Promise<SimulationRun> {
    return apiRequest<SimulationRun>(`/simulations/${runId}`);
  },

  simulateFailure(
    projectId: string,
    payload: FailureSimulationRequest
  ): Promise<FailureSimulationPayload> {
    return apiRequest<FailureSimulationPayload>(`/projects/${projectId}/failures/simulate`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  saveFailureScreenshot(
    projectId: string,
    scenarioCode: FailureScenarioCode,
    dataUrl: string
  ): Promise<{ screenshot_url: string }> {
    return apiRequest<{ screenshot_url: string }>(
      `/projects/${projectId}/failures/screenshot`,
      {
        method: "POST",
        body: JSON.stringify({ scenario_code: scenarioCode, data_url: dataUrl }),
      }
    );
  },
};
