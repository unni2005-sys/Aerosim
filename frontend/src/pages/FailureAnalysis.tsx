import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sliders,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { modelService } from "../services/modelService";
import { simulationService } from "../services/simulationService";
import type { CameraPreset, DroneModel } from "../types/drone";
import type {
  FailureFrame,
  FailureScenarioCode,
  FailureSimulationPayload,
} from "../types/simulation";
import {
  FailureViewport3D,
  type FailureViewportHandle,
} from "../components/simulation/FailureViewport3D";

const SCENARIOS: Array<{
  code: FailureScenarioCode;
  title: string;
  short: string;
}> = [
  { code: "FAILURE_A", title: "Arm Breakage", short: "Frame bending & snap point" },
  { code: "FAILURE_B", title: "Motor Loss", short: "What happens if 1 motor stops" },
  { code: "FAILURE_C", title: "Strong Wind", short: "Wind drift & tilt limit" },
  { code: "FAILURE_D", title: "Low Battery", short: "Voltage drop & loss of lift" },
  { code: "FAILURE_E", title: "Too Much Weight", short: "Overload & extra stress" },
];

function buildReadableTelemetry(
  scenario: FailureScenarioCode,
  frame: FailureFrame
): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [
    { label: "Time", value: `${frame.time_s.toFixed(1)} s` },
  ];

  if (scenario === "FAILURE_A") {
    if (frame.applied_load_n !== undefined) rows.push({ label: "Force on Arm", value: `${frame.applied_load_n.toFixed(1)} N` });
    if (frame.max_stress_mpa !== undefined) rows.push({ label: "Peak Stress", value: `${frame.max_stress_mpa.toFixed(1)} MPa` });
    if (frame.max_deformation_mm !== undefined) rows.push({ label: "Arm Bend", value: `${frame.max_deformation_mm.toFixed(2)} mm` });
    rows.push({ label: "Fractured?", value: frame.fractured ? "Yes" : "No" });
  } else if (scenario === "FAILURE_B") {
    if (frame.z_m !== undefined) rows.push({ label: "Height", value: `${frame.z_m.toFixed(2)} m` });
    if (frame.roll_deg !== undefined) rows.push({ label: "Roll Tilt", value: `${frame.roll_deg.toFixed(1)}°` });
    if (frame.pitch_deg !== undefined) rows.push({ label: "Pitch Tilt", value: `${frame.pitch_deg.toFixed(1)}°` });
    if (frame.total_thrust_n !== undefined) rows.push({ label: "Total Lift", value: `${frame.total_thrust_n.toFixed(1)} N` });
  } else if (scenario === "FAILURE_C") {
    if (frame.wind_speed_m_s !== undefined) rows.push({ label: "Wind Speed", value: `${frame.wind_speed_m_s.toFixed(1)} m/s` });
    if (frame.x_m !== undefined) rows.push({ label: "Wind Drift", value: `${frame.x_m.toFixed(2)} m` });
    if (frame.pitch_deg !== undefined) rows.push({ label: "Tilt into Wind", value: `${frame.pitch_deg.toFixed(1)}°` });
    if (frame.z_m !== undefined) rows.push({ label: "Height", value: `${frame.z_m.toFixed(2)} m` });
  } else if (scenario === "FAILURE_D") {
    if (frame.soc_pct !== undefined) rows.push({ label: "Battery Left", value: `${frame.soc_pct.toFixed(0)}%` });
    if (frame.voltage_v !== undefined) rows.push({ label: "Voltage", value: `${frame.voltage_v.toFixed(1)} V` });
    if (frame.thrust_margin_n !== undefined) rows.push({ label: "Lift Margin", value: `${frame.thrust_margin_n.toFixed(1)} N` });
    if (frame.z_m !== undefined) rows.push({ label: "Height", value: `${frame.z_m.toFixed(2)} m` });
  } else if (scenario === "FAILURE_E") {
    if (frame.payload_kg !== undefined) rows.push({ label: "Payload Mass", value: `${frame.payload_kg.toFixed(2)} kg` });
    if (frame.continuous_twr !== undefined) rows.push({ label: "Lift Ratio", value: `${frame.continuous_twr.toFixed(2)}x` });
    if (frame.arm_stress_mpa !== undefined) rows.push({ label: "Arm Stress", value: `${frame.arm_stress_mpa.toFixed(1)} MPa` });
    if (frame.z_m !== undefined) rows.push({ label: "Height", value: `${frame.z_m.toFixed(2)} m` });
  }

  return rows;
}

export function FailureAnalysis() {
  const {
    activeProjectId,
    projects,
    setActiveProjectId,
    setActiveSection,
    setCreateModalOpen,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const viewportRef = useRef<FailureViewportHandle | null>(null);
  const [uploadedModel, setUploadedModel] = useState<DroneModel | null>(null);
  const [scenario, setScenario] = useState<FailureScenarioCode>("FAILURE_A");
  const [simulation, setSimulation] = useState<FailureSimulationPayload | null>(null);

  const [failedMotorIdx, setFailedMotorIdx] = useState("0");
  const [windOverride, setWindOverride] = useState("");
  const [initialSoc, setInitialSoc] = useState("25");
  const [overloadPayload, setOverloadPayload] = useState("");
  const [loadMult, setLoadMult] = useState("");

  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showOriginalComparison, setShowOriginalComparison] = useState(true);
  const [followDrone, setFollowDrone] = useState(false);
  const [deformExaggeration, setDeformExaggeration] = useState(4);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!activeProjectId) {
      setUploadedModel(null);
      return;
    }
    modelService
      .getModel(activeProjectId)
      .then(setUploadedModel)
      .catch(() => setUploadedModel(null));
  }, [activeProjectId]);

  const runScenario = useCallback(
    async (targetScenario: FailureScenarioCode) => {
      if (!activeProjectId) return;
      setLoading(true);
      setIsPlaying(false);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        const res = await simulationService.simulateFailure(activeProjectId, {
          scenario_code: targetScenario,
          failed_motor_index: Number(failedMotorIdx) || 0,
          wind_speed_m_s: windOverride.trim() ? Number(windOverride) : null,
          initial_soc_pct: initialSoc.trim() ? Number(initialSoc) : 25,
          overload_payload_kg: overloadPayload.trim() ? Number(overloadPayload) : null,
          load_multiplier: loadMult.trim() ? Number(loadMult) : null,
        });
        setSimulation(res);
        setFrameIndex(0);
        setIsPlaying(true);
      } catch (err) {
        setSimulation(null);
        setErrorMessage(
          err instanceof Error ? err.message : "Could not run this scenario."
        );
      } finally {
        setLoading(false);
      }
    },
    [activeProjectId, failedMotorIdx, windOverride, initialSoc, overloadPayload, loadMult]
  );

  useEffect(() => {
    if (!activeProjectId) {
      setSimulation(null);
      return;
    }
    void runScenario(scenario);
  }, [activeProjectId, scenario]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isPlaying || !simulation || simulation.frames.length < 2) return;
    const totalFrames = simulation.frames.length;
    const avgDtMs = ((simulation.duration_s / Math.max(1, totalFrames - 1)) * 1000) / playbackSpeed;

    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= totalFrames - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, Math.max(16, avgDtMs));

    return () => window.clearInterval(timer);
  }, [isPlaying, simulation, playbackSpeed]);

  const handleCaptureScreenshot = async () => {
    if (!activeProjectId || !simulation) return;
    const dataUrl = viewportRef.current?.captureScreenshot();
    if (!dataUrl) return;
    try {
      await simulationService.saveFailureScreenshot(
        activeProjectId,
        simulation.scenario_code,
        dataUrl
      );
      setStatusMessage("Snapshot saved for your PDF report.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save snapshot.");
    }
  };

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Failure Replay</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to watch 3D failure simulations.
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

  const frames = simulation?.frames ?? [];
  const currentFrame: FailureFrame | null =
    frames[Math.min(frameIndex, Math.max(0, frames.length - 1))] ?? null;

  const failureActiveNow = Boolean(
    currentFrame?.fractured ||
      currentFrame?.stability_lost ||
      currentFrame?.low_voltage_warning ||
      currentFrame?.overloaded
  );

  const telemetryRows = currentFrame ? buildReadableTelemetry(scenario, currentFrame) : [];

  return (
    <div className="mx-auto flex h-full min-h-[650px] max-w-7xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Failure Replay
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Watch how your drone reacts when pushed past its limits
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runScenario(scenario)}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Replay with Current Settings
        </button>
      </div>

      {/* Simple Scenario Tabs */}
      <div className="flex flex-wrap gap-2">
        {SCENARIOS.map((s) => {
          const active = scenario === s.code;
          return (
            <button
              key={s.code}
              type="button"
              onClick={() => setScenario(s.code)}
              className={`rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                active
                  ? "border-blue-300 bg-blue-50 text-blue-800 shadow-2xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <div className="font-semibold">{s.title}</div>
              <div className="text-[11px] text-slate-500">{s.short}</div>
            </button>
          );
        })}
      </div>

      {errorMessage && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection("parameters")}
            className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            <Sliders className="h-3 w-3" />
            Go to Drone Specs
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          <Check className="h-4 w-4 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 3D Viewport + Timeline */}
        <div className="flex min-h-[480px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["isometric", "front", "side", "top"] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={!simulation}
                  onClick={() => viewportRef.current?.applyCameraPreset(preset)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium capitalize text-slate-700 hover:border-blue-400 disabled:opacity-40"
                >
                  {preset === "isometric" ? "3D View" : preset}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {scenario === "FAILURE_A" ? (
                <>
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={showOriginalComparison}
                      onChange={(e) => setShowOriginalComparison(e.target.checked)}
                      className="accent-blue-600"
                    />
                    Show Original Shape
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <span>Bend Zoom ×{deformExaggeration}</span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={deformExaggeration}
                      onChange={(e) => setDeformExaggeration(Number(e.target.value))}
                      className="w-16 accent-blue-600"
                    />
                  </label>
                </>
              ) : (
                <label className="flex items-center gap-1.5 text-slate-700">
                  <input
                    type="checkbox"
                    checked={followDrone}
                    onChange={(e) => setFollowDrone(e.target.checked)}
                    className="accent-blue-600"
                  />
                  Follow Drone
                </label>
              )}

              {simulation && (
                <button
                  type="button"
                  onClick={() => void handleCaptureScreenshot()}
                  className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Save Snapshot
                </button>
              )}
            </div>
          </div>

          <div className="relative flex-1 overflow-hidden">
            {loading ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                Running simulation...
              </div>
            ) : simulation ? (
              <>
                <FailureViewport3D
                  ref={viewportRef}
                  simulation={simulation}
                  frameIndex={frameIndex}
                  uploadedModel={uploadedModel}
                  showOriginalComparison={showOriginalComparison}
                  followDrone={followDrone}
                  deformExaggeration={deformExaggeration}
                />

                <div className="pointer-events-none absolute left-3 top-3 space-y-1.5">
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-xs ${
                      failureActiveNow
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-slate-200 bg-white/95 text-slate-800"
                    }`}
                  >
                    {currentFrame?.time_s.toFixed(1) ?? "0.0"} s / {simulation.duration_s.toFixed(0)} s
                    {failureActiveNow ? " — Limit Reached" : " — Normal"}
                  </div>
                  {scenario === "FAILURE_A" && (
                    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-1 text-[11px] text-slate-600 shadow-2xs">
                      Stress: <span className="font-medium text-blue-600">Low</span> →{" "}
                      <span className="font-medium text-emerald-600">Safe</span> →{" "}
                      <span className="font-medium text-amber-600">High</span> →{" "}
                      <span className="font-medium text-red-600">Break Point</span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Enter your Drone Specs first to run this simulation.
              </div>
            )}
          </div>

          {/* Playback Controls */}
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!simulation}
                onClick={() => {
                  if (simulation && frameIndex >= simulation.frames.length - 1) {
                    setFrameIndex(0);
                  }
                  setIsPlaying((p) => !p);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                type="button"
                disabled={!simulation}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameIndex(0);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={frameIndex}
              disabled={!simulation}
              onChange={(e) => {
                setIsPlaying(false);
                setFrameIndex(Number(e.target.value));
              }}
              className="min-w-[160px] flex-1 accent-blue-600"
            />

            <div className="flex items-center gap-1 text-xs">
              {[0.25, 0.5, 1, 2].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`rounded-md border px-2 py-1 font-medium ${
                    playbackSpeed === spd
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Info Panel */}
        <aside className="flex flex-col gap-4 xl:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
            <div className="mb-2 font-semibold text-slate-800">Test Condition</div>
            {scenario === "FAILURE_A" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Extra Load Multiplier (optional)
                </label>
                <input
                  type="number"
                  step="any"
                  placeholder="Auto (ramps until break)"
                  value={loadMult}
                  onChange={(e) => setLoadMult(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
            {scenario === "FAILURE_B" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Which Motor Stops? (0 = Motor 1, 1 = Motor 2...)
                </label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={failedMotorIdx}
                  onChange={(e) => setFailedMotorIdx(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
            {scenario === "FAILURE_C" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Wind Speed (m/s, optional)
                </label>
                <input
                  type="number"
                  step="any"
                  placeholder="Auto (strong gust)"
                  value={windOverride}
                  onChange={(e) => setWindOverride(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
            {scenario === "FAILURE_D" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Starting Battery (%)
                </label>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={initialSoc}
                  onChange={(e) => setInitialSoc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
            {scenario === "FAILURE_E" && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Test Overload Weight (kg, optional)
                </label>
                <input
                  type="number"
                  step="any"
                  placeholder="Auto (heavy overload)"
                  value={overloadPayload}
                  onChange={(e) => setOverloadPayload(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            )}
          </section>

          {simulation && (
            <section className="rounded-xl border border-slate-200 bg-white shadow-2xs">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-800">
                What Happens
              </div>
              <div className="space-y-2.5 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Affected Part</span>
                  <span className="font-semibold text-slate-900">
                    {simulation.critical_component}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Failure Reached?</span>
                  <span
                    className={`font-semibold ${
                      simulation.failure_occurred ? "text-red-600" : "text-emerald-600"
                    }`}
                  >
                    {simulation.failure_occurred
                      ? `Yes (at ${simulation.failure_time_s ?? "—"} s)`
                      : "No"}
                  </span>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                  {simulation.prediction_status}
                </div>
              </div>
            </section>
          )}

          {telemetryRows.length > 0 && (
            <section className="flex-1 rounded-xl border border-slate-200 bg-white shadow-2xs">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-800">
                Live Readout
              </div>
              <div className="grid grid-cols-2 gap-2.5 p-4">
                {telemetryRows.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="text-[11px] text-slate-500">{item.label}</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">{item.value}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
