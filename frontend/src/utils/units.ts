export const GRAVITY_M_S2 = 9.80665;

export function toNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function scaleFromDisplay(
  raw: string,
  multiplierToSi: number
): number | null {
  const val = toNullableNumber(raw);
  if (val === null) return null;
  return Number((val * multiplierToSi).toPrecision(8));
}

export function formatToDisplay(
  siValue: number | null | undefined,
  multiplierToSi: number,
  decimals = 4
): string {
  if (siValue === null || siValue === undefined || !Number.isFinite(siValue)) {
    return "";
  }
  const converted = siValue / multiplierToSi;
  return Number(converted.toFixed(decimals)).toString();
}
