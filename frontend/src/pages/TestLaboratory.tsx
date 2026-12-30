import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Plus,
  Sliders,
  XCircle,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { parameterService } from "../services/parameterService";
import { simulationService } from "../services/simulationService";
import type { DroneConfiguration } from "../types/parameters";
import type { PidOverrides } from "../types/simulation";

const TEST_CATALOG: Record<string, { title: string; summary: string }> = {
  TEST_01: {
    title: "Frame Strength",
    summary: "Checks if the drone arms can handle flight forces without bending too far or breaking.",
  },
  TEST_02: {
    title: "Motor Lift Power",
    summary: "Checks if your motors produce enough thrust to hover and maneuver safely.",
  },
  TEST_03: {
    title: "Battery Life",
    summary: "Estimates flight time with a 20% safe landing reserve.",
  },
  TEST_04: {
    title: "Wind Handling",
    summary: "Checks how well the drone holds position in steady wind and gusts.",
  },
  TEST_05: {
    title: "Flight Stability",
    summary: "Simulates takeoff, hover, turns, disturbance recovery, and landing.",
  },
  TEST_06: {
    title: "Payload Limit",
    summary: "Checks if the drone can safely lift and carry your planned payload.",
  },
};

export function TestLaboratory() {
  const {
    activeProjectId,
    projects,
    setActiveProjectId,
    setActiveSection,
    setSelectedSimulationRunId,
    setCreateModalOpen,
    refreshDashboardAndProjects,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const [configs, setConfigs] = useState<DroneConfiguration[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [selectedTests, setSelectedTests] = useState<string[]>([
    "TEST_01",
    "TEST_02",
    "TEST_03",
    "TEST_04",
    "TEST_05",
    "TEST_06",
  ]);
  const [windOverride, setWindOverride] = useState<string>("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pidDraft, setPidDraft] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!activeProjectId) {
      setConfigs([]);
      setSelectedConfigId(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    parameterService
      .listConfigurations(activeProjectId)
      .then((list) => {
        if (cancelled) return;
        setConfigs(list);
        const active = list.find((c) => c.is_active) ?? list[0] ?? null;
        setSelectedConfigId(active?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Could not load drone specs.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  const activeConfig = configs.find((c) => c.id === selectedConfigId) ?? null;
  const validationReport = activeConfig?.validation_report ?? null;

  const toggleTest = (code: string) => {
    setSelectedTests((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleRunSuite = async () => {
    if (!activeProjectId || !activeConfig) return;
    setRunning(true);
    setErrorMessage(null);

    const pidOverrides: PidOverrides = {};
    for (const key of ["kp_alt", "ki_alt", "kd_alt", "kp_att", "kd_att", "kp_yaw", "kd_yaw"] as const) {
      const val = Number(pidDraft[key]);
      if (pidDraft[key]?.trim() && Number.isFinite(val)) {
        pidOverrides[key] = val;
      }
    }

    const windNum = windOverride.trim() ? Number(windOverride) : null;

    try {
      const run = await simulationService.runTestSuite(activeProjectId, {
        configuration_id: activeConfig.id,
        selected_tests: selectedTests,
        pid_overrides: Object.keys(pidOverrides).length > 0 ? pidOverrides : null,
        wind_override_m_s: windNum !== null && Number.isFinite(windNum) ? windNum : null,
      });
      await refreshDashboardAndProjects();
      setSelectedSimulationRunId(run.id);
      setActiveSection("results");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not run tests.");
    } finally {
      setRunning(false);
    }
  };

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Run Tests</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to run automated safety checks.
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
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Run Safety Tests
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Pick which checks to run on your drone setup and view results right away.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {configs.length > 0 && (
            <select
              value={selectedConfigId ?? ""}
              onChange={(e) => setSelectedConfigId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              {configs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.is_validated ? "✓ Ready" : "(Needs Info)"}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={!activeConfig || selectedTests.length === 0 || running}
            onClick={() => void handleRunSuite()}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-40"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? "Running Tests..." : `Run ${selectedTests.length} Tests`}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span>{errorMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Checking test readiness...
        </div>
      ) : !activeConfig ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs shadow-2xs">
          <p className="text-sm text-slate-700">
            Before running tests, enter your drone&apos;s specs (or load the example drone).
          </p>
          <button
            type="button"
            onClick={() => setActiveSection("parameters")}
            className="mt-3 flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Sliders className="h-3.5 w-3.5" />
            Go to Drone Specs
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(validationReport?.test_readiness ?? []).map((item) => {
              const checked = selectedTests.includes(item.test_code);
              const meta = TEST_CATALOG[item.test_code];
              return (
                <div
                  key={item.test_code}
                  onClick={() => toggleTest(item.test_code)}
                  className={`cursor-pointer rounded-xl border p-4 transition ${
                    checked
                      ? "border-blue-300 bg-white shadow-2xs"
                      : "border-slate-200 bg-slate-50 opacity-70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {}}
                        className="h-4 w-4 rounded accent-blue-600"
                      />
                      <div className="text-sm font-semibold text-slate-900">
                        {meta?.title ?? item.test_name}
                      </div>
                    </div>

                    {item.ready ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Missing Info
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-xs text-slate-500">{meta?.summary}</p>

                  {!item.ready && item.missing_fields.length > 0 && (
                    <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-red-600">
                      Needs: {item.missing_fields.slice(0, 3).join(", ")}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Optional Wind & Controller Settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-slate-700"
            >
              <span>Optional Test Settings (Custom Wind Speed / Controller Gains)</span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                <div className="max-w-xs">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Test Wind Speed (m/s)
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Uses Drone Specs limit"
                    value={windOverride}
                    onChange={(e) => setWindOverride(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { key: "kp_alt", label: "Altitude P" },
                    { key: "kd_alt", label: "Altitude D" },
                    { key: "kp_att", label: "Tilt P" },
                    { key: "kd_att", label: "Tilt D" },
                  ].map((g) => (
                    <div key={g.key}>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        {g.label}
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="Auto"
                        value={pidDraft[g.key] ?? ""}
                        onChange={(e) =>
                          setPidDraft((prev) => ({ ...prev, [g.key]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
