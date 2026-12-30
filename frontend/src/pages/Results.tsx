import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Play,
  Plus,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { simulationService } from "../services/simulationService";
import type { SimulationRun, TestResult } from "../types/simulation";
import { StatusBadge } from "../components/layout/StatusBadge";
import { EngineeringCharts } from "../components/charts/EngineeringCharts";

const FRIENDLY_NAMES: Record<string, string> = {
  TEST_01: "Frame Strength",
  TEST_02: "Motor Lift Power",
  TEST_03: "Battery Life",
  TEST_04: "Wind Handling",
  TEST_05: "Flight Stability",
  TEST_06: "Payload Limit",
};

function summarizeKeyMetric(tr: TestResult): {
  value: string;
  threshold: string;
} {
  const n = (tr.numerical_results ?? {}) as Record<string, unknown>;
  const a = (tr.acceptance_criteria ?? {}) as Record<string, unknown>;

  switch (tr.test_code) {
    case "TEST_01": {
      const sf = Number(n.achieved_safety_factor);
      const req = Number(a.min_safety_factor);
      return Number.isFinite(sf) && Number.isFinite(req)
        ? { value: `Safety factor ${sf.toFixed(2)}x`, threshold: `Needs ≥ ${req.toFixed(1)}x` }
        : { value: "—", threshold: "—" };
    }
    case "TEST_02": {
      const twr = Number(n.continuous_twr);
      const req = Number(a.min_continuous_twr_pass);
      return Number.isFinite(twr) && Number.isFinite(req)
        ? { value: `${twr.toFixed(2)}x lift ratio`, threshold: `Target ≥ ${req.toFixed(1)}x` }
        : { value: "—", threshold: "—" };
    }
    case "TEST_03": {
      const est = Number(n.theoretical_endurance_min);
      const tgt = Number(a.target_flight_duration_min);
      return Number.isFinite(est) && Number.isFinite(tgt)
        ? { value: `~${est.toFixed(1)} min`, threshold: `Goal ≥ ${tgt.toFixed(1)} min` }
        : { value: "—", threshold: "—" };
    }
    case "TEST_04": {
      const dev = Number(n.max_position_deviation_m);
      const lim = Number(a.max_position_deviation_m_pass);
      return Number.isFinite(dev) && Number.isFinite(lim)
        ? { value: `${dev.toFixed(2)} m drift`, threshold: `Target ≤ ${lim.toFixed(1)} m` }
        : { value: "—", threshold: "—" };
    }
    case "TEST_05": {
      const rmse = Number(n.altitude_rmse_m);
      const lim = Number(a.max_altitude_rmse_m);
      return Number.isFinite(rmse) && Number.isFinite(lim)
        ? { value: `Height error ${rmse.toFixed(2)} m`, threshold: `Target ≤ ${lim.toFixed(2)} m` }
        : { value: "—", threshold: "—" };
    }
    case "TEST_06": {
      const maxP = Number(n.max_feasible_payload_kg);
      const imp = Number(n.estimated_battery_impact_pct);
      return Number.isFinite(maxP)
        ? { value: `Max ~${maxP.toFixed(2)} kg (-${imp.toFixed(0)}% flight time)`, threshold: "Safe lift margin" }
        : { value: "—", threshold: "—" };
    }
    default:
      return { value: "—", threshold: "—" };
  }
}

export function Results() {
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
  const [selectedTestCode, setSelectedTestCode] = useState<string | null>(null);
  const [showRawNumbers, setShowRawNumbers] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeProjectId) {
      setRuns([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    simulationService
      .listProjectSimulations(activeProjectId)
      .then((list) => {
        if (cancelled) return;
        setRuns(list);
        if (list.length > 0) {
          const targetRun =
            (selectedSimulationRunId && list.find((r) => r.id === selectedSimulationRunId)) ||
            list[0];
          setSelectedSimulationRunId(targetRun.id);
          setSelectedTestCode(targetRun.test_results[0]?.test_code ?? null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, selectedSimulationRunId, setSelectedSimulationRunId]);

  const activeRun = runs.find((r) => r.id === selectedSimulationRunId) ?? runs[0] ?? null;
  const activeTest =
    activeRun?.test_results.find((t) => t.test_code === selectedTestCode) ??
    activeRun?.test_results[0] ??
    null;

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Test Results</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to view test results and charts.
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

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Test Results
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Pass/fail summary, plain explanations, and flight/performance charts
          </p>
        </div>

        <div className="flex items-center gap-2">
          {runs.length > 0 && (
            <select
              value={activeRun?.id ?? ""}
              onChange={(e) => setSelectedSimulationRunId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              {runs.map((r, idx) => (
                <option key={r.id} value={r.id}>
                  Run #{runs.length - idx} — {r.overall_status} ({new Date(r.created_at).toLocaleString()})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setActiveSection("test-laboratory")}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Run Again
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading test results...
        </div>
      ) : !activeRun ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-2xs">
          <Activity className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">No Test Results Yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Go to Run Tests to check your drone&apos;s strength, lift, battery, wind, and flight stability.
          </p>
          <button
            type="button"
            onClick={() => setActiveSection("test-laboratory")}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
          >
            <Play className="h-3.5 w-3.5" />
            Go to Run Tests
          </button>
        </div>
      ) : (
        <>
          {/* Summary KPI Row */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="text-xs text-slate-500">Overall Result</div>
              <div className="mt-1.5">
                <StatusBadge status={activeRun.overall_status} />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="text-xs text-slate-500">Tests Run</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{activeRun.total_tests}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="text-xs text-slate-500">Passed</div>
              <div className="mt-1 text-xl font-bold text-emerald-600">{activeRun.passed_tests}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="text-xs text-slate-500">Failed</div>
              <div className="mt-1 text-xl font-bold text-red-600">{activeRun.failed_tests}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              <div className="text-xs text-slate-500">Warnings</div>
              <div className="mt-1 text-xl font-bold text-amber-600">{activeRun.warning_tests}</div>
            </div>
          </section>

          {/* Test Matrix & Details */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-7">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
                All Tests (click a row for details)
              </div>
              <div className="divide-y divide-slate-100">
                {activeRun.test_results.map((tr) => {
                  const summary = summarizeKeyMetric(tr);
                  const selected = activeTest?.test_code === tr.test_code;
                  return (
                    <div
                      key={tr.id}
                      onClick={() => setSelectedTestCode(tr.test_code)}
                      className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition ${
                        selected ? "bg-blue-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {FRIENDLY_NAMES[tr.test_code] ?? tr.test_name}
                        </div>
                        <div className="mt-0.5 text-slate-500">
                          {summary.value} • {summary.threshold}
                        </div>
                      </div>
                      <StatusBadge status={tr.status} compact />
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Detail Panel */}
            <aside className="rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                <span className="text-xs font-semibold text-slate-800">
                  {activeTest
                    ? FRIENDLY_NAMES[activeTest.test_code] ?? activeTest.test_name
                    : "Details"}
                </span>
                {activeTest && (
                  <button
                    type="button"
                    onClick={() => setActiveSection("failure-analysis")}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Watch 3D Replay
                  </button>
                )}
              </div>

              {activeTest && (
                <div className="space-y-3 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <StatusBadge status={activeTest.status} />
                    <span className="text-[11px] text-slate-500">{activeTest.objective}</span>
                  </div>

                  {activeTest.failure_explanation ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
                      {activeTest.failure_explanation}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-700">
                      This check passed within safe operating limits.
                    </div>
                  )}

                  {activeTest.recommendations && activeTest.recommendations.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
                      <div className="font-semibold">How to improve:</div>
                      {activeTest.recommendations.map((rec, i) => (
                        <p key={i} className="mt-1 text-[11px]">
                          {rec.suggested_modification}
                        </p>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowRawNumbers((v) => !v)}
                    className="flex w-full items-center justify-between border-t border-slate-100 pt-2 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    <span>Show detailed numbers &amp; assumptions</span>
                    {showRawNumbers ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {showRawNumbers && activeTest.numerical_results && (
                    <dl className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
                      {Object.entries(activeTest.numerical_results)
                        .filter(([k]) => k !== "assumptions")
                        .map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-2 px-3 py-1.5 text-[11px]">
                            <dt className="text-slate-500">{k.replace(/_/g, " ")}</dt>
                            <dd className="font-mono text-slate-800">
                              {typeof v === "object" ? JSON.stringify(v) : String(v)}
                            </dd>
                          </div>
                        ))}
                    </dl>
                  )}
                </div>
              )}
            </aside>
          </div>

          {/* Charts */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Flight &amp; Stress Charts</h2>
            <EngineeringCharts testResults={activeRun.test_results} />
          </section>
        </>
      )}
    </div>
  );
}
