const API_BASE = import.meta.env.VITE_API_BASE_URL || "";
let pendingToken: Promise<string> | null = null;

export function readCsrfToken() {
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("nexus_csrf="));
  return entry ? decodeURIComponent(entry.slice("nexus_csrf=".length)) : "";
}

export async function ensureCsrfToken() {
  const existing = readCsrfToken();
  if (existing) return existing;
  if (!pendingToken) {
    pendingToken = fetch(`${API_BASE}/api/auth/csrf`, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to initialize request protection");
        const data = await response.json() as { token: string };
        return data.token;
      })
      .finally(() => { pendingToken = null; });
  }
  return pendingToken;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-CSRF-Token", await ensureCsrfToken());
  }
  return fetch(input, { ...init, headers });
}
