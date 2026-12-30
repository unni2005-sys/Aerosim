import { type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Box,
  Compass,
  FileText,
  FlaskConical,
  FolderKanban,
  Gamepad2,
  LayoutDashboard,
  Moon,
  Plus,
  Sliders,
  Sun,
} from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import type { NavSection } from "../../types/project";
import { StatusBadge } from "./StatusBadge";

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "model-workspace", label: "3D Model", icon: Box },
  { id: "parameters", label: "Drone Specs", icon: Sliders },
  { id: "test-laboratory", label: "Run Tests", icon: FlaskConical },
  { id: "results", label: "Test Results", icon: Activity },
  { id: "fly-drone", label: "Virtual Test", icon: Gamepad2 },
  { id: "failure-analysis", label: "Failure Replay", icon: AlertTriangle },
  { id: "reports", label: "Reports", icon: FileText },
];

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const {
    theme,
    toggleTheme,
    activeSection,
    setActiveSection,
    activeProjectId,
    projects,
    setActiveProjectId,
    setCreateModalOpen,
    error,
    clearError,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      {/* Clean White Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[15px] font-semibold tracking-tight text-slate-900">
                AeroSim
              </span>
              <span className="ml-2 hidden text-[13px] text-slate-500 sm:inline">
                Drone Simulation
              </span>
            </div>
          </div>

          <div className="hidden h-5 w-px bg-slate-200 md:block" />

          {/* Simple Project Switcher */}
          {projects.length > 0 && (
            <div className="hidden items-center gap-2 md:flex">
              <span className="text-[13px] text-slate-500">Current Drone:</span>
              <select
                value={activeProjectId ?? ""}
                onChange={(e) => setActiveProjectId(e.target.value || null)}
                className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[13px] font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
              >
                <option value="">Select a project...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.drone_type})
                  </option>
                ))}
              </select>
              {activeProject && <StatusBadge status={activeProject.status} compact />}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-4 w-4 text-amber-500" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-500" />
                <span>Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-[13px] font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>New Drone Project</span>
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Clean Sidebar */}
        <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-slate-200 bg-white">
          <nav className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] transition ${
                        isActive
                          ? "bg-blue-50 font-semibold text-blue-700"
                          : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? "text-blue-600" : "text-slate-400"
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Simple Safety Note */}
          <div className="border-t border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] leading-relaxed text-slate-500">
              <span className="font-semibold text-slate-700">Note:</span> Simulations help spot design issues early and do not certify real-world flight safety.
            </p>
          </div>
        </aside>

        {/* Page Area */}
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50">
          {error && (
            <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={clearError}
                className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium hover:bg-red-100"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="flex-1 p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
