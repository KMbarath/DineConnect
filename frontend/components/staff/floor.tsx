"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Users, X } from "lucide-react";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, ErrorNote, Modal, Skeleton, useToast } from "@/components/ui";
import { FLOOR, SERVICE_LABEL, StatusBadge } from "./common";
import { OrderCard } from "./orders";
import { money, pad2, timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function FloorBoard() {
  const { api, me, can } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [code, setCode] = useState<{ table: number; code: string; ttl: number } | null>(null);
  const floor = useQuery({ queryKey: ["floor"], queryFn: () => api("/staff/floor"), refetchInterval: 30000 });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => api(`/tables/${id}/approve-session`, { method: "POST", body: { approve } }),
    onSuccess: (r, v) => { qc.invalidateQueries({ queryKey: ["floor"] }); const t = floor.data.data.find((x: any) => x.id === v.id); if (r.code) setCode({ table: t.number, code: r.code, ttl: r.expires_in_seconds }); else toast("Request rejected"); },
    onError: (e: any) => toast(e.message, "error"),
  });
  if (floor.isLoading) return <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  if (floor.error) return <ErrorNote error={floor.error} retry={() => floor.refetch()} />;
  const tables: any[] = floor.data.data;
  const pending = tables.filter((t) => t.status === "activation_requested");
  const shown = filter === "all" ? tables : tables.filter((t) => t.status === filter);
  const canApprove = can("owner", "manager", "waiter");
  return (
    <div className="space-y-5">
      {pending.length > 0 && canApprove && <section aria-label="Pending requests" className="space-y-2">
        {pending.map((t) => (
          <Card key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-saffron bg-[#FBF0D6] p-4">
            <div><p className="font-medium">Table {pad2(t.number)} is requesting ordering access.</p><p className="flex items-center gap-1 text-sm text-muted"><Clock size={14} />{timeAgo(t.since)}</p></div>
            <div className="flex gap-2"><Button loading={decide.isPending} onClick={() => decide.mutate({ id: t.id, approve: true })}><Check size={16} />Approve</Button><Button variant="outline" onClick={() => decide.mutate({ id: t.id, approve: false })}><X size={16} />Reject</Button></div>
          </Card>))}
      </section>}
      <div className="flex flex-wrap gap-1.5 text-sm" role="group" aria-label="Filter tables">
        {["all", ...Object.keys(FLOOR)].map((k) => <button key={k} onClick={() => setFilter(k)} className={cn("min-h-9 rounded-full px-3", filter === k ? "bg-ink text-white" : "bg-line/60")}>{k === "all" ? "All" : FLOOR[k].label}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        {shown.map((t) => (
          <button key={t.id} onClick={() => setOpenId(t.id)} className={cn("flex min-h-32 flex-col rounded-2xl border p-3 text-left transition-shadow hover:shadow-soft", FLOOR[t.status]?.cls)} aria-label={`Table ${t.number}, ${FLOOR[t.status]?.label}`}>
            <span className="font-display text-3xl leading-none">{pad2(t.number)}</span>
            <span className="mt-1 text-xs font-medium">{FLOOR[t.status]?.label}</span>
            <span className="mt-auto flex items-center justify-between pt-2 text-xs text-muted"><span className="flex items-center gap-1"><Users size={12} />{t.guests || 0}/{t.capacity}</span>{t.total && <span>{money(t.total)}</span>}</span>
          </button>))}
      </div>
      {shown.length === 0 && <p className="text-center text-muted">No tables with that status.</p>}
      <TableDrawer id={openId} onClose={() => setOpenId(null)} onCode={setCode} />
      <Modal open={!!code} onClose={() => setCode(null)} title={`Table ${code ? pad2(code.table) : ""} code`}>
        {code && <div className="space-y-3 text-center"><p className="font-display text-6xl tracking-[0.3em]">{code.code}</p><p className="text-sm text-muted">The host's phone also receives this automatically. Share it with other guests if they ask. It expires in {Math.round(code.ttl / 60)} min and is not stored in readable form.</p><Button onClick={() => setCode(null)}>Done</Button></div>}
      </Modal>
    </div>
  );
}

function TableDrawer({ id, onClose, onCode }: { id: string | null; onClose: () => void; onCode: (c: any) => void }) {
  const { api, can, me } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["table-detail", id], enabled: !!id, queryFn: () => api(`/staff/tables/${id}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["table-detail"] }); qc.invalidateQueries({ queryKey: ["floor"] }); qc.invalidateQueries({ queryKey: ["requests"] }); };
  const run = async (fn: () => Promise<any>, ok?: string) => { try { const r = await fn(); if (ok) toast(ok, "success"); refresh(); return r; } catch (e: any) { toast(e.message, "error"); } };
  const d = q.data; const s = d?.session;
  return (
    <Modal open={!!id} onClose={onClose} title={d ? `Table ${pad2(d.table.number)}` : "Table"}>
      {q.isLoading && <Skeleton className="h-48" />}
      {q.error && <ErrorNote error={q.error} />}
      {d && <div className="space-y-4">
        <div className="flex items-center gap-2"><Badge tone="green">{FLOOR[d.status]?.label}</Badge><span className="text-sm text-muted">Seats {d.table.capacity}</span></div>
        {!s && <p className="text-muted">No active session. When guests scan the QR and request access it appears here.</p>}
        {s && <>
          <div className="grid grid-cols-3 gap-2 text-center text-sm"><Card className="p-2"><p className="text-muted">Guests</p><b>{s.guests.length}</b></Card><Card className="p-2"><p className="text-muted">Duration</p><b>{s.duration_minutes} min</b></Card><Card className="p-2"><p className="text-muted">Bill</p><b>{s.bill ? money(s.bill.total) : "—"}</b></Card></div>
          <p className="text-sm text-muted">{s.guests.map((g: any) => g.name + (g.role === "host" ? " (host)" : "")).join(", ")}</p>
          {s.status === "pending" && can("owner", "manager", "waiter") && <div className="flex gap-2"><Button onClick={async () => { const r = await run(() => api(`/tables/${id}/approve-session`, { method: "POST", body: { approve: true } })); if (r?.code) onCode({ table: d.table.number, code: r.code, ttl: r.expires_in_seconds }); }}>Approve</Button><Button variant="outline" onClick={() => run(() => api(`/tables/${id}/approve-session`, { method: "POST", body: { approve: false } }), "Rejected")}>Reject</Button></div>}
          {s.status !== "pending" && can("owner", "manager", "waiter") && <Button variant="outline" size="sm" onClick={async () => { const r = await run(() => api(`/sessions/${s.id}/staff-code`, { method: "POST" })); if (r) onCode({ table: d.table.number, code: r.code, ttl: r.expires_in_seconds }); }}>Generate new table code</Button>}
          {s.service_requests.length > 0 && <section><h3 className="mb-1 text-lg">Service requests</h3><ul className="space-y-2">{s.service_requests.map((r: any) => <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#FBE3DC] p-2 text-sm"><span>{SERVICE_LABEL[r.type]}{r.note && ` · ${r.note}`}<span className="block text-xs text-muted">{timeAgo(r.created_at)}</span></span><span className="flex gap-1">{r.status === "open" && <Button size="sm" variant="outline" onClick={() => run(() => api(`/service-requests/${r.id}`, { method: "PATCH", body: { status: "acknowledged" } }))}>On it</Button>}<Button size="sm" onClick={() => run(() => api(`/service-requests/${r.id}`, { method: "PATCH", body: { status: "resolved" } }))}>Done</Button></span></li>)}</ul></section>}
          {s.cart.items.length > 0 && <section><h3 className="mb-1 text-lg">In the cart (not ordered yet)</h3><ul className="text-sm text-muted">{s.cart.items.map((i: any) => <li key={i.id}>{i.quantity}× {i.name} <span className="text-xs">— {i.added_by}</span></li>)}</ul></section>}
          <section><h3 className="mb-1 text-lg">Orders</h3>{s.orders.length === 0 ? <p className="text-sm text-muted">No orders yet.</p> : <div className="space-y-3">{s.orders.map((o: any) => <OrderCard key={o.id} o={o} />)}</div>}</section>
          {s.bill && <section><h3 className="mb-1 text-lg">Bill</h3><p className="text-sm">{money(s.bill.total)} total · paid {money(s.bill.amount_paid)} · <StatusBadge s={s.bill.status} /></p></section>}
          {can("owner", "manager", "waiter") && s.status !== "pending" && <Button variant="danger" size="sm" onClick={() => { if (confirm("Close this session? The table code and all guest devices will stop working.")) run(() => api(`/sessions/${s.id}/close`, { method: "POST" }), "Session closed").then(onClose); }}>Close session</Button>}
        </>}
      </div>}
    </Modal>
  );
}
