import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, request, loadGuest, saveGuest, clearGuest } from "@/lib/api";

afterEach(() => vi.restoreAllMocks());

describe("api client", () => {
  it("surfaces the server's error code and message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { code: "invalid_code", message: "That code isn't right.", attempts_left: 2 } }) }));
    await expect(request("/sessions/join", { method: "POST", body: {} })).rejects.toMatchObject({ status: 401, code: "invalid_code", extra: { attempts_left: 2 } });
  });
  it("turns network failures into a friendly error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fail")));
    const e = await request("/x").catch((x) => x);
    expect(e).toBeInstanceOf(ApiError); expect(e.code).toBe("network");
  });
  it("sends the bearer token", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal("fetch", f);
    await request("/me", { token: "abc" });
    expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
  });
  it("keeps each table's guest session separate", () => {
    saveGuest("t1", { token: "a", sessionId: "s1", guestId: "g1", name: "A" });
    expect(loadGuest("t1")?.token).toBe("a"); expect(loadGuest("t2")).toBeNull();
    clearGuest("t1"); expect(loadGuest("t1")).toBeNull();
  });
});
