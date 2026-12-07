import { useAuthStore } from "../stores/authStore";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && token) {
    const currentRole = useAuthStore.getState().user?.role;
    useAuthStore.getState().logout();
    const target = currentRole && currentRole !== "GUEST" ? "/erp/login" : "/login";
    window.location.href = `${target}?reason=session_expired`;
    throw new Error("Session expired. Please sign in again.");
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ detail: res.statusText }));
    if (Array.isArray(errBody.detail)) {
      const firstMsg = errBody.detail[0]?.msg || "Validation failed";
      throw new Error(firstMsg);
    }
    throw new Error(typeof errBody.detail === "string" ? errBody.detail : "API request failed");
  }
  return res.json() as Promise<T>;
}
