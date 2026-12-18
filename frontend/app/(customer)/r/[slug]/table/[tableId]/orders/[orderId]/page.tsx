"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { LABEL, Progress, TONE } from "@/components/customer/order-status";
import { Badge, Button, Card, ErrorNote, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";

export default function OrderTracking() {
  const { orderId } = useParams<{ orderId: string }>();
  const { call, base, guest } = useTable();
  const toast = useToast();
  const q = useQuery({ queryKey: ["orders", "one", orderId], enabled: !!guest, queryFn: () => call(`/orders/${orderId}`), refetchInterval: 15000 });
  if (q.isLoading) return <div className="p-4"><Skeleton className="h-60" /></div>;
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} retry={() => q.refetch()} /></div>;
  const o = q.data;
  const eta = o.estimated_ready_at && ["accepted", "preparing"].includes(o.status) ? Math.max(0, Math.round((new Date(o.estimated_ready_at).getTime() - Date.now()) / 60000)) : null;
  const cancel = async () => { try { await call(`/orders/${o.id}/cancel-request`, { method: "POST" }); toast("We've asked the staff to cancel this order.", "success"); } catch (e: any) { toast(e.message, "error"); } };
  return (
    <main className="space-y-4 p-4">
      <Link href={`${base}/orders`} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted"><ArrowLeft size={16} />All orders</Link>
      <div className="flex items-center justify-between"><h1 className="text-2xl">#{o.order_number}</h1><Badge tone={TONE[o.status]}>{LABEL[o.status]}</Badge></div>
      <Card className="space-y-3 p-4"><Progress status={o.status} />{eta !== null && <p className="text-sm">Ready in about <b>{eta} min</b></p>}{o.cancel_reason && <p className="text-sm text-danger">{o.cancel_reason}</p>}</Card>
      <Card className="divide-y divide-line">
        {o.items.map((i: any) => <div key={i.id} className="flex justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{i.quantity}× {i.name}{i.variant_name && ` · ${i.variant_name}`}</p>{i.addons.length > 0 && <p className="text-xs text-muted">+ {i.addons.map((a: any) => a.name).join(", ")}</p>}{i.instructions && <p className="text-xs italic text-muted">“{i.instructions}”</p>}</div><span>{money(i.line_total)}</span></div>)}
        <div className="flex justify-between p-3 font-semibold"><span>Total</span><span>{money(o.total)}</span></div>
      </Card>
      {["new", "accepted"].includes(o.status) && <Button variant="outline" className="w-full" onClick={cancel}>Ask to cancel</Button>}
    </main>
  );
}
