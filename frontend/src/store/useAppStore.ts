import { create } from "zustand";
import { projectService } from "../services/projectService";
import type {
  DashboardSummary,
  NavSection,
  Project,
  ProjectCreatePayload,
  ProjectUpdatePayload,
} from "../types/project";
import type { SystemStatus } from "../types/system";

export type AppTheme = "light" | "dark";

interface AppState {
  theme: AppTheme;
  activeSection: NavSection;
  activeProjectId: string | null;
  selectedSimulationRunId: string | null;
  dashboard: DashboardSummary | null;
  projects: Project[];
  systemStatus: SystemStatus | null;
  backendOnline: boolean;
  isLoading: boolean;
  error: string | null;
  isCreateModalOpen: boolean;

  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  setActiveSection: (section: NavSection) => void;
  setActiveProjectId: (projectId: string | null) => void;
  setSelectedSimulationRunId: (runId: string | null) => void;
  setCreateModalOpen: (open: boolean) => void;
  clearError: () => void;

  fetchInitialData: () => Promise<void>;
  refreshDashboardAndProjects: () => Promise<void>;
  createProject: (payload: ProjectCreatePayload) => Promise<Project>;
  updateProject: (id: string, payload: ProjectUpdatePayload) => Promise<Project>;
  duplicateProject: (id: string) => Promise<Project>;
  deleteProject: (id: string) => Promise<void>;
  reopenProject: (id: string, targetSection?: NavSection) => void;
}

const ACTIVE_PROJECT_STORAGE_KEY = "aerosim.activeProjectId";
const THEME_STORAGE_KEY = "aerosim.theme";

function applyDocumentTheme(theme: AppTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

const initialTheme: AppTheme =
  typeof localStorage !== "undefined" && localStorage.getItem(THEME_STORAGE_KEY) === "dark"
    ? "dark"
    : "light";
applyDocumentTheme(initialTheme);

export const useAppStore = create<AppState>((set, get) => ({
  theme: initialTheme,
  activeSection: "dashboard",
  activeProjectId: localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY),
  selectedSimulationRunId: null,
  dashboard: null,
  projects: [],
  systemStatus: null,
  backendOnline: false,
  isLoading: false,
  error: null,
  isCreateModalOpen: false,

  setTheme: (theme) => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    applyDocumentTheme(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: AppTheme = get().theme === "dark" ? "light" : "dark";
    get().setTheme(next);
  },

  setActiveSection: (section) => set({ activeSection: section }),

  setActiveProjectId: (projectId) => {
    if (projectId) {
      localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
    } else {
      localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    }
    set({ activeProjectId: projectId, selectedSimulationRunId: null });
  },

  setSelectedSimulationRunId: (runId) => set({ selectedSimulationRunId: runId }),

  setCreateModalOpen: (open) => set({ isCreateModalOpen: open }),
  clearError: () => set({ error: null }),

  fetchInitialData: async () => {
    set({ isLoading: true, error: null });
    try {
      const [dashboard, projects, systemStatus] = await Promise.all([
        projectService.getDashboard(),
        projectService.listProjects(),
        projectService.getSystemStatus(),
      ]);

      const currentActive = get().activeProjectId;
      const validActive =
        currentActive && projects.some((p) => p.id === currentActive)
          ? currentActive
          : null;

      if (!validActive) {
        localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
      }

      set({
        dashboard,
        projects,
        systemStatus,
        activeProjectId: validActive,
        backendOnline: true,
        isLoading: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to connect to AeroSim backend.";
      set({
        backendOnline: false,
        isLoading: false,
        error: message,
      });
    }
  },

  refreshDashboardAndProjects: async () => {
    try {
      const [dashboard, projects] = await Promise.all([
        projectService.getDashboard(),
        projectService.listProjects(),
      ]);
      set({ dashboard, projects, backendOnline: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to refresh project data.";
      set({ error: message });
    }
  },

  createProject: async (payload) => {
    const created = await projectService.createProject(payload);
    localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, created.id);
    await get().refreshDashboardAndProjects();
    set({ activeProjectId: created.id, isCreateModalOpen: false });
    return created;
  },

  updateProject: async (id, payload) => {
    const updated = await projectService.updateProject(id, payload);
    await get().refreshDashboardAndProjects();
    return updated;
  },

  duplicateProject: async (id) => {
    const duplicated = await projectService.duplicateProject(id);
    await get().refreshDashboardAndProjects();
    return duplicated;
  },

  deleteProject: async (id) => {
    await projectService.deleteProject(id);
    if (get().activeProjectId === id) {
      localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
      set({ activeProjectId: null });
    }
    await get().refreshDashboardAndProjects();
  },

  reopenProject: (id, targetSection = "model-workspace") => {
    localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, id);
    set({ activeProjectId: id, activeSection: targetSection });
  },
}));
