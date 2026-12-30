import { apiRequest } from "./apiClient";
import type {
  DashboardSummary,
  Project,
  ProjectCreatePayload,
  ProjectUpdatePayload,
} from "../types/project";
import type { SystemStatus } from "../types/system";

export const projectService = {
  getDashboard(): Promise<DashboardSummary> {
    return apiRequest<DashboardSummary>("/dashboard");
  },

  listProjects(params?: { search?: string; status?: string }): Promise<Project[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.status && params.status !== "ALL") query.set("status", params.status);
    const qs = query.toString();
    return apiRequest<Project[]>(`/projects${qs ? `?${qs}` : ""}`);
  },

  getProject(id: string): Promise<Project> {
    return apiRequest<Project>(`/projects/${id}`);
  },

  createProject(payload: ProjectCreatePayload): Promise<Project> {
    return apiRequest<Project>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProject(id: string, payload: ProjectUpdatePayload): Promise<Project> {
    return apiRequest<Project>(`/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  duplicateProject(id: string, name?: string): Promise<Project> {
    return apiRequest<Project>(`/projects/${id}/duplicate`, {
      method: "POST",
      body: JSON.stringify(name ? { name } : {}),
    });
  },

  deleteProject(id: string): Promise<void> {
    return apiRequest<void>(`/projects/${id}`, {
      method: "DELETE",
    });
  },

  getSystemStatus(): Promise<SystemStatus> {
    return apiRequest<SystemStatus>("/system/status");
  },
};
