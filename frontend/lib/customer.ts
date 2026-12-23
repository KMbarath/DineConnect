import { ApiError, request } from "@/lib/api";

export type CustomerAccount = { id: string; email: string; full_name: string; phone?: string | null };
export type CustomerAuth = { access: string; customer: CustomerAccount };

const STORAGE_KEY = "dineconnect-customer-auth";

export const loadCustomer = (): CustomerAuth | null => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch { return null; }
};

export const saveCustomer = (auth: CustomerAuth | null) => {
  try { auth ? localStorage.setItem(STORAGE_KEY, JSON.stringify(auth)) : localStorage.removeItem(STORAGE_KEY); } catch {}
};

export async function customerRequest<T = any>(path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const auth = loadCustomer();
  if (!auth) throw new ApiError(401, "unauthenticated", "Sign in to continue.");
  try {
    return await request<T>(path, { ...opts, token: auth.access });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) saveCustomer(null);
    throw error;
  }
}
