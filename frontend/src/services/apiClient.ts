const RAW_API_ORIGIN = (import.meta.env.VITE_API_URL ?? "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export const API_BASE = RAW_API_ORIGIN ? `${RAW_API_ORIGIN}/api` : "/api";

/**
 * Resolve a backend path (either "/api/..." or "/projects/...") against VITE_API_URL.
 * When VITE_API_URL is unset (local dev), keeps relative "/api/..." URLs for Vite's proxy.
 */
export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized.startsWith("/api/") || normalized === "/api") {
    return RAW_API_ORIGIN ? `${RAW_API_ORIGIN}${normalized}` : normalized;
  }
  return `${API_BASE}${normalized}`;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((item: { msg?: string }) => item.msg ?? "").filter(Boolean).join("; ") || message;
      }
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}
