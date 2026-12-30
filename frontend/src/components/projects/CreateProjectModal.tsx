import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import type { DroneType } from "../../types/project";

const DRONE_TYPES: DroneType[] = [
  "Quadcopter",
  "Tricopter",
  "Pentacopter",
  "Hexacopter",
  "Octocopter",
  "Fixed-Wing VTOL",
  "Custom UAV",
];

export function CreateProjectModal() {
  const { isCreateModalOpen, setCreateModalOpen, createProject } = useAppStore();
  const [name, setName] = useState("");
  const [droneType, setDroneType] = useState<DroneType>("Quadcopter");
  const [description, setDescription] = useState("");
  const [includeBuiltin, setIncludeBuiltin] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!isCreateModalOpen) return null;

  const handleClose = () => {
    if (submitting) return;
    setFormError(null);
    setCreateModalOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setFormError("Please enter a project name (at least 2 characters).");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await createProject({
        name: name.trim(),
        drone_type: droneType,
        description: description.trim() || null,
        include_builtin_setup: droneType !== "Custom UAV" && includeBuiltin,
      });
      setName("");
      setDroneType("Quadcopter");
      setDescription("");
      setIncludeBuiltin(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">New Drone Project</h2>
            <p className="text-xs text-slate-500">Pick a drone type to start right away</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Project Name *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., My Pentacopter Test"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Drone Type *
            </label>
            <select
              value={droneType}
              onChange={(e) => setDroneType(e.target.value as DroneType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {DRONE_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </div>

          {droneType !== "Custom UAV" && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50/70 p-3 text-xs">
              <input
                type="checkbox"
                checked={includeBuiltin}
                onChange={(e) => setIncludeBuiltin(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-blue-600"
              />
              <div>
                <div className="font-semibold text-blue-900">
                  Load built-in 3D model &amp; starter specs
                </div>
                <div className="mt-0.5 text-[11px] text-blue-700">
                  No file upload needed — test and fly your {droneType} immediately (you can replace the model or edit specs anytime).
                </div>
              </div>
            </label>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this drone for?"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
