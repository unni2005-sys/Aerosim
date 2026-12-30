import { Layers, ArrowRight } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

interface PhasePlaceholderProps {
  title: string;
  phase: string;
  description: string;
  capabilities: string[];
}

export function PhasePlaceholder({
  title,
  phase,
  description,
  capabilities,
}: PhasePlaceholderProps) {
  const { activeProjectId, projects, setActiveSection, setCreateModalOpen } =
    useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between border-b border-[#252e42] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-slate-100">
              {title}
            </h1>
            <span className="rounded-sm border border-blue-500/40 bg-blue-600/15 px-2 py-0.5 font-mono text-[11px] text-blue-300">
              {phase}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">{description}</p>
        </div>
      </div>

      <div className="border border-[#252e42] bg-[#111622] p-5">
        <div className="flex items-start gap-3">
          <Layers className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
          <div className="space-y-3 text-xs">
            <div>
              <span className="font-mono uppercase tracking-wider text-slate-400">
                Active Project Context:{" "}
              </span>
              {activeProject ? (
                <span className="font-semibold text-slate-100">
                  {activeProject.name} ({activeProject.drone_type})
                </span>
              ) : (
                <span className="text-amber-400">
                  No project selected — create or open a project first.
                </span>
              )}
            </div>

            <p className="leading-relaxed text-slate-300">
              Phase 1 establishes the application foundation, SQLite persistence, and project management. This module will be activated in{" "}
              <span className="font-mono text-blue-300">{phase}</span> with real computational engines and zero fabricated data.
            </p>

            <div>
              <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Planned Capabilities
              </div>
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {capabilities.map((item) => (
                  <li
                    key={item}
                    className="border border-[#252e42] bg-[#0b0e14] px-2.5 py-1.5 text-slate-300"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {!activeProject && (
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="rounded-sm border border-blue-500/60 bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Create New Project
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveSection("dashboard")}
                className="flex items-center gap-1 rounded-sm border border-[#2d3852] bg-[#161c2c] px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
              >
                Return to Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
