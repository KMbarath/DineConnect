"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, clearGuest, loadGuest, request, saveGuest, WS_URL, type GuestSession } from "@/lib/api";
import { useSocket } from "@/lib/ws";
import { useToast } from "@/components/ui";

export type Cart = { id: string; version: number; items: any[]; item_count: number; subtotal: string; discount: string; service_charge: string; tax: string; total: string };
type Ctx = {
  slug: string; tableId: string; base: string; guest: GuestSession | null; ready: boolean; connected: boolean;
  cart: Cart | null; sessionStatus: string | null;
  setGuest: (g: GuestSession) => void; leave: () => void;
  call: <T = any>(path: string, opts?: { method?: string; body?: unknown; headers?: Record<string, string> }) => Promise<T>;
  refreshCart: () => Promise<void>;
  send: (msg: object) => void;
};
const C = createContext<Ctx>(null as any);
export const useTable = () => useContext(C);

export function TableProvider({ children }: { children: React.ReactNode }) {
  const { slug, tableId } = useParams<{ slug: string; tableId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const base = `/r/${slug}/table/${tableId}`;
  const [guest, setGuestState] = useState<GuestSession | null>(null);
  const [ready, setReady] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cart, setCart] = useState<Cart | null>(null);
  const [sessionStatus, setStatus] = useState<string | null>(null);

  useEffect(() => { setGuestState(loadGuest(tableId)); setReady(true); }, [tableId]);

  const leave = useCallback(() => { clearGuest(tableId); setGuestState(null); setCart(null); setStatus(null); }, [tableId]);
  const setGuest = useCallback((g: GuestSession) => { saveGuest(tableId, g); setGuestState(g); }, [tableId]);

  const call = useCallback(async (path: string, opts: any = {}) => {
    try { return await request(path, { ...opts, token: guest?.token }); }
    catch (e) {
      if (e instanceof ApiError && !window.location.pathname.includes("/payment/") && (e.status === 410 || (e.status === 401 && e.code === "invalid_token"))) {
        leave(); toast(e.message, "info"); router.replace(base);
      }
      throw e;
    }
  }, [guest, leave, router, base, toast]);

  const refreshCart = useCallback(async () => {
    if (!guest || sessionStatus === "pending") return;
    try { setCart(await call(`/sessions/${guest.sessionId}/cart`)); } catch {}
  }, [guest, call, sessionStatus]);

  const url = guest ? `${WS_URL}/session?token=${encodeURIComponent(guest.token)}` : null;
  const { send } = useSocket(url, (event, data) => {
    switch (event) {
      case "game_state_updated": case "game_player_joined": window.dispatchEvent(new CustomEvent("game-event", { detail: { event, data } })); break;
      case "snapshot": setStatus(data.session_status); if (data.cart) setCart(data.cart); qc.invalidateQueries({ queryKey: ["orders"] }); break;
      case "cart_updated": setCart(data.cart); break;
      case "cart_item_added": if (data.by_guest_id !== guest?.guestId) toast(`${data.by} added ${data.quantity} × ${data.name}`); break;
      case "cart_item_removed": if (data.by_guest_id !== guest?.guestId) toast(`${data.by} removed ${data.name}`); break;
      case "guest_joined": toast(data.title); qc.invalidateQueries({ queryKey: ["session"] }); break;
      case "activation_approved": setStatus("active"); toast(data.title, "success"); qc.invalidateQueries({ queryKey: ["session"] }); qc.invalidateQueries({ queryKey: ["session-details", guest?.sessionId] }); break;
      case "activation_rejected": toast(data.title, "error"); leave(); router.replace(base); break;
      case "order_placed": case "order_accepted": case "order_preparing": case "order_ready": case "order_served": case "order_cancelled":
        qc.invalidateQueries({ queryKey: ["orders"] }); if (data.title) toast(data.title, event === "order_ready" ? "success" : "info"); break;
      case "service_acknowledged": toast("A waiter is on the way.", "success"); break;
      case "bill_requested": setStatus("bill_requested"); qc.invalidateQueries({ queryKey: ["bill"] }); break;
      case "payment_completed": toast(data.title, "success"); qc.invalidateQueries({ queryKey: ["bill"] }); break;
      case "payment_failed": toast(data.title, "error"); break;
      case "session_closed": if (window.location.pathname.includes("/payment/")) { leave(); } else { toast(data.title); leave(); router.replace(base); } break;
    }
  }, setConnected);

  useEffect(() => { if (guest && sessionStatus !== "pending") refreshCart(); }, [guest, sessionStatus]); // eslint-disable-line

  const value = useMemo(() => ({ slug, tableId, base, guest, ready, connected, cart, sessionStatus, setGuest, leave, call, refreshCart, send: send as any }),
    [slug, tableId, base, guest, ready, connected, cart, sessionStatus, setGuest, leave, call, refreshCart, send]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
