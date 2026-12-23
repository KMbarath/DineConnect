"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadStaff, saveStaff, staffRequest, WS_URL, type StaffAuth } from "@/lib/api";
import { useSocket } from "@/lib/ws";
import { useToast } from "@/components/ui";

export type Me = { id: string; email: string; full_name: string; role: string; is_super_admin: boolean; active_restaurant_id: string | null; memberships: { restaurant_id: string; restaurant_name: string; slug: string; role: string }[] };
type RestaurantOption = { id: string; name: string };
type Ctx = { me: Me; restaurants: RestaurantOption[]; activeRestaurantId?: string; selectRestaurant: (id: string) => void; api: typeof staffRequest; can: (...roles: string[]) => boolean; sound: boolean; setSound: (v: boolean) => void; connected: boolean; logout: () => void; feed: Feed[]; requestCounts: RequestCounts; notifications: StaffNotification[]; markNotificationsRead: () => Promise<boolean> };
export type Feed = { id: number; title: string; body?: string; at: number; event: string };
export type RequestCounts = { pending_sessions: number; service_requests: number; new_orders: number; bill_requests: number; online_orders: number; reservations: number };
export type StaffNotification = { id: string; type: string; title: string; body?: string | null; created_at: string; read_at?: string | null };
const C = createContext<Ctx>(null as any);
export const useStaff = () => useContext(C);

let audio: AudioContext | null = null;
export function beep(kind: "new" | "soft" = "new") {
  try {
    audio = audio || new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.connect(g); g.connect(audio.destination);
    o.frequency.value = kind === "new" ? 880 : 520; g.gain.setValueAtTime(0.15, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (kind === "new" ? 0.7 : 0.3));
    o.start(); o.stop(audio.currentTime + 0.7);
  } catch {}
}
const LOUD = new Set(["activation_requested", "order_placed", "customer_order_placed", "customer_order_cancelled", "service_requested", "bill_requested", "payment_completed", "order_cancel_requested"]);

export function StaffProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [auth, setAuth] = useState<ReturnType<typeof loadStaff>>(null);
  const [checked, setChecked] = useState(false);
  const [sound, setSoundState] = useState(true);
  const [connected, setConnected] = useState(false);
  const [feed, setFeed] = useState<Feed[]>([]);
  const soundRef = useRef(true);
  useEffect(() => { const a = loadStaff(); setAuth(a); setChecked(true); if (!a) router.replace("/staff/login"); const s = localStorage.getItem("staff-sound"); if (s) { setSoundState(s === "1"); soundRef.current = s === "1"; } }, [router]);
  const setSound = (v: boolean) => { setSoundState(v); soundRef.current = v; localStorage.setItem("staff-sound", v ? "1" : "0"); if (v) beep("soft"); };

  const meQ = useQuery({ queryKey: ["me", auth?.restaurantId], enabled: !!auth, queryFn: () => staffRequest<Me>("/auth/me"), retry: false });
  useEffect(() => { if (meQ.error) { saveStaff(null); router.replace("/staff/login"); } }, [meQ.error, router]);
  const me = meQ.data;
  const requestCountsQ = useQuery({
    queryKey: ["staff-request-counts", auth?.restaurantId],
    enabled: !!me && !!auth?.restaurantId,
    queryFn: () => staffRequest<RequestCounts>("/staff/request-counts"),
    refetchInterval: 10000,
  });
  const notificationsQ = useQuery({
    queryKey: ["staff-notifications", auth?.restaurantId],
    enabled: !!me && !!auth?.restaurantId,
    queryFn: () => staffRequest<{ data: StaffNotification[] }>("/staff/notifications"),
    refetchInterval: 10000,
  });
  useEffect(() => {
    if (requestCountsQ.error) toast("Could not refresh pending request indicators.", "error");
  }, [requestCountsQ.error, toast]);
  useEffect(() => {
    if (notificationsQ.error) toast("Could not load staff notifications.", "error");
  }, [notificationsQ.error, toast]);
  const restaurants: RestaurantOption[] = (me?.memberships || []).map((r) => ({ id: r.restaurant_id, name: r.restaurant_name }));

  const selectRestaurant = (id: string) => {
    if (!restaurants.some((restaurant) => restaurant.id === id) || !auth || auth.restaurantId === id) return;
    const selected: StaffAuth = { ...auth, restaurantId: id };
    saveStaff(selected);
    setAuth(selected);
    qc.invalidateQueries();
  };
  const markNotificationsRead = async () => {
    try {
      await staffRequest("/staff/notifications/read", { method: "POST" });
      await qc.invalidateQueries({ queryKey: ["staff-notifications", auth?.restaurantId] });
      return true;
    } catch (error: any) {
      toast(error.message || "Could not mark notifications as read.", "error");
      return false;
    }
  };

  const url = auth && me?.active_restaurant_id ? `${WS_URL}/staff?token=${encodeURIComponent(auth.access)}&restaurant_id=${me.active_restaurant_id}` : null;
  useSocket(url, (event, data) => {
    if (event === "snapshot" || event === "pong") { qc.invalidateQueries(); return; }  // resync everything after (re)connect
    qc.invalidateQueries({ queryKey: ["floor"] }); qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["billing"] }); qc.invalidateQueries({ queryKey: ["table-detail"] }); qc.invalidateQueries({ queryKey: ["sessions"] });
    qc.invalidateQueries({ queryKey: ["staff-request-counts"] });
    qc.invalidateQueries({ queryKey: ["staff-notifications"] });
    if (data?.title) {
      setFeed((f) => [{ id: Date.now() + Math.random(), title: data.title, body: data.body, at: Date.now(), event }, ...f].slice(0, 40));
      toast(data.title, "info");
      if (soundRef.current && LOUD.has(event)) beep("new");
    }
  }, setConnected);

  if (!checked || !auth || !me) return <div className="flex min-h-screen items-center justify-center text-muted">Loading…</div>;
  const logout = async () => { const a = loadStaff(); try { a && await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1"}/auth/logout`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: a.refresh }) }); } catch {} saveStaff(null); qc.clear(); router.replace("/staff/login"); };
  const workspaceRole = me.role;
  return <C.Provider value={{
    me, restaurants, activeRestaurantId: auth.restaurantId, selectRestaurant, api: staffRequest,
    can: (...r) => r.includes(workspaceRole), sound, setSound, connected, logout, feed,
    requestCounts: requestCountsQ.data || { pending_sessions: 0, service_requests: 0, new_orders: 0, bill_requests: 0, online_orders: 0, reservations: 0 },
    notifications: notificationsQ.data?.data || [],
    markNotificationsRead,
  }}>{children}</C.Provider>;
}
