import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Axis3D,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Grid3X3,
  Hexagon,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { modelService } from "../services/modelService";
import {
  SEMANTIC_LABELS,
  type BuiltinModelItem,
  type CameraPreset,
  type DroneModel,
  type RenderMode,
  type SemanticComponentLabel,
} from "../types/drone";
import {
  DroneViewport3D,
  type DroneViewportHandle,
} from "../components/viewer3d/DroneViewport3D";

const ACCEPTED_EXTENSIONS = ["stl", "obj", "glb", "gltf"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ModelWorkspace() {
  const {
    activeProjectId,
    projects,
    setActiveProjectId,
    setActiveSection,
    setCreateModalOpen,
    refreshDashboardAndProjects,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const viewportRef = useRef<DroneViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [model, setModel] = useState<DroneModel | null>(null);
  const [builtinModels, setBuiltinModels] = useState<BuiltinModelItem[]>([]);
  const [applyingBuiltinId, setApplyingBuiltinId] = useState<string | null>(null);
  const [fetchingModel, setFetchingModel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showMeshDetails, setShowMeshDetails] = useState(false);

  // Viewport controls
  const [renderMode, setRenderMode] = useState<RenderMode>("solid");
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [selectedMeshIndex, setSelectedMeshIndex] = useState<number | null>(null);

  // Scale & component edits
  const [scaleInput, setScaleInput] = useState<string>("1");
  const [savingScale, setSavingScale] = useState(false);
  const [labelDrafts, setLabelDrafts] = useState<Record<string, SemanticComponentLabel>>({});
  const [savingLabels, setSavingLabels] = useState(false);

  const syncDraftsFromModel = useCallback((loaded: DroneModel) => {
    setScaleInput(String(loaded.scale_factor));
    const drafts: Record<string, SemanticComponentLabel> = {};
    for (const comp of loaded.components) {
      drafts[comp.id] = comp.semantic_label;
    }
    setLabelDrafts(drafts);
    setSelectedMeshIndex(null);
  }, []);

  useEffect(() => {
    modelService
      .listBuiltinModels()
      .then(setBuiltinModels)
      .catch(() => setBuiltinModels([]));
  }, []);

  useEffect(() => {
    if (!activeProjectId) {
      setModel(null);
      return;
    }
    let cancelled = false;
    setFetchingModel(true);
    setErrorMessage(null);
    setStatusMessage(null);

    modelService
      .getModel(activeProjectId)
      .then((loaded) => {
        if (cancelled) return;
        setModel(loaded);
        syncDraftsFromModel(loaded);
      })
      .catch(() => {
        if (cancelled) return;
        setModel(null);
      })
      .finally(() => {
        if (!cancelled) setFetchingModel(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, syncDraftsFromModel]);

  const handleFileUpload = async (file: File) => {
    if (!activeProjectId) return;

    const ext = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() ?? "" : "";
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      setErrorMessage(
        `".${ext || "unknown"}" is not supported. Please upload an STL, OBJ, GLB, or GLTF file.`
      );
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const uploaded = await modelService.uploadModel(activeProjectId, file, (pct) =>
        setUploadProgress(pct)
      );
      setModel(uploaded);
      syncDraftsFromModel(uploaded);
      setStatusMessage(`Uploaded "${uploaded.file_name}" successfully.`);
      await refreshDashboardAndProjects();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not upload 3D model.");
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileUpload(file);
  };

  const handleApplyBuiltin = async (builtinId: string, includeSpecs = true) => {
    if (!activeProjectId) return;
    setApplyingBuiltinId(builtinId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const loaded = await modelService.applyBuiltinModel(activeProjectId, builtinId, includeSpecs);
      setModel(loaded);
      syncDraftsFromModel(loaded);
      await refreshDashboardAndProjects();
      setStatusMessage(
        includeSpecs
          ? `Loaded built-in "${loaded.file_name}" and matching starter specs.`
          : `Loaded built-in "${loaded.file_name}".`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load built-in model.");
    } finally {
      setApplyingBuiltinId(null);
    }
  };

  const handleSaveScale = async (targetScale?: number) => {
    if (!activeProjectId || !model) return;
    const parsed = targetScale ?? Number(scaleInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10000) {
      setErrorMessage("Please enter a positive scale multiplier.");
      return;
    }

    setSavingScale(true);
    setErrorMessage(null);
    try {
      const updated = await modelService.updateScale(activeProjectId, parsed);
      setModel(updated);
      setScaleInput(String(updated.scale_factor));
      setStatusMessage(`Model scale set to ${updated.scale_factor}x.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not update scale.");
    } finally {
      setSavingScale(false);
    }
  };

  const handleSaveLabels = async () => {
    if (!activeProjectId || !model) return;
    setSavingLabels(true);
    setErrorMessage(null);

    try {
      const assignments = model.components.map((comp) => ({
        component_id: comp.id,
        semantic_label: labelDrafts[comp.id] ?? comp.semantic_label,
      }));
      const updated = await modelService.updateComponents(activeProjectId, assignments);
      setModel(updated);
      syncDraftsFromModel(updated);
      setStatusMessage("Part labels saved.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save part labels.");
    } finally {
      setSavingLabels(false);
    }
  };

  const handleCaptureThumbnail = useCallback(
    async (captureFn?: () => string | null, silent = false) => {
      if (!activeProjectId) return;
      const dataUrl = captureFn ? captureFn() : viewportRef.current?.captureThumbnail();
      if (!dataUrl) return;
      try {
        await modelService.saveThumbnail(activeProjectId, dataUrl);
        await refreshDashboardAndProjects();
        if (!silent) {
          setStatusMessage("Preview image saved.");
        }
      } catch {
        // Ignore silent snapshot errors
      }
    },
    [activeProjectId, refreshDashboardAndProjects]
  );

  const handleDeleteModel = async () => {
    if (!activeProjectId || !model) return;
    setErrorMessage(null);
    try {
      await modelService.deleteModel(activeProjectId);
      setModel(null);
      setStatusMessage("3D model removed.");
      await refreshDashboardAndProjects();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not remove model.");
    }
  };

  const handleLoadStateChange = useCallback((loading: boolean, err: string | null) => {
    setViewerLoading(loading);
    if (err) setErrorMessage(err);
  }, []);

  const handleViewerReady = useCallback(
    (captureFn: () => string | null) => {
      void handleCaptureThumbnail(captureFn, true);
    },
    [handleCaptureThumbnail]
  );

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">3D Model</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to upload and view a 3D model.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
          {projects.length > 0 && (
            <div className="mb-4 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Choose a Project</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActiveProjectId(p.id)}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-blue-400 hover:bg-blue-50/40"
                  >
                    <span className="font-semibold text-slate-800">{p.name}</span>
                    <span className="text-slate-500">{p.drone_type}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            New Drone Project
          </button>
        </div>
      </div>
    );
  }

  const scaledDims = model?.bounding_box
    ? model.bounding_box.dimensions.map((d) => d * model.scale_factor)
    : null;
  const scaledVolume =
    model?.estimated_volume_m3 !== null && model?.estimated_volume_m3 !== undefined
      ? model.estimated_volume_m3 * Math.pow(model.scale_factor, 3)
      : null;

  const hasUnsavedLabelChanges = Boolean(
    model?.components.some((c) => (labelDrafts[c.id] ?? c.semantic_label) !== c.semantic_label)
  );

  return (
    <div className="mx-auto flex h-full min-h-[620px] max-w-7xl flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            3D Model
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Upload your 3D drone model (STL, OBJ, GLB, or GLTF) to inspect its size and label parts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".stl,.obj,.glb,.gltf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileUpload(file);
              e.target.value = "";
            }}
          />
          {builtinModels.length > 0 && (
            <select
              value=""
              disabled={Boolean(applyingBuiltinId)}
              onChange={(e) => {
                if (e.target.value) void handleApplyBuiltin(e.target.value, true);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-blue-400"
            >
              <option value="">Use Built-in Model...</option>
              {builtinModels.map((bm) => (
                <option key={bm.id} value={bm.id}>
                  {bm.name} ({bm.motor_count} motors)
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {model ? "Upload Custom File" : "Upload 3D File"}
          </button>
          {model && (
            <>
              <button
                type="button"
                onClick={() => void handleDeleteModel()}
                className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("parameters")}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Next: Drone Specs
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          <span>{errorMessage}</span>
        </div>
      )}
      {statusMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {uploading && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="mb-1.5 flex items-center justify-between text-xs text-slate-700">
            <span>Uploading 3D model...</span>
            <span className="font-semibold">{uploadProgress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 3D Viewport Card */}
        <div className="flex min-h-[460px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "isometric", label: "3D View" },
                  { id: "front", label: "Front" },
                  { id: "side", label: "Side" },
                  { id: "top", label: "Top" },
                ] as { id: CameraPreset; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  disabled={!model}
                  onClick={() => viewportRef.current?.applyCameraPreset(cam.id)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 disabled:opacity-40"
                >
                  {cam.label}
                </button>
              ))}
              <button
                type="button"
                disabled={!model}
                onClick={() => viewportRef.current?.applyCameraPreset("isometric")}
                className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRenderMode((m) => (m === "solid" ? "wireframe" : "solid"))}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  renderMode === "wireframe"
                    ? "border-blue-200 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Hexagon className="h-3 w-3" />
                {renderMode === "wireframe" ? "Wireframe" : "Solid"}
              </button>

              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  showGrid
                    ? "border-blue-200 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                <Grid3X3 className="h-3 w-3" />
                Grid
              </button>

              <button
                type="button"
                onClick={() => setShowAxes((a) => !a)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  showAxes
                    ? "border-blue-200 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                <Axis3D className="h-3 w-3" />
                Axes
              </button>

              {model && (
                <button
                  type="button"
                  onClick={() => void handleCaptureThumbnail(undefined, false)}
                  className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400"
                >
                  <Camera className="h-3 w-3" />
                  Save Thumbnail
                </button>
              )}
            </div>
          </div>

          <div
            className="relative flex-1 overflow-hidden"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            {fetchingModel ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                Loading 3D model...
              </div>
            ) : model ? (
              <>
                <DroneViewport3D
                  ref={viewportRef}
                  model={model}
                  renderMode={renderMode}
                  showGrid={showGrid}
                  showAxes={showAxes}
                  selectedMeshIndex={selectedMeshIndex}
                  onSelectMeshIndex={setSelectedMeshIndex}
                  onViewerReady={handleViewerReady}
                  onLoadStateChange={handleLoadStateChange}
                />
                {viewerLoading && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      Rendering 3D model...
                    </div>
                  </div>
                )}
                <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-600 shadow-2xs">
                  Drag to rotate • Right-drag to pan • Scroll to zoom • Click a part to select
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col justify-between gap-4 overflow-y-auto bg-slate-50 p-6">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                    isDragging
                      ? "border-blue-500 bg-blue-50/50"
                      : "border-slate-200 bg-white hover:border-blue-400"
                  }`}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                    <Upload className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900">
                    Drop your own 3D file here, or pick a built-in drone below
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Supports STL, OBJ, GLB, and GLTF
                  </p>
                </div>

                {builtinModels.length > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-semibold text-slate-700">
                      Built-in Drone Models (1-Click Load with Matching Specs)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {builtinModels.map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          disabled={Boolean(applyingBuiltinId)}
                          onClick={() => void handleApplyBuiltin(bm.id, true)}
                          className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-50"
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="text-xs font-bold text-slate-900">{bm.name}</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {bm.motor_count} motors
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">{bm.description}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {isDragging && model && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center border-2 border-dashed border-blue-500 bg-blue-50/70">
                <div className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-700 shadow-sm">
                  Drop file to replace current 3D model
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Size & Part Labels */}
        <aside className="flex flex-col gap-4 xl:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
              <Box className="h-4 w-4 text-blue-600" />
              Model Size &amp; Scale
            </div>
            {!model ? (
              <div className="p-4 text-xs text-slate-500">
                Upload a 3D file to see its dimensions and adjust its scale.
              </div>
            ) : (
              <div className="space-y-3 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">File</span>
                  <span className="font-medium text-slate-900">
                    {model.file_name} ({formatBytes(model.file_size_bytes)})
                  </span>
                </div>

                {scaledDims && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Dimensions (L × H × W)</span>
                    <span className="font-semibold text-blue-700">
                      {scaledDims[0].toFixed(3)} × {scaledDims[1].toFixed(3)} ×{" "}
                      {scaledDims[2].toFixed(3)} m
                    </span>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-medium text-slate-700">Scale Adjustment</span>
                    <span className="text-slate-500">{model.scale_factor}x</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0.00001"
                      value={scaleInput}
                      onChange={(e) => setScaleInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingScale}
                      onClick={() => void handleSaveScale()}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      { label: "Meters (1.0)", value: 1 },
                      { label: "cm → m (0.01)", value: 0.01 },
                      { label: "mm → m (0.001)", value: 0.001 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => void handleSaveScale(preset.value)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Collapsible Technical Mesh Details */}
                <div className="border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowMeshDetails((v) => !v)}
                    className="flex w-full items-center justify-between text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    <span>More mesh details</span>
                    {showMeshDetails ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showMeshDetails && (
                    <div className="mt-2 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                      <div className="flex justify-between">
                        <span>Parts / Meshes</span>
                        <span>{model.mesh_count}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Vertices / Faces</span>
                        <span>
                          {model.vertex_count.toLocaleString()} / {model.face_count.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Closed Volume</span>
                        <span>
                          {scaledVolume !== null
                            ? `${scaledVolume.toExponential(2)} m³`
                            : "Open mesh"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-2.5 text-[11px] text-blue-800">
                  {model.geometry_note}
                </div>
              </div>
            )}
          </section>

          {/* Part Labels */}
          <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Layers className="h-4 w-4 text-blue-600" />
                Drone Parts ({model?.components.length ?? 0})
              </div>
              {model && (
                <button
                  type="button"
                  disabled={!hasUnsavedLabelChanges || savingLabels}
                  onClick={() => void handleSaveLabels()}
                  className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <Save className="h-3 w-3" />
                  {savingLabels ? "Saving..." : "Save Labels"}
                </button>
              )}
            </div>

            {!model ? (
              <div className="p-4 text-xs text-slate-500">
                Parts found in your 3D model will be listed here so you can label them.
              </div>
            ) : (
              <div className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto">
                {model.components.map((comp) => {
                  const isSelected = selectedMeshIndex === comp.mesh_index;
                  return (
                    <div
                      key={comp.id}
                      onClick={() => setSelectedMeshIndex(comp.mesh_index)}
                      className={`cursor-pointer space-y-1.5 px-4 py-2.5 text-xs transition ${
                        isSelected ? "bg-blue-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-slate-800">
                          {comp.mesh_name}
                        </span>
                      </div>
                      <select
                        value={labelDrafts[comp.id] ?? comp.semantic_label}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const val = e.target.value as SemanticComponentLabel;
                          setLabelDrafts((prev) => ({ ...prev, [comp.id]: val }));
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        {SEMANTIC_LABELS.map((lbl) => (
                          <option key={lbl} value={lbl}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
