export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, any> = {}) {
    super(message);
  }
}

export async function request<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method: opts.method || "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error || {};
    throw new ApiError(res.status, e.code || "error", e.message || "Something went wrong.", e);
  }
  return data as T;
}

/* ------------- guest (table session) storage ------------- */
export type GuestSession = { token: string; sessionId: string; guestId: string; name: string };
const gkey = (tableId: string) => `table-session:${tableId}`;
export const loadGuest = (tableId: string): GuestSession | null => {
  try { return JSON.parse(localStorage.getItem(gkey(tableId)) || "null"); } catch { return null; }
};
export const saveGuest = (tableId: string, g: GuestSession) => { try { localStorage.setItem(gkey(tableId), JSON.stringify(g)); } catch {} };
export const clearGuest = (tableId: string) => { try { localStorage.removeItem(gkey(tableId)); } catch {} };

/* ------------- staff auth storage ------------- */
export type StaffAuth = { access: string; refresh: string; restaurantId?: string };
const SKEY = "staff-auth";
export const loadStaff = (): StaffAuth | null => { try { return JSON.parse(localStorage.getItem(SKEY) || "null"); } catch { return null; } };
export const saveStaff = (s: StaffAuth | null) => { try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch {} };

export async function staffRequest<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let auth = loadStaff();
  if (!auth) throw new ApiError(401, "unauthenticated", "Sign in to continue.");
  const headers: Record<string, string> = auth.restaurantId ? { "X-Restaurant-Id": auth.restaurantId } : {};
  try {
    return await request<T>(path, { ...opts, token: auth.access, headers });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && auth.refresh) {
      try {
        const r = await request<{ access_token: string; refresh_token: string }>("/auth/refresh", { method: "POST", body: { refresh_token: auth.refresh } });
        auth = { ...auth, access: r.access_token, refresh: r.refresh_token };
        saveStaff(auth);
        return await request<T>(path, { ...opts, token: auth.access, headers });
      } catch {
        saveStaff(null);
        if (typeof window !== "undefined") window.location.href = "/staff/login";
      }
    }
    throw e;
  }
}
