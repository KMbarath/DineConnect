"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { API_URL, loadStaff } from "@/lib/api";
import { useStaff } from "@/lib/staff";
import { Button, Card, ErrorNote, Input, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";

const COLORS = ["#1F4D3A", "#C98B1B", "#24527A", "#B3402A", "#6B655A"];

export function Analytics({ compact }: { compact?: boolean }) {
  const { api } = useStaff(); const toast = useToast();
  const [start, setStart] = useState(""); const [end, setEnd] = useState(""); const [interval, setInterval_] = useState("day");
  const qs = new URLSearchParams({ ...(start && { start }), ...(end && { end }) }).toString();
  const o = useQuery({ queryKey: ["an", "overview", qs], queryFn: () => api(`/analytics/overview?${qs}`) });
  const sales = useQuery({ queryKey: ["an", "sales", qs, interval], queryFn: () => api(`/analytics/sales?${qs}&interval=${interval}`) });
  const stats = useQuery({ queryKey: ["an", "orders", qs], queryFn: () => api(`/analytics/orders?${qs}`), enabled: !compact });
  const pop = useQuery({ queryKey: ["an", "pop", qs], queryFn: () => api(`/analytics/popular-items?${qs}`), enabled: !compact });
  const tp = useQuery({ queryKey: ["an", "tables", qs], queryFn: () => api(`/analytics/table-performance?${qs}`), enabled: !compact });
  const download = async (kind: string) => {
    const a = loadStaff(); try { const r = await fetch(`${API_URL}/analytics/export?kind=${kind}&${qs}`, { headers: { Authorization: `Bearer ${a?.access}`, ...(a?.restaurantId && { "X-Restaurant-Id": a.restaurantId }) } }); if (!r.ok) throw new Error("Export failed"); const url = URL.createObjectURL(await r.blob()); const l = document.createElement("a"); l.href = url; l.download = `${kind}.csv`; l.click(); URL.revokeObjectURL(url); } catch (e: any) { toast(e.message, "error"); }
  };
  if (o.error) return <ErrorNote error={o.error} retry={() => o.refetch()} />;
  const d = o.data;
  const tiles = d ? [["Revenue", money(d.revenue)], ["Orders", d.total_orders], ["Avg order value", money(d.average_order_value)], ["Avg prep time", d.avg_prep_minutes != null ? `${d.avg_prep_minutes} min` : "—"], ["Cancelled", d.cancelled_orders], ["Avg table time", d.avg_session_minutes != null ? `${d.avg_session_minutes} min` : "—"]] : [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2"><Input type="date" aria-label="Start date" className="max-w-[10rem]" value={start} onChange={(e) => setStart(e.target.value)} /><Input type="date" aria-label="End date" className="max-w-[10rem]" value={end} onChange={(e) => setEnd(e.target.value)} />
        <select aria-label="Interval" className="min-h-11 rounded-xl border border-line bg-white px-3" value={interval} onChange={(e) => setInterval_(e.target.value)}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select>
        <Button variant="outline" onClick={() => download("sales")}><Download size={16} />Sales CSV</Button><Button variant="outline" onClick={() => download("orders")}><Download size={16} />Orders CSV</Button>
        {d && <span className="text-sm text-muted">{d.range.start} → {d.range.end} (default: last 30 days)</span>}</div>
      {!d ? <Skeleton className="h-24" /> : <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{tiles.map(([l, v]) => <Card key={l as string} className="p-4"><p className="text-xs text-muted">{l}</p><p className="mt-1 font-display text-2xl">{v}</p></Card>)}</div>}
      <Card className="p-4"><h2 className="mb-3 text-lg">Sales</h2>{sales.data?.data.length ? <div className="h-64"><ResponsiveContainer><LineChart data={sales.data.data.map((r: any) => ({ ...r, revenue: Number(r.revenue) }))}><CartesianGrid strokeDasharray="3 3" stroke="#E6DFD1" /><XAxis dataKey="period" fontSize={12} /><YAxis fontSize={12} /><Tooltip formatter={(v: any) => money(v)} /><Line type="monotone" dataKey="revenue" stroke="#1F4D3A" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div> : <p className="text-sm text-muted">No payments in this period yet.</p>}</Card>
      {!compact && <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="mb-3 text-lg">Peak hours (orders)</h2><div className="h-56"><ResponsiveContainer><BarChart data={stats.data?.peak_hours || []}><XAxis dataKey="hour" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="orders" fill="#C98B1B" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
          <Card className="p-4"><h2 className="mb-3 text-lg">Payment methods</h2>{d?.payment_methods.length ? <div className="h-56"><ResponsiveContainer><PieChart><Pie data={d.payment_methods.map((m: any) => ({ name: m.method, value: Number(m.amount) }))} dataKey="value" nameKey="name" outerRadius={80} label>{d.payment_methods.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v: any) => money(v)} /></PieChart></ResponsiveContainer></div> : <p className="text-sm text-muted">No payments yet.</p>}</Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {(["most", "least"] as const).map((k) => <Card key={k} className="p-4"><h2 className="mb-2 text-lg">{k === "most" ? "Most popular dishes" : "Least popular dishes"}</h2><ol className="space-y-1 text-sm">{pop.data?.[k].map((i: any, n: number) => <li key={n} className="flex justify-between rounded-lg bg-paper px-3 py-1.5"><span>{n + 1}. {i.name}</span><span className="text-muted">{i.quantity} sold · {money(i.revenue)}</span></li>) || <Skeleton className="h-20" />}</ol></Card>)}
        </div>
        <Card className="p-4"><h2 className="mb-2 text-lg">Table performance</h2><table className="mobile-stack-table w-full text-left text-sm sm:min-w-[30rem]"><thead className="text-muted"><tr><th className="py-1">Table</th><th>Sessions</th><th>Occupied hrs</th><th>Utilisation</th><th>Revenue</th></tr></thead><tbody className="divide-y divide-line">{tp.data?.data.map((t: any) => <tr key={t.table_number}><td data-label="Table" className="py-2">{t.table_number}</td><td data-label="Sessions">{t.sessions}</td><td data-label="Occupied hrs">{t.occupied_hours}</td><td data-label="Utilisation">{t.utilization_pct}%</td><td data-label="Revenue">{money(t.revenue)}</td></tr>)}</tbody></table></Card>
      </>}
    </div>
  );
}
