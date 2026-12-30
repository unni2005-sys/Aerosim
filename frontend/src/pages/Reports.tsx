import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  GitCompare,
  Lightbulb,
  Loader2,
  Plus,
  Sliders,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import {
  reportService,
  type ConfigurationComparisonRow,
  type DeterministicRecommendation,
} from "../services/reportService";
import { simulationService } from "../services/simulationService";
import type { SimulationRun } from "../types/simulation";

function formatDelta(val: number | null | undefined, unit = ""): string {
  if (val === null || val === undefined) return "";
  const sign = val > 0 ? "+" : "";
  return ` (${sign}${val}${unit})`;
}

export function Reports() {
  const {
    activeProjectId,
    projects,
    selectedSimulationRunId,
    setSelectedSimulationRunId,
    setActiveProjectId,
    setActiveSection,
    setCreateModalOpen,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const [runs, setRuns] = useState<SimulationRun[]>([]);
  const [recommendations, setRecommendations] = useState<DeterministicRecommendation[]>([]);
  const [comparison, setComparison] = useState<ConfigurationComparisonRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeProjectId) {
      setRuns([]);
      setRecommendations([]);
      setComparison([]);
      return;
    }
    let cancelled = false;
    setLoading(true);

    Promise.all([
      simulationService.listProjectSimulations(activeProjectId),
      reportService.getRecommendations(activeProjectId, selectedSimulationRunId),
      reportService.compareConfigurations(activeProjectId),
    ])
      .then(([runList, recRes, cmpRes]) => {
        if (cancelled) return;
        setRuns(runList);
        if (!selectedSimulationRunId && runList.length > 0) {
          setSelectedSimulationRunId(runList[0].id);
        }
        setRecommendations(recRes.recommendations);
        setComparison(cmpRes.configurations);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, selectedSimulationRunId, setSelectedSimulationRunId]);

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Reports &amp; Recommendations</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to see improvement tips, compare designs, and export a PDF.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
          {projects.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProjectId(p.id)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-blue-400"
                >
                  <span className="font-semibold text-slate-800">{p.name}</span>
                  <span className="text-slate-500">{p.drone_type}</span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              New Drone Project
            </button>
          )}
        </div>
      </div>
    );
  }

  const activeRunId = selectedSimulationRunId ?? runs[0]?.id ?? null;
  const pdfUrl = reportService.getPdfDownloadUrl(activeProject.id, activeRunId);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Suggested fixes, design comparisons, and downloadable PDF report
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runs.length > 0 && (
            <select
              value={activeRunId ?? ""}
              onChange={(e) => setSelectedSimulationRunId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              {runs.map((r, idx) => (
                <option key={r.id} value={r.id}>
                  Run #{runs.length - idx} ({r.overall_status})
                </option>
              ))}
            </select>
          )}

          <a
            href={pdfUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            <Download className="h-4 w-4" />
            Download PDF Report
          </a>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Preparing report and recommendations...
        </div>
      ) : (
        <>
          {/* Suggested Improvements */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-800">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              Suggested Improvements
            </div>

            {recommendations.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                Run tests first to see specific suggestions for your drone.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recommendations.map((rec, idx) => (
                  <div key={idx} className="space-y-2 p-5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {rec.identified_problem}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          rec.severity === "CRITICAL" || rec.severity === "HIGH"
                            ? "bg-red-50 text-red-700"
                            : rec.severity === "MEDIUM"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {rec.severity}
                      </span>
                    </div>

                    <p className="text-slate-600">{rec.root_cause}</p>

                    <div className="grid grid-cols-1 gap-3 pt-1 md:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="font-semibold text-slate-700">
                          Part: {rec.affected_component}
                        </div>
                        <p className="mt-1 text-slate-600">{rec.supporting_numerical_result}</p>
                      </div>

                      <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                        <div className="font-semibold text-blue-900">Recommended Fix</div>
                        <p className="mt-1 text-slate-700">{rec.suggested_modification}</p>
                        <p className="mt-1 font-medium text-emerald-700">{rec.expected_effect}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Design Comparison */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <GitCompare className="h-4 w-4 text-blue-600" />
                Compare Saved Setups ({comparison.length})
              </div>
              <button
                type="button"
                onClick={() => setActiveSection("parameters")}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Sliders className="h-3 w-3" />
                Edit Specs
              </button>
            </div>

            {comparison.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                Save two or more setups in Drone Specs to compare them side by side.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                      <th className="px-4 py-2.5">Setup</th>
                      <th className="px-3 py-2.5">Weight (kg)</th>
                      <th className="px-3 py-2.5">Max Lift (N)</th>
                      <th className="px-3 py-2.5">Lift Ratio</th>
                      <th className="px-3 py-2.5">Battery (mAh)</th>
                      <th className="px-3 py-2.5">Flight Time (min)</th>
                      <th className="px-3 py-2.5">Frame Margin</th>
                      <th className="px-3 py-2.5">Failed Tests</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {comparison.map((row, idx) => {
                      const d = row.deltas_vs_baseline ?? {};
                      return (
                        <tr key={row.configuration_id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {row.name}
                            {idx === 0 && (
                              <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                                Baseline
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.total_weight_kg ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.total_weight_kg)}</span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.max_thrust_n ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.max_thrust_n)}</span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.thrust_to_weight_ratio ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.thrust_to_weight_ratio)}</span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.battery_capacity_mah ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.battery_capacity_mah)}</span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.estimated_endurance_min ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.estimated_endurance_min)}</span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {row.structural_safety_factor ?? "—"}
                            <span className="text-slate-400">{formatDelta(d.structural_safety_factor)}</span>
                          </td>
                          <td
                            className={`px-3 py-3 font-semibold ${
                              row.failed_tests === null
                                ? "text-slate-400"
                                : row.failed_tests > 0
                                ? "text-red-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {row.failed_tests ?? "—"}
                            <span className="font-normal text-slate-400">
                              {formatDelta(d.failed_tests)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Your settings are never changed automatically. Edit values in Drone Specs and re-run tests to verify improvements.
            </span>
          </div>
        </>
      )}
    </div>
  );
}
