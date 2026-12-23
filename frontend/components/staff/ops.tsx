"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, Empty, ErrorNote, Input, Modal, Skeleton, useToast } from "@/components/ui";
import { BillView } from "@/components/customer/bill-view";
import { SERVICE_LABEL, StatusBadge } from "./common";
import { needsAdditionalTables, SessionSeating } from "./session-seating";
import { money, pad2, timeAgo } from "@/lib/utils";

export function RequestsList() {
  const { api } = useStaff(); const qc = useQueryClient(); const toast = useToast();
  const q = useQuery({ queryKey: ["requests"], queryFn: () => api("/staff/service-requests"), refetchInterval: 20000 });
  const set = async (id: string, status: string) => { try { await api(`/service-requests/${id}`, { method: "PATCH", body: { status } }); qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["floor"] }); } catch (e: any) { toast(e.message, "error"); } };
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.data.length) return <Empty title="All caught up" hint="Water, plates and other service calls appear here. Ordering-access approvals are under Sessions." />;
  return <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{q.data.data.map((r: any) => (
    <Card key={r.id} className="space-y-2 p-4"><li className="list-none space-y-2">
      <div className="flex items-center justify-between"><span className="font-display text-2xl">Table {pad2(r.table_number)}</span><StatusBadge s={r.status} /></div>
      <p className="text-sm text-muted">{r.host_name}'s party</p><p>{SERVICE_LABEL[r.type]}{r.note && <span className="text-muted"> · {r.note}</span>}</p><p className="text-xs text-muted">{timeAgo(r.created_at)}</p>
      <div className="flex gap-2">{r.status === "open" && <Button size="sm" variant="outline" onClick={() => set(r.id, "acknowledged")}>Acknowledge</Button>}<Button size="sm" onClick={() => set(r.id, "resolved")}>Resolve</Button></div></li></Card>))}</ul>;
}

export function SessionsList() {
  const { api, can } = useStaff(); const qc = useQueryClient(); const toast = useToast();
  const canManageSessions = can("manager", "waiter");
  const [code, setCode] = useState<string | null>(null);
  const [seatingSession, setSeatingSession] = useState<any | null>(null);
  const q = useQuery({ queryKey: ["sessions"], queryFn: () => api("/staff/sessions"), refetchInterval: 20000 });
  const seating = useQuery({ queryKey: ["floor"], queryFn: () => api("/staff/floor"), refetchInterval: 20000, enabled: canManageSessions });
  const run = async (fn: () => Promise<any>, ok: string) => { try { const r = await fn(); toast(ok, "success"); qc.invalidateQueries({ queryKey: ["sessions"] }); qc.invalidateQueries({ queryKey: ["floor"] }); return r; } catch (e: any) { toast(e.message, "error"); } };
  const approveSession = async (session: any) => {
    const tables = seating.data?.data || [];
    if (needsAdditionalTables(session, tables)) {
      setSeatingSession(session);
      return;
    }
    const result = await run(
      () => api(`/tables/${session.table_id}/approve-session`, {
        method: "POST",
        body: { approve: true, session_id: session.id, table_ids: [session.table_id] },
      }),
      "Party approved",
    );
    if (result?.code) setCode(result.code);
  };
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.data.length) return <Empty title="No live sessions" hint="Sessions appear when guests request ordering access." />;
  return (<>
    <table className="mobile-stack-table w-full text-left text-sm sm:min-w-[34rem]"><thead className="text-muted"><tr><th className="py-2">Table</th><th>Status</th><th>Opened</th><th /></tr></thead>
      <tbody className="divide-y divide-line">{q.data.data.map((s: any) => (
        <tr key={s.id}><td data-label="Table" className="py-3 font-display text-lg">{pad2(s.table_number)}<span className="block font-sans text-xs text-muted">{s.host_name}'s party · {s.party_size ? `${s.party_size} seats` : "party size not declared"}</span><span className="block font-sans text-xs text-muted">Tables {(s.tables || [{ number: s.table_number }]).map((table: any) => pad2(table.number)).join(", ")}</span></td><td data-label="Status"><StatusBadge s={s.status} /></td><td data-label="Opened">{timeAgo(s.created_at)}</td>
          <td data-label="Actions" className="space-x-2 py-2 text-right">
            {s.status === "pending" && canManageSessions && <><Button size="sm" onClick={() => approveSession(s)}>Approve</Button><Button size="sm" variant="outline" onClick={() => run(() => api(`/tables/${s.table_id}/approve-session`, { method: "POST", body: { approve: false, session_id: s.id } }), "Rejected")}>Reject</Button></>}
            {s.status !== "pending" && canManageSessions && <Button size="sm" variant="outline" onClick={async () => { const r = await run(() => api(`/sessions/${s.id}/staff-code`, { method: "POST" }), "New code ready"); if (r?.code) setCode(r.code); }}>New code</Button>}
            {s.status !== "pending" && canManageSessions && <Button size="sm" variant="ghost" onClick={() => { if (confirm("Close this session?")) run(() => api(`/sessions/${s.id}/close`, { method: "POST" }), "Closed"); }}>Close</Button>}
          </td></tr>))}</tbody></table>
    <Modal open={!!code} onClose={() => setCode(null)} title="Private party code"><p className="text-center font-display text-6xl tracking-[0.3em]">{code}</p><p className="mt-3 text-center text-sm text-muted">Share only with guests in this party. Shown once; the old code no longer works.</p></Modal>
    <SessionSeating
      session={seatingSession}
      tables={seating.data?.data || []}
      onClose={() => setSeatingSession(null)}
      onApprove={async (tableIds) => {
        if (!seatingSession) return;
        const result = await api(`/tables/${seatingSession.table_id}/approve-session`, {
          method: "POST",
          body: { approve: true, session_id: seatingSession.id, table_ids: tableIds },
        });
        toast("Party approved and seated", "success");
        qc.invalidateQueries({ queryKey: ["sessions"] });
        qc.invalidateQueries({ queryKey: ["floor"] });
        if (result.code) setCode(result.code);
        setSeatingSession(null);
      }}
      onError={(error) => toast(error instanceof Error ? error.message : "Could not assign tables", "error")}
    />
  </>);
}

export function BillingList() {
  const { api, can } = useStaff(); const qc = useQueryClient(); const toast = useToast();
  const q = useQuery({ queryKey: ["billing"], queryFn: () => api("/staff/billing"), refetchInterval: 20000 });
  const pay = async (b: any, method: string) => {
    if (!confirm(`Record ${method.replace("_", " ")} payment of ${money(b.amount_due)} for table ${b.table_number}?`)) return;
    try { await api(`/staff/billing/${b.session_id}/record-payment`, { method: "POST", body: { method } }); toast("Payment recorded", "success"); qc.invalidateQueries({ queryKey: ["billing"] }); qc.invalidateQueries({ queryKey: ["floor"] }); } catch (e: any) { toast(e.message, "error"); }
  };
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.data.length) return <Empty title="No open bills" hint="Bills appear here once a table requests one." />;
  return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{q.data.data.map((b: any) => (
    <Card key={b.id} className="space-y-2 p-4">
      <div className="flex items-center justify-between"><div><span className="font-display text-2xl">{b.table_numbers?.length > 1 ? `Tables ${b.table_numbers.map((n: number) => pad2(n)).join(", ")}` : `Table ${pad2(b.table_number)}`}</span><p className="text-xs text-muted">{b.host_name}'s private bill</p></div><StatusBadge s={b.status} /></div>
      <p className="text-sm text-muted">Orders {b.orders.join(", ")}</p>
      <div className="flex justify-between text-sm"><span>Total</span><b>{money(b.total)}</b></div><div className="flex justify-between text-sm"><span>Due</span><b>{money(b.amount_due)}</b></div>
      {b.status !== "paid" && can("owner", "manager") && <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" onClick={() => pay(b, "cash")}>Cash received</Button><Button size="sm" variant="outline" onClick={() => pay(b, "card_pos")}>Card machine</Button><Button size="sm" variant="outline" onClick={() => pay(b, "upi_pos")}>UPI at counter</Button></div>}
      {b.receipt_number && <p className="text-xs text-muted">Receipt {b.receipt_number}</p>}
    </Card>))}</div>;
}

export function PaymentsList() {
  const { api, can } = useStaff(); const qc = useQueryClient(); const toast = useToast();
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["payments"], queryFn: () => api("/staff/payments") });
  const payment = useQuery({
    queryKey: ["payment-detail", paymentId],
    queryFn: () => api(`/payments/${paymentId}`),
    enabled: paymentId !== null,
  });
  const refund = async (p: any) => {
    const v = window.prompt(`Refund amount (max ${p.amount}). Leave blank for full refund.`); if (v === null) return;
    const reason = window.prompt("Reason?") || undefined;
    try { await api(`/payments/${p.id}/refund`, { method: "POST", body: { amount: v ? Number(v) : undefined, reason } }); toast("Refund recorded", "success"); qc.invalidateQueries({ queryKey: ["payments"] }); } catch (e: any) { toast(e.message, "error"); }
  };
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.data.length) return <Empty title="No payments yet" />;
  return <>
    <table className="mobile-stack-table w-full text-left text-sm sm:min-w-[40rem]"><thead className="text-muted"><tr><th className="py-2">When</th><th>Table</th><th>Method</th><th>Amount</th><th>Status</th><th /></tr></thead>
      <tbody className="divide-y divide-line">{q.data.data.map((p: any) => <tr key={p.id}><td data-label="When" className="py-3">{new Date(p.captured_at || p.created_at).toLocaleString()}</td><td data-label="Table">{pad2(p.table_number)}<span className="block text-xs text-muted">{p.host_name}'s party</span></td><td data-label="Method" className="capitalize">{(p.method || p.provider).replace("_", " ")}</td><td data-label="Amount">{money(p.amount)}{Number(p.refunded) > 0 && <span className="text-xs text-danger"> (−{money(p.refunded)})</span>}</td><td data-label="Status"><StatusBadge s={p.status} />{p.failure_reason && <span className="block text-xs text-muted">{p.failure_reason}</span>}</td>
        <td data-label="Actions" className="space-x-2 text-right"><Button size="sm" variant="outline" onClick={() => setPaymentId(p.id)}>View bill</Button>{["captured", "partially_refunded"].includes(p.status) && can("owner") && <Button size="sm" variant="outline" onClick={() => refund(p)}>Refund</Button>}</td></tr>)}</tbody></table>
    <Modal open={paymentId !== null} onClose={() => setPaymentId(null)} title={payment.data?.bill?.receipt_number ? `Bill · ${payment.data.bill.receipt_number}` : "Payment bill"}>
      {payment.isLoading && <Skeleton className="h-40" />}
      {payment.error && <ErrorNote error={payment.error} retry={() => payment.refetch()} />}
      {payment.data?.bill && <BillView bill={payment.data.bill} />}
    </Modal>
  </>;
}
