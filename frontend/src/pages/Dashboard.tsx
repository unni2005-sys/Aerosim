import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Copy,
  Edit3,
  FolderOpen,
  History,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { resolveApiUrl } from "../services/apiClient";
import type { Project } from "../types/project";
import { StatusBadge } from "../components/layout/StatusBadge";
import { EditProjectModal } from "../components/projects/EditProjectModal";
import { DeleteConfirmModal } from "../components/projects/DeleteConfirmModal";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function Dashboard() {
  const {
    dashboard,
    isLoading,
    setCreateModalOpen,
    reopenProject,
    duplicateProject,
    deleteProject,
    setActiveSection,
    activeProjectId,
    projects,
  } = useAppStore();

  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const totalProjects = dashboard?.total_projects ?? 0;
  const totalSimulations = dashboard?.total_simulations ?? 0;
  const passedTests = dashboard?.passed_tests ?? 0;
  const failedTests = dashboard?.failed_tests ?? 0;
  const warningCount = dashboard?.warning_count ?? 0;
  const recentProjects = dashboard?.recent_projects ?? [];
  const recentSimulations = dashboard?.recent_simulations ?? [];

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Welcome to AeroSim
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Test your drone design virtually before building or flying it.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection("projects")}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View All ({totalProjects})
          </button>
        </div>
      </div>

      {/* Simple 4-Step Guided Flow */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            How it works {activeProject ? `— Working on "${activeProject.name}"` : ""}
          </span>
          {!activeProject && (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Start a project →
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          {[
            {
              step: "1. Upload 3D Model",
              desc: "Drop an STL, OBJ, or GLB file",
              section: "model-workspace" as const,
              done: Boolean(activeProject?.has_model),
            },
            {
              step: "2. Enter Drone Specs",
              desc: "Weight, motors, battery & goals",
              section: "parameters" as const,
              done: Boolean(activeProject?.parameters_validated),
            },
            {
              step: "3. Run Safety Tests",
              desc: "Check lift, battery, wind & frame",
              section: "test-laboratory" as const,
              done: Boolean(activeProject && activeProject.simulation_count > 0),
            },
            {
              step: "4. See 3D Replay & PDF",
              desc: "Watch failure animations & export",
              section: "failure-analysis" as const,
              done: Boolean(activeProject && activeProject.simulation_count > 0),
            },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => setActiveSection(item.section)}
              className={`rounded-lg border p-3 text-left transition ${
                item.done
                  ? "border-emerald-200 bg-emerald-50/50 hover:border-emerald-300"
                  : "border-slate-200 bg-slate-50/60 hover:border-blue-300 hover:bg-blue-50/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">{item.step}</span>
                {item.done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">{item.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Simple Stats Row */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Simulations Run</span>
            <Activity className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{totalSimulations}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tests Passed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{passedTests}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tests Failed</span>
            <XCircle className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-red-600">{failedTests}</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Warnings</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">{warningCount}</div>
        </div>
      </section>

      {/* Projects & Recent Runs */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Recent Projects */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Your Drone Projects</h2>
            <span className="text-xs text-slate-500">{recentProjects.length} recent</span>
          </div>

          {isLoading && !dashboard ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading projects...</div>
          ) : recentProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <Box className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">No projects yet</h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Create your first drone project to upload a 3D model, enter specs, and run safety tests.
              </p>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="mt-4 flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Create First Project
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentProjects.map((project) => (
                <div
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                      {project.thumbnail_url ? (
                        <img
                          src={resolveApiUrl(project.thumbnail_url)}
                          alt={project.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Box
                          className={`h-5 w-5 ${
                            project.has_model ? "text-blue-600" : "text-slate-400"
                          }`}
                        />
                      )}
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => reopenProject(project.id)}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {project.name}
                      </button>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {project.drone_type} •{" "}
                        {project.model_file_name ? project.model_file_name : "No 3D model yet"} •{" "}
                        Updated {formatTimestamp(project.updated_at)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={project.status} compact />
                    <button
                      type="button"
                      onClick={() => reopenProject(project.id)}
                      title="Open project"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
                    >
                      <span className="flex items-center gap-1">
                        <FolderOpen className="h-3.5 w-3.5" />
                        Open
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProject(project)}
                      title="Edit"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void duplicateProject(project.id)}
                      title="Duplicate"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingProject(project)}
                      title="Delete"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Test Runs */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
            <History className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">Recent Test Runs</h2>
          </div>

          {recentSimulations.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
              <Activity className="h-6 w-6 text-slate-300" />
              <p className="mt-2 text-xs font-medium text-slate-600">No tests run yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Your test history will appear here after you run a test suite.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentSimulations.map((sim) => (
                <li key={sim.id} className="px-5 py-3 hover:bg-slate-50">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => reopenProject(sim.project_id, "results")}
                      className="truncate text-xs font-semibold text-slate-800 hover:text-blue-600"
                    >
                      {sim.project_name}
                    </button>
                    <StatusBadge status={sim.overall_status} compact />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {sim.passed_tests} passed, {sim.failed_tests} failed, {sim.warning_tests} warnings
                    </span>
                    <span>{formatTimestamp(sim.created_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <EditProjectModal project={editingProject} onClose={() => setEditingProject(null)} />
      <DeleteConfirmModal
        project={deletingProject}
        onCancel={() => setDeletingProject(null)}
        onConfirm={deleteProject}
      />
    </div>
  );
}
