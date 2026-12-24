"use client";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { customerRequest, CustomerAccount, loadCustomer } from "@/lib/customer";
import { Badge, Button, Card, Empty, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";
import { useEffect, useState } from "react";

function Status({ status }: { status: string }) {
  const text: Record<string, string> = {
    new: "Waiting for restaurant", accepted: "Accepted", preparing: "Being prepared",
    ready: "Ready for pickup", out_for_delivery: "On the way", completed: "Completed", cancelled: "Cancelled",
  };
  const tone: Record<string, "neutral" | "new" | "blue" | "amber" | "green" | "red"> = {
    new: "new", accepted: "blue", preparing: "amber", ready: "green",
    out_for_delivery: "new", completed: "green", cancelled: "red",
  };
  return <Badge tone={tone[status] || "neutral"} className="capitalize">{text[status] || status.replaceAll("_", " ")}</Badge>;
}

export function CustomerOrdersPage() {
  const [customer, setCustomer] = useState<CustomerAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["customer-orders"], queryFn: () => customerRequest("/customer/orders"), enabled: authReady && !!customer, refetchInterval: 15000 });
  useEffect(() => { setCustomer(loadCustomer()?.customer || null); setAuthReady(true); }, []);
  async function cancel(id: string) {
    try {
      await customerRequest(`/customer/orders/${id}/cancel`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["customer-orders"] });
      toast("Order cancelled.", "success");
    } catch (e: any) { toast(e.message, "error"); }
  }
  if (!authReady) return <main className="mx-auto max-w-4xl px-4 py-7"><Skeleton className="h-40" /></main>;
  if (!customer) return <main className="mx-auto max-w-xl px-4 py-12"><Card className="p-6 text-center"><h1 className="font-display text-3xl">Your orders</h1><p className="mt-2 text-sm text-muted">Sign in to view your pickup and delivery orders.</p><Link className="mt-5 inline-flex rounded-xl bg-forest px-4 py-3 text-sm font-medium text-on-primary" href="/customer/login?next=%2Fcustomer%2Forders">Sign in</Link></Card></main>;
  return <main className="mx-auto max-w-4xl px-4 py-7">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Customer account</p><h1 className="font-display text-3xl">Your orders</h1></div><Link href="/order" className="rounded-xl bg-forest px-4 py-3 text-sm font-medium text-on-primary">Order food</Link></div>
    {q.isLoading && <Skeleton className="h-40" />}
    {q.error && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-4 text-sm text-danger">{(q.error as Error).message}</p>}
    {!q.isLoading && !q.error && !q.data?.data.length && <Empty title="No orders yet" hint="Browse the menu to start an order." />}
    <ul className="space-y-3">{(q.data?.data || []).map((order: any) => <li key={order.id}><Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{order.order_number} · <span className="capitalize">{order.fulfillment}</span></p><p className="mt-1 text-xs text-muted">{new Date(order.created_at).toLocaleString()}</p></div><Status status={order.status} /></div>
      <ul className="mt-4 space-y-1 border-t border-line pt-3 text-sm">{order.items.map((item: any) => <li key={item.id} className="flex justify-between gap-3"><span>{item.quantity} × {item.name}{item.variant_name ? ` · ${item.variant_name}` : ""}</span><span>{money(item.line_total)}</span></li>)}</ul>
      {order.fulfillment === "delivery" && <p className="mt-3 text-sm text-muted">{order.delivery_address}</p>}
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3"><span className="text-sm text-muted">Total · payment at {order.fulfillment}</span><span className="font-semibold">{money(order.total)}</span></div>
      {["new", "accepted"].includes(order.status) && <Button className="mt-3" variant="outline" size="sm" onClick={() => cancel(order.id)}>Cancel order</Button>}
    </Card></li>)}</ul>
  </main>;
}
