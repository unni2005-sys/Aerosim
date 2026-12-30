import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Fan,
  Gauge,
  Hammer,
  Loader2,
  Plane,
  Plus,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { parameterService } from "../services/parameterService";
import { modelService } from "../services/modelService";
import type {
  ArmCrossSectionType,
  BatteryChemistry,
  BatteryParams,
  DroneConfiguration,
  DroneConfigurationPayload,
  FlightParams,
  GeneralParams,
  MaterialPreset,
  MotorSpec,
  PropellerParams,
  RotationDirection,
  StructuralParams,
  ValidationReport,
} from "../types/parameters";
import { formatToDisplay, GRAVITY_M_S2, scaleFromDisplay, toNullableNumber } from "../utils/units";

type SectionTab = "general" | "structural" | "motors" | "propeller" | "battery" | "flight";

function buildDefaultMotorList(count: number, existing: MotorSpec[] = []): MotorSpec[] {
  const list: MotorSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    const prev = existing[i];
    list.push(
      prev
        ? { ...prev, motor_index: i + 1, label: prev.label || `M${i + 1}` }
        : {
            motor_index: i + 1,
            label: `M${i + 1}`,
            model_name: "",
            max_thrust_n: null,
            max_rpm: null,
            max_current_a: null,
            max_voltage_v: null,
            power_rating_w: null,
            max_torque_nm: null,
            kv_rating: null,
          }
    );
  }
  return list;
}

export function Parameters() {
  const {
    activeProjectId,
    projects,
    setActiveProjectId,
    setActiveSection,
    setCreateModalOpen,
    refreshDashboardAndProjects,
  } = useAppStore();

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const [activeTab, setActiveTab] = useState<SectionTab>("general");
  const [materials, setMaterials] = useState<MaterialPreset[]>([]);
  const [configs, setConfigs] = useState<DroneConfiguration[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Simple unit switches
  const [massUnit, setMassUnit] = useState<"kg" | "g">("kg");
  const [thrustUnit, setThrustUnit] = useState<"N" | "gf">("N");
  const [propUnit, setPropUnit] = useState<"in" | "m">("in");
  const [velUnit, setVelUnit] = useState<"m/s" | "km/h">("m/s");

  // Form drafts
  const [configName, setConfigName] = useState("Standard Setup");
  const [general, setGeneral] = useState<GeneralParams>({
    drone_name: "",
    drone_type: "Quadcopter",
    number_of_motors: 4,
  });
  const [structural, setStructural] = useState<StructuralParams>({
    is_anisotropic: false,
    arm_cross_section_type: "hollow_tube",
  });
  const [motors, setMotors] = useState<MotorSpec[]>(() => buildDefaultMotorList(4));
  const [propeller, setPropeller] = useState<PropellerParams>({
    rotation_directions: ["CW", "CCW", "CW", "CCW"],
  });
  const [battery, setBattery] = useState<BatteryParams>({});
  const [flight, setFlight] = useState<FlightParams>({});
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);

  const hydrateFromConfig = useCallback(
    (cfg: DroneConfiguration) => {
      setSelectedConfigId(cfg.id);
      setConfigName(cfg.name);
      const gen = cfg.general_params ?? {
        drone_name: activeProject?.name ?? "",
        drone_type: activeProject?.drone_type ?? "Quadcopter",
        number_of_motors: 4,
      };
      setGeneral(gen);
      setStructural(
        cfg.structural_params ?? {
          is_anisotropic: false,
          arm_cross_section_type: "hollow_tube",
        }
      );
      const motorCount = gen.number_of_motors ?? cfg.motor_params?.length ?? 4;
      setMotors(buildDefaultMotorList(motorCount, cfg.motor_params ?? []));
      setPropeller(cfg.propeller_params ?? {});
      setBattery(cfg.battery_params ?? {});
      setFlight(cfg.flight_params ?? {});
      setValidationReport(cfg.validation_report ?? null);
    },
    [activeProject?.drone_type, activeProject?.name]
  );

  const resetBlankDraft = useCallback(() => {
    setSelectedConfigId(null);
    setConfigName("Standard Setup");
    setGeneral({
      drone_name: activeProject?.name ?? "",
      drone_type: activeProject?.drone_type ?? "Quadcopter",
      number_of_motors: 4,
    });
    setStructural({
      is_anisotropic: false,
      arm_cross_section_type: "hollow_tube",
    });
    setMotors(buildDefaultMotorList(4));
    setPropeller({ rotation_directions: ["CW", "CCW", "CW", "CCW"] });
    setBattery({});
    setFlight({});
    setValidationReport(null);
  }, [activeProject?.drone_type, activeProject?.name]);

  useEffect(() => {
    parameterService
      .getMaterials()
      .then(setMaterials)
      .catch(() => setMaterials([]));
  }, []);

  useEffect(() => {
    if (!activeProjectId) {
      setConfigs([]);
      setSelectedConfigId(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    parameterService
      .listConfigurations(activeProjectId)
      .then((list) => {
        if (cancelled) return;
        setConfigs(list);
        const activeCfg = list.find((c) => c.is_active) ?? list[0];
        if (activeCfg) {
          hydrateFromConfig(activeCfg);
        } else {
          resetBlankDraft();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Could not load specs.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, hydrateFromConfig, resetBlankDraft]);

  const fillExampleQuadcopter = () => {
    setGeneral({
      drone_name: activeProject?.name || "Quad-Example",
      drone_type: activeProject?.drone_type || "Quadcopter",
      number_of_motors: 4,
      total_mass_kg: 2.2,
      arm_length_m: 0.25,
      frame_width_m: 0.45,
      frame_length_m: 0.45,
      frame_height_m: 0.16,
      overall_dimensions_m: [0.55, 0.55, 0.18],
      center_of_gravity_m: [0, 0, 0.02],
      max_operating_altitude_m: 150,
      intended_payload_kg: 0.4,
    });
    setStructural({
      frame_material: "Carbon Fibre Composite (CFRP Quasi-Isotropic)",
      is_anisotropic: true,
      material_assumption_note:
        "Simplified quasi-isotropic properties used for carbon fiber.",
      density_kg_m3: 1550,
      youngs_modulus_pa: 70e9,
      poissons_ratio: 0.3,
      yield_strength_pa: 500e6,
      ultimate_tensile_strength_pa: 600e6,
      allowable_deformation_m: 0.005,
      safety_factor_requirement: 2.0,
      arm_cross_section_type: "hollow_tube",
      arm_outer_diameter_m: 0.02,
      arm_wall_thickness_m: 0.002,
    });
    setMotors(
      Array.from({ length: 4 }, (_, i) => ({
        motor_index: i + 1,
        label: `M${i + 1}`,
        model_name: "MN3508 700KV",
        max_thrust_n: 18.5,
        max_rpm: 12000,
        max_current_a: 24,
        max_voltage_v: 25.2,
        power_rating_w: 500,
        max_torque_nm: 0.4,
        kv_rating: 700,
      }))
    );
    setPropeller({
      diameter_m: 0.254,
      pitch_m: 0.1143,
      number_of_blades: 2,
      propeller_mass_kg: 0.015,
      rotation_directions: ["CW", "CCW", "CW", "CCW"],
    });
    setBattery({
      chemistry: "LiPo",
      cell_count: 4,
      nominal_voltage_v: 14.8,
      max_voltage_v: 16.8,
      min_operating_voltage_v: 13.2,
      capacity_mah: 6000,
      max_continuous_discharge_c: 30,
      internal_resistance_ohm: 0.015,
    });
    setFlight({
      max_desired_velocity_m_s: 15,
      max_desired_altitude_m: 120,
      max_operating_payload_kg: 0.8,
      target_flight_duration_min: 14,
      wind_operating_limit_m_s: 8,
    });
    setStatusMessage(
      "Loaded example quadcopter specs. Review and click Save & Check to validate."
    );
  };

  const buildPayload = (): DroneConfigurationPayload => ({
    name: configName.trim() || "Standard Setup",
    unit_system: "SI",
    general_params: general,
    structural_params: structural,
    motor_params: motors,
    propeller_params: propeller,
    battery_params: battery,
    flight_params: flight,
    activate: true,
  });

  const handleSave = async () => {
    if (!activeProjectId) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const payload = buildPayload();
      let saved: DroneConfiguration;
      if (selectedConfigId) {
        saved = await parameterService.updateConfiguration(
          activeProjectId,
          selectedConfigId,
          payload
        );
      } else {
        saved = await parameterService.createConfiguration(activeProjectId, payload);
      }
      const updatedList = await parameterService.listConfigurations(activeProjectId);
      setConfigs(updatedList);
      hydrateFromConfig(saved);
      await refreshDashboardAndProjects();
      setStatusMessage(
        saved.is_validated
          ? "Saved! All 6 safety tests are ready to run."
          : "Saved as draft. Check the right panel for any missing fields."
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save specs.");
    } finally {
      setSaving(false);
    }
  };

  const handleNewVariant = async () => {
    if (!activeProjectId) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      const variantName = `${configName.trim() || "Setup"} (${configs.length + 1})`;
      const created = await parameterService.createConfiguration(activeProjectId, {
        ...buildPayload(),
        name: variantName,
        activate: true,
      });
      const updatedList = await parameterService.listConfigurations(activeProjectId);
      setConfigs(updatedList);
      hydrateFromConfig(created);
      await refreshDashboardAndProjects();
      setStatusMessage(`Created new design setup "${created.name}".`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not create setup.");
    } finally {
      setSaving(false);
    }
  };

  const handleSelectConfig = async (cfgId: string) => {
    if (!activeProjectId) return;
    try {
      const activated = await parameterService.activateConfiguration(activeProjectId, cfgId);
      const updatedList = await parameterService.listConfigurations(activeProjectId);
      setConfigs(updatedList);
      hydrateFromConfig(activated);
      await refreshDashboardAndProjects();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not switch setup.");
    }
  };

  const handleDeleteConfig = async () => {
    if (!activeProjectId || !selectedConfigId) return;
    try {
      await parameterService.deleteConfiguration(activeProjectId, selectedConfigId);
      const updatedList = await parameterService.listConfigurations(activeProjectId);
      setConfigs(updatedList);
      if (updatedList.length > 0) {
        const next = updatedList.find((c) => c.is_active) ?? updatedList[0];
        hydrateFromConfig(next);
      } else {
        resetBlankDraft();
      }
      await refreshDashboardAndProjects();
      setStatusMessage("Setup deleted.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not delete setup.");
    }
  };

  const handleImportModelDimensions = async () => {
    if (!activeProjectId) return;
    setErrorMessage(null);
    try {
      const model = await modelService.getModel(activeProjectId);
      if (!model.bounding_box) {
        setErrorMessage("Your 3D model has no size info.");
        return;
      }
      const dims = model.bounding_box.dimensions.map((d) =>
        Number((d * model.scale_factor).toFixed(4))
      ) as [number, number, number];
      setGeneral((prev) => ({
        ...prev,
        overall_dimensions_m: dims,
        frame_length_m: dims[0],
        frame_height_m: dims[1],
        frame_width_m: dims[2],
      }));
      setStatusMessage(`Imported drone size (${dims.join(" × ")} m) from your 3D model.`);
    } catch {
      setErrorMessage("Upload a 3D model first, or type the drone size below.");
    }
  };

  const handleMaterialSelect = (presetId: string) => {
    if (presetId === "custom") {
      setStructural((prev) => {
        const wasPreset = materials.some((m) => m.name === prev.frame_material);
        return {
          ...prev,
          frame_material: !prev.frame_material || wasPreset ? "Custom Material" : prev.frame_material,
          is_anisotropic: false,
          material_assumption_note: "Custom material properties.",
        };
      });
      return;
    }
    const found = materials.find((m) => m.id === presetId);
    if (!found) return;
    setStructural((prev) => ({
      ...prev,
      frame_material: found.name,
      density_kg_m3: found.density_kg_m3,
      youngs_modulus_pa: found.youngs_modulus_pa,
      poissons_ratio: found.poissons_ratio,
      yield_strength_pa: found.yield_strength_pa,
      ultimate_tensile_strength_pa: found.ultimate_tensile_strength_pa,
      is_anisotropic: found.is_anisotropic,
      material_assumption_note: found.assumption_note,
    }));
  };

  const handleMotorCountChange = (rawCount: string) => {
    const parsed = Math.max(1, Math.min(16, Math.round(Number(rawCount) || 4)));
    setGeneral((prev) => ({ ...prev, number_of_motors: parsed }));
    setMotors((prev) => buildDefaultMotorList(parsed, prev));
    setPropeller((prev) => ({
      ...prev,
      rotation_directions: Array.from({ length: parsed }, (_, idx) =>
        idx % 2 === 0 ? "CW" : "CCW"
      ) as RotationDirection[],
    }));
  };

  const copyFirstMotorToAll = () => {
    if (motors.length === 0) return;
    const template = motors[0];
    setMotors((prev) =>
      prev.map((m, idx) => ({
        ...template,
        motor_index: idx + 1,
        label: m.label || `M${idx + 1}`,
      }))
    );
    setStatusMessage("Copied Motor 1 specs to all motors.");
  };

  if (!activeProject) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Drone Specs</h1>
          <p className="mt-1 text-sm text-slate-500">
            Select or create a drone project to enter weight, motor, and battery specs.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
          {projects.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProjectId(p.id)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-sm hover:border-blue-400"
                >
                  <span className="font-semibold text-slate-800">{p.name}</span>
                  <span className="text-xs text-slate-500">{p.drone_type}</span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              New Drone Project
            </button>
          )}
        </div>
      </div>
    );
  }

  const massMult = massUnit === "kg" ? 1 : 0.001;
  const thrustMult = thrustUnit === "N" ? 1 : GRAVITY_M_S2 / 1000;
  const propMult = propUnit === "m" ? 1 : 0.0254;
  const velMult = velUnit === "m/s" ? 1 : 1 / 3.6;

  const totalMassKg = Number(general.total_mass_kg ?? 0);
  const totalLiftN = motors.reduce((acc, m) => acc + Number(m.max_thrust_n ?? 0), 0);
  const weightN = totalMassKg * GRAVITY_M_S2;
  const twr = weightN > 0 ? totalLiftN / weightN : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Clean Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Drone Specs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure airframe mass, structural material, propulsion, battery, and flight targets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fillExampleQuadcopter}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-[13px] font-medium text-blue-700 hover:bg-blue-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Fill Example
          </button>

          {configs.length > 0 && (
            <select
              value={selectedConfigId ?? ""}
              onChange={(e) => void handleSelectConfig(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-800 shadow-2xs focus:border-blue-500 focus:outline-none"
            >
              {configs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.is_validated ? "✓" : "(Draft)"}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void handleNewVariant()}
            disabled={saving}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
          >
            <Copy className="h-3.5 w-3.5 text-slate-500" />
            Save Copy
          </button>

          {selectedConfigId && (
            <button
              type="button"
              onClick={() => void handleDeleteConfig()}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 shadow-2xs hover:bg-red-50"
              title="Delete this setup"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-[13px] font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save &amp; Check
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}
      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading specs...
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          {/* Form Column */}
          <div className="space-y-4 xl:col-span-8">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-3.5">
                <div className="flex items-center gap-2.5">
                  <label className="text-[13px] font-medium text-slate-600">Setup Name</label>
                  <input
                    type="text"
                    value={configName}
                    onChange={(e) => setConfigName(e.target.value)}
                    className="h-9 w-60 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <span>{showAdvanced ? "Hide Advanced" : "Show Advanced"}</span>
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* Section Tabs */}
              <div className="flex flex-wrap border-b border-slate-200 bg-white px-4">
                {(
                  [
                    { id: "general", label: "Basic Info", icon: Sliders },
                    { id: "structural", label: "Frame Material", icon: Hammer },
                    { id: "motors", label: "Motors", icon: Gauge },
                    { id: "propeller", label: "Propellers", icon: Fan },
                    { id: "battery", label: "Battery", icon: BatteryCharging },
                    { id: "flight", label: "Flight Goals", icon: Plane },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2 border-b-2 px-4 py-3.5 text-[13px] font-medium transition ${
                        active
                          ? "border-blue-600 bg-blue-50/40 font-semibold text-blue-700"
                          : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="p-6">
                {/* BASIC INFO */}
                {activeTab === "general" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Weight &amp; Dimensions
                      </h2>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500">Weight unit:</span>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                          {(["kg", "g"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => setMassUnit(u)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                massUnit === u
                                  ? "bg-white font-semibold text-blue-700 shadow-2xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleImportModelDimensions()}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50"
                        >
                          Use Size from 3D Model
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <FieldInput
                        label="Number of Motors *"
                        type="number"
                        step="1"
                        value={general.number_of_motors?.toString() ?? ""}
                        onChange={handleMotorCountChange}
                      />
                      <FieldInput
                        label={`Total Weight (${massUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(general.total_mass_kg, massMult)}
                        onChange={(v) =>
                          setGeneral((p) => ({ ...p, total_mass_kg: scaleFromDisplay(v, massMult) }))
                        }
                      />
                      <FieldInput
                        label={`Payload Weight (${massUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(general.intended_payload_kg, massMult)}
                        onChange={(v) =>
                          setGeneral((p) => ({
                            ...p,
                            intended_payload_kg: scaleFromDisplay(v, massMult),
                          }))
                        }
                      />
                      <FieldInput
                        label="Arm Length (m) *"
                        type="number"
                        step="any"
                        value={general.arm_length_m?.toString() ?? ""}
                        onChange={(v) =>
                          setGeneral((p) => ({ ...p, arm_length_m: toNullableNumber(v) }))
                        }
                      />
                      <div>
                        <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
                          Overall Size L × W × H (m) *
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[0, 1, 2].map((idx) => (
                            <input
                              key={idx}
                              type="number"
                              step="any"
                              placeholder={["L", "W", "H"][idx]}
                              value={general.overall_dimensions_m?.[idx]?.toString() ?? ""}
                              onChange={(e) => {
                                const num = toNullableNumber(e.target.value) ?? 0;
                                setGeneral((p) => {
                                  const next: [number, number, number] = [
                                    p.overall_dimensions_m?.[0] ?? 0,
                                    p.overall_dimensions_m?.[1] ?? 0,
                                    p.overall_dimensions_m?.[2] ?? 0,
                                  ];
                                  next[idx] = num;
                                  return { ...p, overall_dimensions_m: next };
                                });
                              }}
                              className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                            />
                          ))}
                        </div>
                      </div>
                      <FieldInput
                        label="Max Flight Altitude (m)"
                        type="number"
                        step="any"
                        value={general.max_operating_altitude_m?.toString() ?? ""}
                        onChange={(v) =>
                          setGeneral((p) => ({
                            ...p,
                            max_operating_altitude_m: toNullableNumber(v),
                          }))
                        }
                      />
                    </div>

                    {showAdvanced && (
                      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
                        <FieldInput
                          label="Drone Name"
                          type="text"
                          value={general.drone_name ?? ""}
                          onChange={(v) => setGeneral((p) => ({ ...p, drone_name: v || null }))}
                        />
                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
                            Center of Gravity X, Y, Z (m)
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {[0, 1, 2].map((idx) => (
                              <input
                                key={idx}
                                type="number"
                                step="any"
                                placeholder={["X", "Y", "Z"][idx]}
                                value={general.center_of_gravity_m?.[idx]?.toString() ?? ""}
                                onChange={(e) => {
                                  const num = toNullableNumber(e.target.value) ?? 0;
                                  setGeneral((p) => {
                                    const next: [number, number, number] = [
                                      p.center_of_gravity_m?.[0] ?? 0,
                                      p.center_of_gravity_m?.[1] ?? 0,
                                      p.center_of_gravity_m?.[2] ?? 0,
                                    ];
                                    next[idx] = num;
                                    return { ...p, center_of_gravity_m: next };
                                  });
                                }}
                                className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* FRAME MATERIAL */}
                {activeTab === "structural" && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Frame Material &amp; Arm Cross-Section
                      </h2>
                    </div>

                    {structural.is_anisotropic && (
                      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-[13px] text-amber-800">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          {structural.material_assumption_note ||
                            "Composite/printed materials vary by fiber or print direction; simplified average properties are used."}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
                          Frame Material *
                        </label>
                        <select
                          value={
                            materials.find((m) => m.name === structural.frame_material)?.id ??
                            (structural.frame_material ? "custom" : "")
                          }
                          onChange={(e) => {
                            if (e.target.value) handleMaterialSelect(e.target.value);
                          }}
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        >
                          <option value="">Select material...</option>
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                          <option value="custom">Custom Material...</option>
                        </select>
                      </div>

                      {structural.frame_material &&
                        !materials.some((m) => m.name === structural.frame_material) && (
                          <FieldInput
                            label="Custom Material Name *"
                            type="text"
                            value={structural.frame_material ?? ""}
                            onChange={(v) =>
                              setStructural((p) => ({ ...p, frame_material: v || null }))
                            }
                          />
                        )}
                      <FieldInput
                        label="Arm Outer Width / Dia (mm) *"
                        type="number"
                        step="any"
                        value={formatToDisplay(structural.arm_outer_diameter_m, 0.001)}
                        onChange={(v) =>
                          setStructural((p) => ({
                            ...p,
                            arm_outer_diameter_m: scaleFromDisplay(v, 0.001),
                          }))
                        }
                      />
                      {structural.arm_cross_section_type !== "solid_rect" && (
                        <FieldInput
                          label="Arm Wall Thickness (mm)"
                          type="number"
                          step="any"
                          value={formatToDisplay(structural.arm_wall_thickness_m, 0.001)}
                          onChange={(v) =>
                            setStructural((p) => ({
                              ...p,
                              arm_wall_thickness_m: scaleFromDisplay(v, 0.001),
                            }))
                          }
                        />
                      )}
                      <FieldInput
                        label="Max Allowed Arm Bend (mm) *"
                        type="number"
                        step="any"
                        value={formatToDisplay(structural.allowable_deformation_m, 0.001)}
                        onChange={(v) =>
                          setStructural((p) => ({
                            ...p,
                            allowable_deformation_m: scaleFromDisplay(v, 0.001),
                          }))
                        }
                      />
                      <FieldInput
                        label="Safety Factor (≥ 1.0) *"
                        type="number"
                        step="0.1"
                        value={structural.safety_factor_requirement?.toString() ?? ""}
                        onChange={(v) =>
                          setStructural((p) => ({
                            ...p,
                            safety_factor_requirement: toNullableNumber(v),
                          }))
                        }
                      />
                      <div>
                        <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
                          Arm Shape
                        </label>
                        <select
                          value={structural.arm_cross_section_type}
                          onChange={(e) =>
                            setStructural((p) => ({
                              ...p,
                              arm_cross_section_type: e.target.value as ArmCrossSectionType,
                            }))
                          }
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        >
                          <option value="hollow_tube">Hollow Round Tube</option>
                          <option value="hollow_rect">Hollow Square Tube</option>
                          <option value="solid_rect">Solid Bar</option>
                        </select>
                      </div>
                    </div>

                    {showAdvanced && (
                      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
                        <FieldInput
                          label="Density (kg/m³) *"
                          type="number"
                          step="any"
                          value={structural.density_kg_m3?.toString() ?? ""}
                          onChange={(v) =>
                            setStructural((p) => ({ ...p, density_kg_m3: toNullableNumber(v) }))
                          }
                        />
                        <FieldInput
                          label="Young's Modulus (GPa) *"
                          type="number"
                          step="any"
                          value={formatToDisplay(structural.youngs_modulus_pa, 1e9)}
                          onChange={(v) =>
                            setStructural((p) => ({
                              ...p,
                              youngs_modulus_pa: scaleFromDisplay(v, 1e9),
                            }))
                          }
                        />
                        <FieldInput
                          label="Yield Strength (MPa) *"
                          type="number"
                          step="any"
                          value={formatToDisplay(structural.yield_strength_pa, 1e6)}
                          onChange={(v) =>
                            setStructural((p) => ({
                              ...p,
                              yield_strength_pa: scaleFromDisplay(v, 1e6),
                            }))
                          }
                        />
                        <FieldInput
                          label="Breaking Strength (MPa)"
                          type="number"
                          step="any"
                          value={formatToDisplay(structural.ultimate_tensile_strength_pa, 1e6)}
                          onChange={(v) =>
                            setStructural((p) => ({
                              ...p,
                              ultimate_tensile_strength_pa: scaleFromDisplay(v, 1e6),
                            }))
                          }
                        />
                        <FieldInput
                          label="Poisson's Ratio *"
                          type="number"
                          step="0.01"
                          value={structural.poissons_ratio?.toString() ?? ""}
                          onChange={(v) =>
                            setStructural((p) => ({ ...p, poissons_ratio: toNullableNumber(v) }))
                          }
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* MOTORS */}
                {activeTab === "motors" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Motor Propulsion ({motors.length} Motors)
                      </h2>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500">Thrust unit:</span>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                          {(["N", "gf"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => setThrustUnit(u)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                thrustUnit === u
                                  ? "bg-white font-semibold text-blue-700 shadow-2xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={copyFirstMotorToAll}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50"
                        >
                          Copy Motor 1 to All
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {motors.map((motor, idx) => (
                        <div
                          key={motor.motor_index}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                        >
                          <div className="mb-3 flex items-center justify-between">
                            <span className="text-[13px] font-semibold text-slate-800">
                              Motor {motor.motor_index}
                            </span>
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                              {motor.label || `M${motor.motor_index}`}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <FieldInput
                              label={`Max Thrust (${thrustUnit}) *`}
                              type="number"
                              step="any"
                              value={formatToDisplay(motor.max_thrust_n, thrustMult)}
                              onChange={(v) =>
                                setMotors((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, max_thrust_n: scaleFromDisplay(v, thrustMult) } : m
                                  )
                                )
                              }
                            />
                            <FieldInput
                              label="Power (W) *"
                              type="number"
                              step="any"
                              value={motor.power_rating_w?.toString() ?? ""}
                              onChange={(v) =>
                                setMotors((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, power_rating_w: toNullableNumber(v) } : m
                                  )
                                )
                              }
                            />
                            <FieldInput
                              label="Max Current (A) *"
                              type="number"
                              step="any"
                              value={motor.max_current_a?.toString() ?? ""}
                              onChange={(v) =>
                                setMotors((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, max_current_a: toNullableNumber(v) } : m
                                  )
                                )
                              }
                            />
                            <FieldInput
                              label="Max Voltage (V) *"
                              type="number"
                              step="any"
                              value={motor.max_voltage_v?.toString() ?? ""}
                              onChange={(v) =>
                                setMotors((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, max_voltage_v: toNullableNumber(v) } : m
                                  )
                                )
                              }
                            />
                            {showAdvanced && (
                              <>
                                <FieldInput
                                  label="Model Name"
                                  type="text"
                                  value={motor.model_name ?? ""}
                                  onChange={(v) =>
                                    setMotors((prev) =>
                                      prev.map((m, i) =>
                                        i === idx ? { ...m, model_name: v || null } : m
                                      )
                                    )
                                  }
                                />
                                <FieldInput
                                  label="Max RPM"
                                  type="number"
                                  step="any"
                                  value={motor.max_rpm?.toString() ?? ""}
                                  onChange={(v) =>
                                    setMotors((prev) =>
                                      prev.map((m, i) =>
                                        i === idx ? { ...m, max_rpm: toNullableNumber(v) } : m
                                      )
                                    )
                                  }
                                />
                                <FieldInput
                                  label="KV Rating"
                                  type="number"
                                  step="any"
                                  value={motor.kv_rating?.toString() ?? ""}
                                  onChange={(v) =>
                                    setMotors((prev) =>
                                      prev.map((m, i) =>
                                        i === idx ? { ...m, kv_rating: toNullableNumber(v) } : m
                                      )
                                    )
                                  }
                                />
                                <FieldInput
                                  label="Max Torque (N·m)"
                                  type="number"
                                  step="any"
                                  value={motor.max_torque_nm?.toString() ?? ""}
                                  onChange={(v) =>
                                    setMotors((prev) =>
                                      prev.map((m, i) =>
                                        i === idx ? { ...m, max_torque_nm: toNullableNumber(v) } : m
                                      )
                                    )
                                  }
                                />
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* PROPELLERS */}
                {activeTab === "propeller" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">Propeller Geometry</h2>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500">Size unit:</span>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                          {(["in", "m"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => setPropUnit(u)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                propUnit === u
                                  ? "bg-white font-semibold text-blue-700 shadow-2xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <FieldInput
                        label={`Diameter (${propUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(propeller.diameter_m, propMult)}
                        onChange={(v) =>
                          setPropeller((p) => ({
                            ...p,
                            diameter_m: scaleFromDisplay(v, propMult),
                          }))
                        }
                      />
                      <FieldInput
                        label={`Pitch (${propUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(propeller.pitch_m, propMult)}
                        onChange={(v) =>
                          setPropeller((p) => ({
                            ...p,
                            pitch_m: scaleFromDisplay(v, propMult),
                          }))
                        }
                      />
                      <FieldInput
                        label="Blades *"
                        type="number"
                        step="1"
                        value={propeller.number_of_blades?.toString() ?? ""}
                        onChange={(v) =>
                          setPropeller((p) => ({
                            ...p,
                            number_of_blades: toNullableNumber(v)
                              ? Math.round(toNullableNumber(v)!)
                              : null,
                          }))
                        }
                      />
                    </div>

                    <div className="border-t border-slate-100 pt-4">
                      <label className="mb-2 block text-[13px] font-medium text-slate-700">
                        Rotation Directions (click to toggle)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {motors.map((m, idx) => {
                          const dir =
                            propeller.rotation_directions?.[idx] ?? (idx % 2 === 0 ? "CW" : "CCW");
                          return (
                            <button
                              key={m.motor_index}
                              type="button"
                              onClick={() =>
                                setPropeller((p) => {
                                  const next = Array.from(
                                    { length: motors.length },
                                    (_, i) =>
                                      p.rotation_directions?.[i] ?? (i % 2 === 0 ? "CW" : "CCW")
                                  ) as RotationDirection[];
                                  next[idx] = next[idx] === "CW" ? "CCW" : "CW";
                                  return { ...p, rotation_directions: next };
                                })
                              }
                              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-[13px] font-medium text-slate-700 hover:border-blue-400 hover:bg-white"
                            >
                              M{m.motor_index}:{" "}
                              <span className="font-semibold text-blue-600">{dir}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* BATTERY */}
                {activeTab === "battery" && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">Battery Pack</h2>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="mb-1.5 block text-[13px] font-medium text-slate-700">
                          Battery Chemistry
                        </label>
                        <select
                          value={battery.chemistry ?? ""}
                          onChange={(e) =>
                            setBattery((p) => ({
                              ...p,
                              chemistry: (e.target.value || null) as BatteryChemistry | null,
                            }))
                          }
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        >
                          <option value="">Select type...</option>
                          <option value="LiPo">LiPo</option>
                          <option value="Li-Ion">Li-Ion</option>
                          <option value="LiFePO4">LiFePO4</option>
                          <option value="Solid-State">Solid-State</option>
                          <option value="Custom">Custom</option>
                        </select>
                      </div>
                      <FieldInput
                        label="Cells (S)"
                        type="number"
                        step="1"
                        value={battery.cell_count?.toString() ?? ""}
                        onChange={(v) =>
                          setBattery((p) => ({
                            ...p,
                            cell_count: toNullableNumber(v)
                              ? Math.round(toNullableNumber(v)!)
                              : null,
                          }))
                        }
                      />
                      <FieldInput
                        label="Nominal Voltage (V) *"
                        type="number"
                        step="any"
                        value={battery.nominal_voltage_v?.toString() ?? ""}
                        onChange={(v) =>
                          setBattery((p) => ({ ...p, nominal_voltage_v: toNullableNumber(v) }))
                        }
                      />
                      <FieldInput
                        label="Min Safe Voltage (V) *"
                        type="number"
                        step="any"
                        value={battery.min_operating_voltage_v?.toString() ?? ""}
                        onChange={(v) =>
                          setBattery((p) => ({
                            ...p,
                            min_operating_voltage_v: toNullableNumber(v),
                          }))
                        }
                      />
                      <FieldInput
                        label="Capacity (mAh) *"
                        type="number"
                        step="any"
                        value={battery.capacity_mah?.toString() ?? ""}
                        onChange={(v) =>
                          setBattery((p) => ({ ...p, capacity_mah: toNullableNumber(v) }))
                        }
                      />
                      <FieldInput
                        label="Discharge Rating (C) *"
                        type="number"
                        step="any"
                        value={battery.max_continuous_discharge_c?.toString() ?? ""}
                        onChange={(v) =>
                          setBattery((p) => ({
                            ...p,
                            max_continuous_discharge_c: toNullableNumber(v),
                          }))
                        }
                      />
                      {showAdvanced && (
                        <>
                          <FieldInput
                            label="Full Charge Voltage (V)"
                            type="number"
                            step="any"
                            value={battery.max_voltage_v?.toString() ?? ""}
                            onChange={(v) =>
                              setBattery((p) => ({ ...p, max_voltage_v: toNullableNumber(v) }))
                            }
                          />
                          <FieldInput
                            label="Internal Resistance (mΩ)"
                            type="number"
                            step="any"
                            value={formatToDisplay(battery.internal_resistance_ohm, 0.001)}
                            onChange={(v) =>
                              setBattery((p) => ({
                                ...p,
                                internal_resistance_ohm: scaleFromDisplay(v, 0.001),
                              }))
                            }
                          />
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* FLIGHT GOALS */}
                {activeTab === "flight" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Flight Targets &amp; Wind Limit
                      </h2>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500">Speed unit:</span>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                          {(["m/s", "km/h"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => setVelUnit(u)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                velUnit === u
                                  ? "bg-white font-semibold text-blue-700 shadow-2xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <FieldInput
                        label={`Max Speed (${velUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(flight.max_desired_velocity_m_s, velMult)}
                        onChange={(v) =>
                          setFlight((p) => ({
                            ...p,
                            max_desired_velocity_m_s: scaleFromDisplay(v, velMult),
                          }))
                        }
                      />
                      <FieldInput
                        label="Target Flight Time (min) *"
                        type="number"
                        step="any"
                        value={flight.target_flight_duration_min?.toString() ?? ""}
                        onChange={(v) =>
                          setFlight((p) => ({
                            ...p,
                            target_flight_duration_min: toNullableNumber(v),
                          }))
                        }
                      />
                      <FieldInput
                        label={`Max Payload (${massUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(flight.max_operating_payload_kg, massMult)}
                        onChange={(v) =>
                          setFlight((p) => ({
                            ...p,
                            max_operating_payload_kg: scaleFromDisplay(v, massMult),
                          }))
                        }
                      />
                      <FieldInput
                        label={`Max Wind Limit (${velUnit}) *`}
                        type="number"
                        step="any"
                        value={formatToDisplay(flight.wind_operating_limit_m_s, velMult)}
                        onChange={(v) =>
                          setFlight((p) => ({
                            ...p,
                            wind_operating_limit_m_s: scaleFromDisplay(v, velMult),
                          }))
                        }
                      />
                      <FieldInput
                        label="Max Flight Altitude (m)"
                        type="number"
                        step="any"
                        value={flight.max_desired_altitude_m?.toString() ?? ""}
                        onChange={(v) =>
                          setFlight((p) => ({
                            ...p,
                            max_desired_altitude_m: toNullableNumber(v),
                          }))
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel: Live Summary & Test Readiness */}
          <aside className="space-y-4 xl:col-span-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-3 text-sm font-semibold text-slate-800">Specs Overview</div>
              <div className="grid grid-cols-2 gap-3 tabular-nums">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-500">Total Weight</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {totalMassKg > 0 ? `${totalMassKg.toFixed(2)} kg` : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-500">Total Peak Lift</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {totalLiftN > 0 ? `${totalLiftN.toFixed(1)} N` : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-500">Lift / Weight Ratio</div>
                  <div
                    className={`mt-0.5 text-base font-semibold ${
                      twr >= 2
                        ? "text-emerald-600"
                        : twr >= 1.5
                        ? "text-amber-600"
                        : twr > 0
                        ? "text-red-600"
                        : "text-slate-900"
                    }`}
                  >
                    {twr > 0 ? `${twr.toFixed(2)} : 1` : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-500">Battery</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {battery.nominal_voltage_v ? `${battery.nominal_voltage_v} V` : "—"}
                    {battery.capacity_mah ? ` · ${battery.capacity_mah}` : ""}
                  </div>
                </div>
              </div>
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                <span className="text-sm font-semibold text-slate-800">Test Readiness</span>
                {validationReport && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      validationReport.is_valid
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {validationReport.is_valid ? "Ready" : "Incomplete"}
                  </span>
                )}
              </div>

              {!validationReport ? (
                <div className="p-5 text-[13px] leading-relaxed text-slate-500">
                  Click <span className="font-semibold text-slate-800">Save &amp; Check</span> or{" "}
                  <span className="font-semibold text-blue-600">Fill Example</span> to validate your
                  configuration before running tests.
                </div>
              ) : (
                <div className="space-y-3.5 p-5">
                  {validationReport.errors.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-[13px] text-red-700">
                      <div className="font-semibold">Fix these first:</div>
                      <ul className="list-disc space-y-1 pl-4 text-xs">
                        {validationReport.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-2">
                    {validationReport.test_readiness.map((t) => (
                      <div
                        key={t.test_code}
                        className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[13px]">
                          <span className="font-medium text-slate-800">{t.test_name}</span>
                          {t.ready ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                        </div>
                        {!t.ready && t.missing_fields.length > 0 && (
                          <div className="mt-1 text-xs text-slate-500">
                            Needs: {t.missing_fields.slice(0, 3).join(", ")}
                            {t.missing_fields.length > 3
                              ? ` (+${t.missing_fields.length - 3} more)`
                              : ""}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {validationReport.is_valid && (
                    <button
                      type="button"
                      onClick={() => setActiveSection("test-laboratory")}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 text-[13px] font-semibold text-white hover:bg-blue-700"
                    >
                      Next: Run Tests
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

interface FieldInputProps {
  label: string;
  type: "text" | "number";
  value: string;
  step?: string;
  onChange: (value: string) => void;
}

function FieldInput({ label, type, value, step, onChange }: FieldInputProps) {
  return (
    <div>
      <label className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</label>
      <input
        type={type}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
      />
    </div>
  );
}
