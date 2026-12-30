import { useCallback, useEffect, useRef, useState } from "react";
import {
  BatteryCharging,
  Camera,
  Gauge,
  Keyboard,
  Loader2,
  Map,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Sliders,
  SlidersHorizontal,
  Wind,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { modelService } from "../services/modelService";
import { parameterService } from "../services/parameterService";
import type { DroneModel } from "../types/drone";
import type { DroneConfiguration } from "../types/parameters";
import {
  FLIGHT_ENVIRONMENTS,
  type FlightEnvironmentId,
} from "../components/simulation/FlightEnvironments";
import {
  ManualFlightViewport,
  type FlightCameraMode,
  type LiveFlightTelemetry,
  type ManualFlightHandle,
} from "../components/simulation/ManualFlightViewport";

const CAMERA_MODES: Array<{ id: FlightCameraMode; label: string }> = [
  { id: "chase", label: "Chase Cam" },
  { id: "fpv", label: "Pilot FPV" },
  { id: "orbit", label: "Free Cam" },
];

const INITIAL_TELEMETRY: LiveFlightTelemetry = {
  altitudeM: 0,
  speedMS: 0,
  verticalSpeedMS: 0,
  headingDeg: 0,
  rollDeg: 0,
  pitchDeg: 0,
  throttlePct: 0,
  totalThrustN: 0,
  weightN: 0,
  batteryPct: 100,
  voltageV: 0,
  crashed: false,
  crashReason: null,
  airborne: false,
  lowBattery: false,
  overloaded: false,
  activeKeys: [],
  distanceFromPadM: 0,
};

function KeyCap({
  label,
  sub,
  active,
}: {
  label: string;
  sub: string;
  active: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border px-2.5 py-1.5 text-center transition ${
        active
          ? "border-blue-500 bg-blue-600 text-white shadow-xs"
          : "border-slate-200 bg-slate-50 text-slate-700"
      }`}
    >
      <span className="text-xs font-bold">{label}</span>
      <span className={`text-[10px] ${active ? "text-blue-100" : "text-slate-400"}`}>
        {sub}
      </span>
    </div>
  );
}

export function ManualFlight() {
  const {
    activeProjectId,
    projects,
    setActiveProjectId,
    setActiveSection,
    setCreateModalOpen,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const flightRef = useRef<ManualFlightHandle | null>(null);
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);

  const [config, setConfig] = useState<DroneConfiguration | null>(null);
  const [uploadedModel, setUploadedModel] = useState<DroneModel | null>(null);
  const [loading, setLoading] = useState(false);

  // Interactive test conditions during flight
  const [environmentId, setEnvironmentId] = useState<FlightEnvironmentId>("arena");
  const [cameraMode, setCameraMode] = useState<FlightCameraMode>("chase");
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isOverlayFullscreen, setIsOverlayFullscreen] = useState(false);
  const isFullscreen = isNativeFullscreen || isOverlayFullscreen;
  const [windSpeedMS, setWindSpeedMS] = useState<number>(0);
  const [extraPayloadKg, setExtraPayloadKg] = useState<number>(0);
  const [failedMotorIndex, setFailedMotorIndex] = useState<number | null>(null);
  const [fastBatteryDrain, setFastBatteryDrain] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<LiveFlightTelemetry>(INITIAL_TELEMETRY);

  useEffect(() => {
    if (!activeProjectId) {
      setConfig(null);
      setUploadedModel(null);
      return;
    }
    let cancelled = false;
    setLoading(true);

    Promise.all([
      parameterService.listConfigurations(activeProjectId).catch(() => []),
      modelService.getModel(activeProjectId).catch(() => null),
    ])
      .then(([cfgList, model]) => {
        if (cancelled) return;
        const active = cfgList.find((c) => c.is_active) ?? cfgList[0] ?? null;
        setConfig(active);
        setUploadedModel(model);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  const handleReset = () => {
    setFailedMotorIndex(null);
    flightRef.current?.resetDrone();
  };

  const handleTelemetry = useCallback((t: LiveFlightTelemetry) => {
    setTelemetry(t);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsNativeFullscreen(document.fullscreenElement === arenaContainerRef.current);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOverlayFullscreen) {
        setIsOverlayFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOverlayFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const el = arenaContainerRef.current;
    if (!el) return;
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback when native fullscreen is unavailable or blocked
      }
    }
    setIsOverlayFullscreen(true);
  }, []);

  const exitFullscreen = useCallback(async () => {
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore exit error and clear overlay fallback below
      }
    }
    setIsOverlayFullscreen(false);
  }, []);

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Virtual Test</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to start a virtual test.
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

  const keys = new Set(telemetry.activeKeys);

  return (
    <div className="mx-auto flex h-full min-h-[640px] max-w-7xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Virtual Test
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Manual flight control and environment testing
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 shadow-2xs">
            <Map className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <select
              aria-label="Flight Environment"
              value={environmentId}
              onChange={(e) => {
                setFailedMotorIndex(null);
                setEnvironmentId(e.target.value as FlightEnvironmentId);
                e.currentTarget.blur();
              }}
              className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-slate-700 focus:outline-none"
            >
              {FLIGHT_ENVIRONMENTS.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            {CAMERA_MODES.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setCameraMode(cam.id);
                }}
                className={`flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${
                  cameraMode === cam.id
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              handleReset();
            }}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
            Reset (R)
          </button>

          {config && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                void (isFullscreen ? exitFullscreen() : enterFullscreen());
              }}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-blue-600" />
                  Exit Full Screen
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-blue-600" />
                  Full Screen
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading your drone specs &amp; 3D model...
        </div>
      ) : !config ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs shadow-2xs">
          <p className="text-sm font-medium text-slate-800">
            No drone specs saved yet for this project.
          </p>
          <p className="mt-1 text-slate-500">
            Go to Drone Specs and enter your specs (or click Fill Example Drone + Save) so the flight simulator uses your drone&apos;s real weight, motor thrust, and battery!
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
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-12">
            {/* 3D Flight Canvas + On-screen HUD */}
            <div
              ref={arenaContainerRef}
              className={
                isFullscreen
                  ? `${isOverlayFullscreen ? "fixed inset-0 z-50" : "h-full w-full"} relative flex flex-col overflow-hidden bg-white`
                  : "relative flex min-h-[500px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-8"
              }
            >
              <ManualFlightViewport
                ref={flightRef}
                config={config}
                uploadedModel={uploadedModel}
                environmentId={environmentId}
                cameraMode={cameraMode}
                windSpeedMS={windSpeedMS}
                extraPayloadKg={extraPayloadKg}
                failedMotorIndex={failedMotorIndex}
                batteryDrainMultiplier={fastBatteryDrain ? 25 : 1}
                onTelemetry={handleTelemetry}
              />

              {/* Top-Left Flight Status Badges */}
              <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
                <div className="rounded-lg border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-medium tabular-nums text-slate-800 shadow-xs">
                  Altitude: {telemetry.altitudeM.toFixed(1)} m · Speed: {telemetry.speedMS.toFixed(1)} m/s
                  {isFullscreen && (
                    <> · Throttle: {telemetry.throttlePct}% · Battery: {telemetry.batteryPct}%</>
                  )}
                </div>

                {telemetry.crashed && (
                  <div className="rounded-lg border border-red-300 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs">
                    Crashed ({telemetry.crashReason ?? "Impact"}) — Press R to Reset
                  </div>
                )}

              {!telemetry.crashed && telemetry.overloaded && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 shadow-xs">
                  Low thrust margin ({telemetry.totalThrustN.toFixed(0)}N / {telemetry.weightN.toFixed(0)}N)
                </div>
              )}

              {!telemetry.crashed && telemetry.lowBattery && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 shadow-xs">
                  Low battery ({telemetry.voltageV.toFixed(1)} V)
                </div>
              )}
            </div>

            {/* Top-Right Full Screen Controls (only shown inside Full Screen) */}
            {isFullscreen && (
              <div className="absolute right-3 top-3 flex flex-wrap items-center justify-end gap-2">
                <div className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 shadow-xs">
                  <Map className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <select
                    aria-label="Full Screen Flight Environment"
                    value={environmentId}
                    onChange={(e) => {
                      setFailedMotorIndex(null);
                      setEnvironmentId(e.target.value as FlightEnvironmentId);
                      e.currentTarget.blur();
                    }}
                    className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    {FLIGHT_ENVIRONMENTS.map((env) => (
                      <option key={env.id} value={env.id}>
                        {env.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex h-8 items-center rounded-lg border border-slate-200 bg-white/95 p-0.5 shadow-xs">
                  {CAMERA_MODES.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setCameraMode(cam.id);
                      }}
                      className={`h-full rounded-md px-2 text-xs font-medium ${
                        cameraMode === cam.id
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleReset();
                  }}
                  className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2.5 text-xs font-medium text-slate-700 shadow-xs hover:bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                  Reset (R)
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    void exitFullscreen();
                  }}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-800 shadow-xs hover:bg-white"
                >
                  <Minimize2 className="h-3.5 w-3.5 text-blue-600" />
                  Exit Full Screen
                </button>
              </div>
            )}

            {/* Bottom Prompt Bar */}
            {!telemetry.airborne && !telemetry.crashed && (
              <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-xs font-medium text-slate-700 shadow-sm">
                Hold <span className="font-semibold text-slate-900">Space</span> to take off · Use{" "}
                <span className="font-semibold text-slate-900">W A S D</span> to fly
              </div>
            )}
          </div>

          {/* Right Controls Panel */}
          <aside className="flex flex-col gap-3.5 xl:col-span-4">
            {/* Telemetry Grid */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Gauge className="h-4 w-4 text-blue-600" />
                Telemetry
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">Altitude</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {telemetry.altitudeM.toFixed(1)} m
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">Ground Speed</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {telemetry.speedMS.toFixed(1)} m/s
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">Throttle</div>
                  <div className="mt-0.5 text-base font-semibold text-blue-700">
                    {telemetry.throttlePct}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">Battery</div>
                  <div
                    className={`mt-0.5 text-base font-semibold ${
                      telemetry.lowBattery ? "text-red-600" : "text-emerald-600"
                    }`}
                  >
                    {telemetry.batteryPct}% ({telemetry.voltageV.toFixed(1)}V)
                  </div>
                </div>
              </div>
            </section>

            {/* Keyboard Controls */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Keyboard className="h-4 w-4 text-blue-600" />
                Controls
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <KeyCap label="Q" sub="Yaw Left" active={keys.has("KeyQ") || keys.has("ArrowLeft")} />
                <KeyCap label="W" sub="Forward" active={keys.has("KeyW")} />
                <KeyCap label="E" sub="Yaw Right" active={keys.has("KeyE") || keys.has("ArrowRight")} />
                <KeyCap label="A" sub="Left" active={keys.has("KeyA")} />
                <KeyCap label="S" sub="Backward" active={keys.has("KeyS")} />
                <KeyCap label="D" sub="Right" active={keys.has("KeyD")} />
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                <KeyCap label="SPACE" sub="Ascend" active={keys.has("Space") || keys.has("ArrowUp")} />
                <KeyCap
                  label="SHIFT"
                  sub="Descend"
                  active={keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("ArrowDown")}
                />
                <KeyCap label="B" sub="Brake" active={keys.has("KeyB")} />
              </div>
            </section>

            {/* Test Conditions */}
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <SlidersHorizontal className="h-4 w-4 text-blue-600" />
                Test Conditions
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Wind className="h-3.5 w-3.5 text-slate-500" />
                    Wind Speed
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">{windSpeedMS} m/s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={windSpeedMS}
                  onChange={(e) => setWindSpeedMS(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-slate-600">
                  <span>Extra Payload</span>
                  <span className="font-semibold tabular-nums text-slate-900">+{extraPayloadKg.toFixed(1)} kg</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.2}
                  value={extraPayloadKg}
                  onChange={(e) => setExtraPayloadKg(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <BatteryCharging className="h-3.5 w-3.5 text-slate-500" />
                  Fast Battery Drain (25x)
                </span>
                <input
                  type="checkbox"
                  checked={fastBatteryDrain}
                  onChange={(e) => setFastBatteryDrain(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </div>

              <div className="border-t border-slate-100 pt-2.5">
                <div className="mb-2 text-[11px] font-medium text-slate-600">
                  Motor Failure Simulation
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFailedMotorIndex(null)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                      failedMotorIndex === null
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    All Running
                  </button>
                  {Array.from(
                    { length: Math.max(3, config.motor_params?.length || 4) },
                    (_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFailedMotorIndex(idx)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                          failedMotorIndex === idx
                            ? "border-red-300 bg-red-600 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:border-red-300"
                        }`}
                      >
                        Cut M{idx + 1}
                      </button>
                    )
                  )}
                </div>
              </div>
              </section>
            </aside>
          </div>
      )}
    </div>
  );
}
