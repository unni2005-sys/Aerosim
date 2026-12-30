import { useMemo, useState } from "react";
import {
  Box,
  Copy,
  Edit3,
  FolderOpen,
  Search,
  Trash2,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { Project, TestStatus } from "../types/project";
import { StatusBadge } from "../components/layout/StatusBadge";
import { EditProjectModal } from "../components/projects/EditProjectModal";
import { DeleteConfirmModal } from "../components/projects/DeleteConfirmModal";

export function Projects() {
  const {
    projects,
    activeProjectId,
    reopenProject,
    duplicateProject,
    deleteProject,
  } = useAppStore();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | TestStatus>("ALL");
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesStatus = statusFilter === "ALL" || p.status === statusFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.drone_type.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [projects, search, statusFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Projects</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Create, duplicate, edit, or reopen your drone projects
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "NOT_RUN", "PASS", "WARNING", "FAIL"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                statusFilter === status
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {status === "ALL" ? "All" : status === "NOT_RUN" ? "Not Tested" : status}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Box className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              {projects.length === 0 ? "No projects yet" : "No matching projects"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Project</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">3D Model</th>
                  <th className="px-3 py-3">Specs</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((project) => {
                  const isActive = project.id === activeProjectId;
                  return (
                    <tr
                      key={project.id}
                      className={`hover:bg-slate-50 ${isActive ? "bg-blue-50/40" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {project.name}
                          </span>
                          {isActive && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                              Active
                            </span>
                          )}
                        </div>
                        {project.description && (
                          <div className="mt-0.5 max-w-md truncate text-xs text-slate-500">
                            {project.description}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-700">{project.drone_type}</td>
                      <td className="px-3 py-3 text-slate-500">
                        {project.model_file_name ?? "Not uploaded"}
                      </td>
                      <td className="px-3 py-3">
                        {project.parameters_validated ? (
                          <span className="font-medium text-emerald-600">Ready</span>
                        ) : project.has_parameters ? (
                          <span className="font-medium text-amber-600">Incomplete</span>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={project.status} compact />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => reopenProject(project.id)}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-blue-600 hover:bg-blue-50"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProject(project)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void duplicateProject(project.id)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingProject(project)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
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
