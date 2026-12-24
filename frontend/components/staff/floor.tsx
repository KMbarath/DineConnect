"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Users, X } from "lucide-react";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, ErrorNote, Modal, Skeleton, useToast } from "@/components/ui";
import { FLOOR, SERVICE_LABEL, STATUS_TONE, StatusBadge } from "./common";
import { OrderCard } from "./orders";
import { needsAdditionalTables, SessionSeating } from "./session-seating";
import { money, pad2, timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function FloorBoard() {
  const { api, me, can } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [code, setCode] = useState<{ table: number; code: string; ttl: number } | null>(null);
  const [seatingSession, setSeatingSession] = useState<any | null>(null);
  const floor = useQuery({ queryKey: ["floor"], queryFn: () => api("/staff/floor"), refetchInterval: 30000 });
  const decide = useMutation({
    mutationFn: ({ tableId, sessionId, approve, tableIds }: { tableId: string; sessionId: string; approve: boolean; tableIds?: string[] }) => api(`/tables/${tableId}/approve-session`, { method: "POST", body: { approve, session_id: sessionId, table_ids: tableIds } }),
    onSuccess: (r, v) => { qc.invalidateQueries({ queryKey: ["floor"] }); const t = floor.data.data.find((x: any) => x.id === v.tableId); if (r.code) setCode({ table: t.number, code: r.code, ttl: r.expires_in_seconds }); else toast("Request rejected"); },
  });
  if (floor.isLoading) return <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  if (floor.error) return <ErrorNote error={floor.error} retry={() => floor.refetch()} />;
  const tables: any[] = floor.data.data;
  const pending = floor.data.pending_requests || [];
  const shown = filter === "all" ? tables : tables.filter((t) => t.status === filter);
  const canApprove = can("manager", "waiter");
  const rejectRequest = async (request: any) => {
    try {
      await decide.mutateAsync({ tableId: request.table_id, sessionId: request.session_id, approve: false });
    } catch (error: any) {
      toast(error.message, "error");
    }
  };
  const approveRequest = async (request: any) => {
    if (needsAdditionalTables(request, tables)) {
      setSeatingSession(request);
      return;
    }
    try {
      await decide.mutateAsync({
        tableId: request.table_id,
        sessionId: request.session_id,
        approve: true,
        tableIds: [request.table_id],
      });
    } catch (error: any) {
      toast(error.message, "error");
    }
  };
  return (
    <div className="space-y-5">
      {pending.length > 0 && <section aria-label="Pending requests" className="space-y-2">
        {pending.map((request: any) => (
          <Card key={request.session_id} className="flex flex-wrap items-center justify-between gap-3 border-request bg-request-bg p-4">
            <div><p className="font-medium">Table {pad2(request.table_number)} · {request.host_name}'s private order{request.party_size ? ` · ${request.party_size} guests` : ""}</p><p className="flex items-center gap-1 text-sm text-muted"><Clock size={14} />{timeAgo(request.since)}</p></div>
            {canApprove ? <div className="flex gap-2"><Button loading={decide.isPending} onClick={() => approveRequest(request)}><Check size={16} />Approve</Button><Button variant="outline" onClick={() => rejectRequest(request)}><X size={16} />Reject</Button></div> : <span className="text-sm font-medium text-muted">Waiting for staff approval</span>}
          </Card>))}
      </section>}
      <div className="flex flex-wrap gap-1.5 text-sm" role="group" aria-label="Filter tables">
        {["all", ...Object.keys(FLOOR)].map((k) => <button key={k} onClick={() => setFilter(k)} className={cn("min-h-9 rounded-full px-3", filter === k ? "bg-accent text-text" : "bg-line/60")}>{k === "all" ? "All" : FLOOR[k].label}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        {shown.map((t) => (
          <button key={t.id} onClick={() => setOpenId(t.id)} className={cn("flex min-h-32 flex-col rounded-2xl border p-3 text-left transition-shadow hover:shadow-soft", FLOOR[t.status]?.cls)} aria-label={`Table ${t.number}, ${FLOOR[t.status]?.label}`}>
            <span className="font-display text-3xl leading-none">{pad2(t.number)}</span>
            <span className="mt-1 text-xs font-medium">{FLOOR[t.status]?.label}</span>
            <span className="mt-auto flex items-center justify-between pt-2 text-xs text-muted"><span className="flex items-center gap-1"><Users size={12} />{t.seats_filled ?? t.guests ?? 0}/{t.capacity} seats</span>{t.total && <span>{money(t.total)}</span>}</span>
            {t.session_count > 1 && <span className="mt-1 text-xs text-muted">{t.session_count} private parties</span>}
          </button>))}
      </div>
      {shown.length === 0 && <p className="text-center text-muted">No tables with that status.</p>}
      <TableDrawer id={openId} tables={tables} onClose={() => setOpenId(null)} onCode={setCode} />
      <SessionSeating
        session={seatingSession}
        tables={tables}
        onClose={() => setSeatingSession(null)}
        onApprove={async (tableIds) => {
          if (!seatingSession) return;
          const result = await decide.mutateAsync({
            tableId: seatingSession.table_id,
            sessionId: seatingSession.session_id || seatingSession.id,
            approve: true,
            tableIds,
          });
          setSeatingSession(null);
          if (!result.code) toast("Party approved", "success");
        }}
        onError={(error) => toast(error instanceof Error ? error.message : "Could not assign tables", "error")}
      />
      <Modal open={!!code} onClose={() => setCode(null)} title={`Table ${code ? pad2(code.table) : ""} party code`}>
        {code && <div className="space-y-3 text-center"><p className="font-display text-6xl tracking-[0.3em]">{code.code}</p><p className="text-sm text-muted">Share only with guests in this party. It expires in {Math.round(code.ttl / 60)} min and is not stored in readable form.</p><Button onClick={() => setCode(null)}>Done</Button></div>}
      </Modal>
    </div>
  );
}

function TableDrawer({ id, tables, onClose, onCode }: { id: string | null; tables: any[]; onClose: () => void; onCode: (c: any) => void }) {
  const { api, can, me } = useStaff();
  const canManageSessions = can("manager", "waiter");
  const qc = useQueryClient();
  const toast = useToast();
  const [seatingSession, setSeatingSession] = useState<any | null>(null);
  const q = useQuery({ queryKey: ["table-detail", id], enabled: !!id, queryFn: () => api(`/staff/tables/${id}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["table-detail"] }); qc.invalidateQueries({ queryKey: ["floor"] }); qc.invalidateQueries({ queryKey: ["requests"] }); };
  const run = async (fn: () => Promise<any>, ok?: string) => { try { const r = await fn(); if (ok) toast(ok, "success"); refresh(); return r; } catch (e: any) { toast(e.message, "error"); } };
  const d = q.data; const sessions: any[] = d?.sessions || [];
  return (
    <Modal open={!!id} onClose={onClose} title={d ? `Table ${pad2(d.table.number)}` : "Table"}>
      {q.isLoading && <Skeleton className="h-48" />}
      {q.error && <ErrorNote error={q.error} />}
      {d && <div className="space-y-4">
        <div className="flex items-center gap-2"><Badge tone={STATUS_TONE[d.status] || "neutral"}>{FLOOR[d.status]?.label}</Badge><span className="text-sm text-muted">Seats {d.table.capacity}</span></div>
        {!sessions.length && <p className="text-muted">No active private parties. When guests request access, each party appears here separately.</p>}
        {sessions.map((s) => <section key={s.id} className="space-y-3 rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg">{s.guests.find((g: any) => g.role === "host")?.name || "Guest"}'s private order</h3><p className="text-xs text-muted">{timeAgo(s.started_at)}</p></div><StatusBadge s={s.status} /></div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm"><Card className="p-2"><p className="text-muted">Party seats</p><b>{s.party_size || s.guests.length}</b></Card><Card className="p-2"><p className="text-muted">Duration</p><b>{s.duration_minutes} min</b></Card><Card className="p-2"><p className="text-muted">Bill</p><b>{s.bill ? money(s.bill.total) : "—"}</b></Card></div>
          <p className="text-sm text-muted">Tables: {(s.tables || []).map((table: any) => `Table ${pad2(table.number)} (${table.seats_allocated} seats)`).join(", ")}</p>
          <p className="text-sm text-muted">{s.guests.map((g: any) => g.name + (g.role === "host" ? " (host)" : "")).join(", ")}</p>
          {s.status === "pending" && canManageSessions && <div className="flex gap-2"><Button onClick={async () => {
            const pending = { ...s, table_id: s.primary_table_id, host_name: s.guests.find((g: any) => g.role === "host")?.name };
            if (needsAdditionalTables(pending, tables)) {
              setSeatingSession(pending);
              return;
            }
            const result = await run(
              () => api(`/tables/${s.primary_table_id}/approve-session`, {
                method: "POST",
                body: { approve: true, session_id: s.id, table_ids: [s.primary_table_id] },
              }),
              "Party approved",
            );
            if (result?.code) onCode({ table: s.table_number, code: result.code, ttl: result.expires_in_seconds });
          }}>Approve</Button><Button variant="outline" onClick={() => run(() => api(`/tables/${s.primary_table_id}/approve-session`, { method: "POST", body: { approve: false, session_id: s.id } }), "Rejected")}>Reject</Button></div>}
          {s.status !== "pending" && canManageSessions && <Button variant="outline" size="sm" onClick={async () => { const r = await run(() => api(`/sessions/${s.id}/staff-code`, { method: "POST" })); if (r) onCode({ table: d.table.number, code: r.code, ttl: r.expires_in_seconds }); }}>Generate party code</Button>}
          {s.service_requests.length > 0 && <section><h3 className="mb-1 text-lg">Service requests</h3><ul className="space-y-2">{s.service_requests.map((r: any) => <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-request-bg p-2 text-sm text-request"><span>{SERVICE_LABEL[r.type]}{r.note && ` · ${r.note}`}<span className="block text-xs text-muted">{timeAgo(r.created_at)}</span></span><span className="flex gap-1">{r.status === "open" && <Button size="sm" variant="outline" onClick={() => run(() => api(`/service-requests/${r.id}`, { method: "PATCH", body: { status: "acknowledged" } }))}>On it</Button>}<Button size="sm" onClick={() => run(() => api(`/service-requests/${r.id}`, { method: "PATCH", body: { status: "resolved" } }))}>Done</Button></span></li>)}</ul></section>}
          {s.cart.items.length > 0 && <section><h3 className="mb-1 text-lg">Private party cart</h3><ul className="text-sm text-muted">{s.cart.items.map((i: any) => <li key={i.id}>{i.quantity}× {i.name} <span className="text-xs">— {i.added_by}</span></li>)}</ul></section>}
          <section><h3 className="mb-1 text-lg">Orders</h3>{s.orders.length === 0 ? <p className="text-sm text-muted">No orders yet.</p> : <div className="space-y-3">{s.orders.map((o: any) => <OrderCard key={o.id} o={o} />)}</div>}</section>
          {s.bill && <section><h3 className="mb-1 text-lg">Private bill</h3><p className="text-sm">{money(s.bill.total)} total · paid {money(s.bill.amount_paid)} · <StatusBadge s={s.bill.status} /></p></section>}
          {canManageSessions && s.status !== "pending" && <Button variant="danger" size="sm" onClick={() => { if (confirm("Close this private party session? Its table code and guest devices will stop working.")) run(() => api(`/sessions/${s.id}/close`, { method: "POST" }), "Session closed").then(onClose); }}>Close party session</Button>}
        </section>)}
      </div>}
      <SessionSeating
        session={seatingSession}
        tables={tables}
        onClose={() => setSeatingSession(null)}
        onApprove={async (tableIds) => {
          if (!seatingSession) return;
          const result = await api(`/tables/${seatingSession.table_id}/approve-session`, {
            method: "POST",
            body: { approve: true, session_id: seatingSession.id, table_ids: tableIds },
          });
          toast("Party approved and seated", "success");
          refresh();
          if (result.code) onCode({ table: seatingSession.table_number, code: result.code, ttl: result.expires_in_seconds });
          setSeatingSession(null);
        }}
        onError={(error) => toast(error instanceof Error ? error.message : "Could not assign tables", "error")}
      />
    </Modal>
  );
}
