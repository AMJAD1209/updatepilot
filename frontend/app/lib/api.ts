const localApiUrl = /^(?:https?:\/\/)?(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?:\/|$)/i;
const productionApiUrl = "https://updatepilot-production.up.railway.app";

export function getApiBaseUrl() {
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location.hostname !== "localhost") return productionApiUrl;
  if (!configuredApiUrl || (process.env.NODE_ENV === "production" && localApiUrl.test(configuredApiUrl))) return productionApiUrl;
  return configuredApiUrl;
}

export async function api(path: string, options: RequestInit = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("updatepilot_token") : null;
  const response = await fetch(`${getApiBaseUrl()}/api/v1${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || `Request failed (${response.status})`);
  return body.data;
}
