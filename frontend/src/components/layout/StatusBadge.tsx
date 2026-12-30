import type { TestStatus } from "../../types/project";

interface StatusBadgeProps {
  status: TestStatus;
  compact?: boolean;
}

const STATUS_STYLES: Record<TestStatus, { label: string; classes: string; dot: string }> = {
  PASS: {
    label: "PASS",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  FAIL: {
    label: "FAIL",
    classes: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-500",
  },
  WARNING: {
    label: "WARNING",
    classes: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  NOT_RUN: {
    label: "NOT TESTED",
    classes: "bg-slate-100 text-slate-600 border-slate-200",
    dot: "bg-slate-400",
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.NOT_RUN;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${style.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}
