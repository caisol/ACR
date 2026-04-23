// apps/web/src/lib/api-client.ts
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<{ data: T | null; error: string | null; status: number }> {
  const token = typeof window !== "undefined" ? localStorage.getItem("asm_token") : null;

  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    if (typeof window !== "undefined") {
      localStorage.removeItem("asm_token");
      window.location.href = "/";
    }
    return { data: null, error: "Unauthorized", status: 401 };
  }

  const json = await res.json().catch(() => ({}));

  if (!res.ok) {
    return { data: null, error: json.error || `HTTP ${res.status}`, status: res.status };
  }

  return { data: json as T, error: null, status: res.status };
}

export async function apiGet<T>(path: string) {
  return apiFetch<T>(path, { method: "GET" });
}

export async function apiPost<T>(path: string, body: unknown) {
  return apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) });
}

export async function apiPatch<T>(path: string, body: unknown) {
  return apiFetch<T>(path, { method: "PATCH", body: JSON.stringify(body) });
}

export async function apiDelete<T>(path: string) {
  return apiFetch<T>(path, { method: "DELETE" });
}
