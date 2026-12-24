"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, Empty, ErrorNote, Input, Skeleton, useToast } from "@/components/ui";
import { CANCELLABLE, NEXT, StatusBadge } from "./common";
import { money, timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function useOrderActions() {
  const { api, me } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: string; reason?: string }) => api(`/orders/${id}/status`, { method: "PATCH", body: { status, reason } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["floor"] }); qc.invalidateQueries({ queryKey: ["table-detail"] }); },
    onError: (e: any) => toast(e.message, "error"),
  });
}

export function OrderActions({ o }: { o: any }) {
  const { me, api } = useStaff();
  const act = useOrderActions();
  const toast = useToast();
  const qc = useQueryClient();
  const role = me.is_super_admin ? "owner" : me.role;
  const next = (NEXT[o.status] || []).filter((n) => n.roles.includes(role));
  const canCancel = CANCELLABLE.includes(o.status) && role === "waiter";
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((n) => <Button key={n.to} size="sm" loading={act.isPending && act.variables?.id === o.id} onClick={() => act.mutate({ id: o.id, status: n.to })}>{n.label}</Button>)}
      {canCancel && <Button size="sm" variant="outline" onClick={() => { const reason = window.prompt("Reason for cancelling (shown to the table)?"); if (reason !== null) act.mutate({ id: o.id, status: "cancelled", reason }); }}>Cancel</Button>}
      {["waiter", "kitchen"].includes(role) && !o.assigned_to_user_id && !["served", "cancelled"].includes(o.status) && <Button size="sm" variant="ghost" onClick={async () => { try { await api(`/orders/${o.id}/assign`, { method: "PATCH" }); qc.invalidateQueries({ queryKey: ["orders"] }); toast("Assigned to you", "success"); } catch (e: any) { toast(e.message, "error"); } }}>Take it</Button>}
    </div>
  );
}

export function OrderCard({ o, compact }: { o: any; compact?: boolean }) {
  return (
    <Card className={cn("space-y-3 p-4", o.status === "new" && "border-[var(--info)] ring-2 ring-[var(--info)]/20")}>
      <div className="flex items-center justify-between"><div><p className="font-display text-xl leading-none">#{o.order_number}</p><p className="mt-1 text-sm text-muted">{o.table_numbers?.length > 1 ? `Tables ${o.table_numbers.map((number: number) => String(number).padStart(2, "0")).join(", ")}` : `Table ${String(o.table_number).padStart(2, "0")}`} · {o.host_name}'s party</p></div><div className="text-right"><StatusBadge s={o.status} /><p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted"><Clock size={12} />{timeAgo(o.placed_at)}</p></div></div>
      <ul className="space-y-1.5 text-[15px]">{o.items.map((i: any) => <li key={i.id}><b>{i.quantity}×</b> {i.name}{i.variant_name && ` (${i.variant_name})`}{i.addons?.length > 0 && <span className="text-sm text-muted"> + {i.addons.map((a: any) => a.name).join(", ")}</span>}{i.instructions && <p className="ml-5 rounded bg-[var(--bill-bg)] px-2 py-0.5 text-sm">⚠ {i.instructions}</p>}</li>)}</ul>
      {o.estimated_ready_at && ["accepted", "preparing"].includes(o.status) && <p className="text-xs text-muted">Target ready {new Date(o.estimated_ready_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
      {!compact && <p className="text-sm text-muted">Total {money(o.total)}</p>}
      <OrderActions o={o} />
    </Card>
  );
}

export function OrdersTable({ title }: { title?: string }) {
  const { api, me } = useStaff();
  const [status, setStatus] = useState(""); const [q, setQ] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const qs = new URLSearchParams({ ...(status && { status }), ...(q && { q }), ...(from && { date_from: new Date(from).toISOString() }), ...(to && { date_to: new Date(to + "T23:59:59").toISOString() }) }).toString();
  const query = useQuery({ queryKey: ["orders", "list", qs], queryFn: () => api(`/staff/orders?${qs}`) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-[12rem]" placeholder="Search order #" aria-label="Search order number" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Status" className="min-h-11 rounded-xl border border-line bg-surface px-3" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["new", "accepted", "preparing", "ready", "served", "cancelled"].map((s) => <option key={s}>{s}</option>)}</select>
        <Input type="date" aria-label="From date" className="max-w-[10rem]" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To date" className="max-w-[10rem]" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {me.role === "kitchen" && <OnlineKitchenOrders />}
      {query.isLoading && <Skeleton className="h-40" />}
      {query.error && <ErrorNote error={query.error} retry={() => query.refetch()} />}
      {query.data?.data.length === 0 && <Empty title="No orders match" />}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{query.data?.data.map((o: any) => <OrderCard key={o.id} o={o} />)}</div>
      {query.data && <p className="text-sm text-muted">{query.data.total} order(s)</p>}
    </div>
  );
}

const COLS = [{ k: "new", t: "New" }, { k: "accepted", t: "Accepted" }, { k: "preparing", t: "Preparing" }, { k: "ready", t: "Ready" }];
function OnlineKitchenOrders() {
  const { api } = useStaff();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [updating, setUpdating] = useState<string | null>(null);
  const online = useQuery({ queryKey: ["orders", "online-kitchen"], queryFn: () => api("/staff/kitchen/online-orders"), refetchInterval: 10000 });

  async function updateOnlineOrder(order: any, status: string) {
    setUpdating(order.id);
    try {
      await api(`/staff/kitchen/online-orders/${order.id}`, { method: "PATCH", body: { status } });
      await queryClient.invalidateQueries({ queryKey: ["orders", "online-kitchen"] });
      toast(`Online order ${order.order_number}: ${status.replaceAll("_", " ")}.`, "success");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setUpdating(null);
    }
  }

  if (online.isLoading) return <Skeleton className="h-64" />;
  if (online.error) return <ErrorNote error={online.error} retry={() => online.refetch()} />;
  const onlineOrders: any[] = online.data?.data || [];
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Customers can cancel until the kitchen starts preparing their order.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(["new", "accepted", "preparing"] as const).map((status) => {
          const stageOrders = onlineOrders.filter((order) => order.status === status);
          const label = status === "new" ? "New online orders" : status === "accepted" ? "Accepted" : "Preparing";
          return <section key={status} aria-label={label} className="space-y-3 rounded-2xl bg-line/40 p-3">
            <h2 className="flex items-center justify-between px-1 text-lg">{label}<Badge>{stageOrders.length}</Badge></h2>
            {stageOrders.length === 0 ? <p className="p-4 text-center text-sm text-muted">Nothing here</p> : stageOrders.map((order) => {
              const nextStatus = status === "new" ? "accepted" : status === "accepted" ? "preparing" : order.fulfillment === "pickup" ? "ready" : "out_for_delivery";
              const actionLabel = status === "new" ? "Accept order" : status === "accepted" ? "Start preparing" : order.fulfillment === "pickup" ? "Mark ready" : "Hand to delivery";
              return <Card key={order.id} className="space-y-3 border-[var(--info)]/30 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-display text-xl">#{order.order_number}</p><p className="text-sm text-muted">{order.fulfillment === "delivery" ? "Delivery" : "Pickup"} · {order.customer_name}</p></div>
                  <StatusBadge s={order.status} />
                </div>
                <ul className="space-y-1.5 border-t border-line pt-3 text-sm">
                  {order.items.map((item: any) => <li key={item.id}>
                    <b>{item.quantity}×</b> {item.name}{item.variant_name && ` (${item.variant_name})`}
                    {item.addons?.length > 0 && <span className="text-muted"> + {item.addons.map((addon: any) => addon.name).join(", ")}</span>}
                    {item.instructions && <p className="ml-5 rounded bg-[var(--bill-bg)] px-2 py-0.5">⚠ {item.instructions}</p>}
                  </li>)}
                </ul>
                {order.note && <p className="rounded bg-paper p-2 text-sm"><b>Customer note:</b> {order.note}</p>}
                <Button className="w-full" size="sm" loading={updating === order.id} disabled={!!updating} onClick={() => updateOnlineOrder(order, nextStatus)}>{actionLabel}</Button>
              </Card>;
            })}
          </section>;
        })}
      </div>
    </div>
  );
}

export function KitchenBoard() {
  const { api } = useStaff();
  const [board, setBoard] = useState<"dine-in" | "online">("dine-in");
  const q = useQuery({ queryKey: ["orders", "kitchen"], queryFn: () => api("/staff/orders?active_only=true&page_size=200"), refetchInterval: 20000 });
  if (board === "dine-in" && q.isLoading) return <Skeleton className="h-64" />;
  if (board === "dine-in" && q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const orders: any[] = q.data?.data || [];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Kitchen order type" className="flex gap-2">
        <button role="tab" aria-selected={board === "dine-in"} onClick={() => setBoard("dine-in")} className={`min-h-11 rounded-xl px-4 text-sm font-medium ${board === "dine-in" ? "bg-accent text-text" : "border border-line bg-surface text-primary"}`}>Dine-in</button>
        <button role="tab" aria-selected={board === "online"} onClick={() => setBoard("online")} className={`min-h-11 rounded-xl px-4 text-sm font-medium ${board === "online" ? "bg-accent text-text" : "border border-line bg-surface text-primary"}`}>Online orders</button>
      </div>
      {board === "dine-in" ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLS.map((c) => { const l = orders.filter((o) => o.status === c.k); return (
          <section key={c.k} aria-label={c.t} className="space-y-3 rounded-2xl bg-line/40 p-3">
            <h2 className="flex items-center justify-between px-1 text-lg">{c.t}<Badge>{l.length}</Badge></h2>
            {l.length === 0 ? <p className="p-4 text-center text-sm text-muted">Nothing here</p> : l.map((o) => <OrderCard key={o.id} o={o} compact />)}
          </section>); })}
      </div> : <OnlineKitchenOrders />}
    </div>
  );
}
