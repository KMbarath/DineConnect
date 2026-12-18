"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadStaff, saveStaff, staffRequest, WS_URL, type StaffAuth } from "@/lib/api";
import { useSocket } from "@/lib/ws";
import { useToast } from "@/components/ui";

export type Me = { id: string; email: string; full_name: string; role: string; is_super_admin: boolean; active_restaurant_id: string | null; memberships: { restaurant_id: string; restaurant_name: string; slug: string; role: string }[] };
type RestaurantOption = { id: string; name: string };
type Ctx = { me: Me; restaurants: RestaurantOption[]; activeRestaurantId?: string; selectRestaurant: (id: string) => void; api: typeof staffRequest; can: (...roles: string[]) => boolean; sound: boolean; setSound: (v: boolean) => void; connected: boolean; logout: () => void; feed: Feed[] };
export type Feed = { id: number; title: string; body?: string; at: number; event: string };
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
const LOUD = new Set(["activation_requested", "order_placed", "service_requested", "bill_requested", "payment_completed", "order_cancel_requested"]);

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
  const platformRestaurantsQ = useQuery({
    queryKey: ["platform-restaurants"],
    enabled: !!auth && !!me?.is_super_admin,
    queryFn: () => staffRequest<{ data: { id: string; name: string; is_active: boolean }[] }>("/platform/restaurants"),
    retry: false,
  });
  const restaurants: RestaurantOption[] = me?.is_super_admin
    ? (platformRestaurantsQ.data?.data || []).filter((r) => r.is_active).map((r) => ({ id: r.id, name: r.name }))
    : (me?.memberships || []).map((r) => ({ id: r.restaurant_id, name: r.restaurant_name }));

  useEffect(() => {
    if (!auth || !me?.is_super_admin || platformRestaurantsQ.isLoading || platformRestaurantsQ.isError) return;
    if (restaurants.some((restaurant) => restaurant.id === auth.restaurantId)) return;
    const first = restaurants[0];
    if (first) {
      const selected: StaffAuth = { ...auth, restaurantId: first.id };
      saveStaff(selected);
      setAuth(selected);
    }
  }, [auth, me?.is_super_admin, platformRestaurantsQ.isLoading, platformRestaurantsQ.isError, restaurants]);

  const selectRestaurant = (id: string) => {
    if (!restaurants.some((restaurant) => restaurant.id === id) || !auth || auth.restaurantId === id) return;
    const selected: StaffAuth = { ...auth, restaurantId: id };
    saveStaff(selected);
    setAuth(selected);
    qc.invalidateQueries();
  };

  const url = auth && me?.active_restaurant_id ? `${WS_URL}/staff?token=${encodeURIComponent(auth.access)}&restaurant_id=${me.active_restaurant_id}` : null;
  useSocket(url, (event, data) => {
    if (event === "snapshot" || event === "pong") { qc.invalidateQueries(); return; }  // resync everything after (re)connect
    qc.invalidateQueries({ queryKey: ["floor"] }); qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["billing"] }); qc.invalidateQueries({ queryKey: ["table-detail"] }); qc.invalidateQueries({ queryKey: ["sessions"] });
    if (data?.title) {
      setFeed((f) => [{ id: Date.now() + Math.random(), title: data.title, body: data.body, at: Date.now(), event }, ...f].slice(0, 40));
      toast(data.title, "info");
      if (soundRef.current && LOUD.has(event)) beep("new");
    }
  }, setConnected);

  if (!checked || !auth || !me || (me.is_super_admin && !auth.restaurantId && platformRestaurantsQ.isLoading)) return <div className="flex min-h-screen items-center justify-center text-muted">Loading…</div>;
  if (me.is_super_admin && !auth.restaurantId && platformRestaurantsQ.isError) return <div className="flex min-h-screen items-center justify-center p-4 text-center text-danger">Could not load restaurants. Refresh the page to try again.</div>;
  if (me.is_super_admin && !auth.restaurantId && restaurants.length === 0) return <div className="flex min-h-screen items-center justify-center p-4 text-center text-muted">There are no active restaurants to select.</div>;
  const logout = async () => { const a = loadStaff(); try { a && await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1"}/auth/logout`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: a.refresh }) }); } catch {} saveStaff(null); qc.clear(); router.replace("/staff/login"); };
  return <C.Provider value={{ me, restaurants, activeRestaurantId: auth.restaurantId, selectRestaurant, api: staffRequest, can: (...r) => me.is_super_admin || r.includes(me.role), sound, setSound, connected, logout, feed }}>{children}</C.Provider>;
}
