import { apiRequest } from "./apiClient";
import type {
  DroneConfiguration,
  DroneConfigurationPayload,
  MaterialPreset,
  ValidationReport,
} from "../types/parameters";

export const parameterService = {
  getMaterials(): Promise<MaterialPreset[]> {
    return apiRequest<MaterialPreset[]>("/parameters/materials");
  },

  listConfigurations(projectId: string): Promise<DroneConfiguration[]> {
    return apiRequest<DroneConfiguration[]>(`/projects/${projectId}/configurations`);
  },

  createConfiguration(
    projectId: string,
    payload: DroneConfigurationPayload
  ): Promise<DroneConfiguration> {
    return apiRequest<DroneConfiguration>(`/projects/${projectId}/configurations`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateConfiguration(
    projectId: string,
    configId: string,
    payload: Partial<DroneConfigurationPayload>
  ): Promise<DroneConfiguration> {
    return apiRequest<DroneConfiguration>(
      `/projects/${projectId}/configurations/${configId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  activateConfiguration(projectId: string, configId: string): Promise<DroneConfiguration> {
    return apiRequest<DroneConfiguration>(
      `/projects/${projectId}/configurations/${configId}/activate`,
      { method: "POST" }
    );
  },

  validateConfiguration(projectId: string, configId: string): Promise<ValidationReport> {
    return apiRequest<ValidationReport>(
      `/projects/${projectId}/configurations/${configId}/validate`,
      { method: "POST" }
    );
  },

  deleteConfiguration(projectId: string, configId: string): Promise<void> {
    return apiRequest<void>(`/projects/${projectId}/configurations/${configId}`, {
      method: "DELETE",
    });
  },
};
