"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, PackageCheck } from "lucide-react";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";
import { PageTitle } from "@/components/staff/common";

type OrderAction = { status: string; label: string };
const orderActions = (order: any): OrderAction[] => {
  if (order.status === "new") return [{ status: "accepted", label: "Accept" }, { status: "cancelled", label: "Cancel" }];
  if (order.status === "accepted") return [{ status: "preparing", label: "Start preparing" }, { status: "cancelled", label: "Cancel" }];
  if (order.status === "preparing") return order.fulfillment === "pickup"
    ? [{ status: "ready", label: "Mark ready" }, { status: "cancelled", label: "Cancel" }]
    : [{ status: "out_for_delivery", label: "Send for delivery" }, { status: "cancelled", label: "Cancel" }];
  if (order.status === "ready" || order.status === "out_for_delivery") return [{ status: "completed", label: "Complete" }];
  return [];
};
const reservationActions = (reservation: any): OrderAction[] => {
  const isDue = new Date(reservation.starts_at).getTime() <= Date.now();
  if (reservation.status === "booked") {
    return [{ status: "restaurant_confirmed", label: "Confirm booking" }, { status: "cancelled", label: "Cancel" }, ...(isDue ? [{ status: "no_show", label: "Release table" }] : [])];
  }
  if (reservation.status === "restaurant_confirmed" || reservation.status === "awaiting_confirmation") {
    return [{ status: "cancelled", label: "Cancel" }, ...(isDue ? [{ status: "no_show", label: "Release table" }] : [])];
  }
  if (reservation.status === "confirmed") {
    return [{ status: "checked_in", label: "Check in" }, { status: "cancelled", label: "Cancel" }, ...(isDue ? [{ status: "no_show", label: "Release table" }] : [])];
  }
  if (reservation.status === "checked_in") return [{ status: "completed", label: "Complete visit" }];
  return [];
};

function Tone({ status }: { status: string }) {
  const tone = ["accepted", "confirmed", "restaurant_confirmed", "checked_in"].includes(status) ? "blue"
    : ["preparing"].includes(status) ? "amber"
      : ["booked", "awaiting_confirmation"].includes(status) ? "bill"
        : ["new", "out_for_delivery"].includes(status) ? "new"
          : ["ready", "completed"].includes(status) ? "green"
            : ["cancelled", "no_show"].includes(status) ? "red" : "neutral";
  return <Badge tone={tone} className="capitalize">{status.replaceAll("_", " ")}</Badge>;
}

export function CustomerService({ readonly = false }: { readonly?: boolean }) {
  const { api } = useStaff();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"orders" | "reservations">("orders");
  const orders = useQuery({ queryKey: ["customer-service-orders"], queryFn: () => api("/staff/customer-orders"), refetchInterval: 10000 });
  const reservations = useQuery({ queryKey: ["customer-service-reservations"], queryFn: () => api("/staff/reservations"), refetchInterval: 10000 });

  async function update(path: string, body: { status: string }, key: string, message: string) {
    try {
      await api(path, { method: "PATCH", body });
      await queryClient.invalidateQueries({ queryKey: [key] });
      toast(message, "success");
    } catch (e: any) { toast(e.message, "error"); }
  }

  const data = tab === "orders" ? orders : reservations;
  return <div>
    <PageTitle title="Customer orders & reservations" sub="Online pickup, delivery and table bookings — separate from dining-room QR sessions." right={readonly ? <Badge tone="blue">View only</Badge> : undefined} />
    <div role="tablist" aria-label="Customer service" className="mb-4 flex gap-2">
      <button role="tab" aria-selected={tab === "orders"} onClick={() => setTab("orders")} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium ${tab === "orders" ? "bg-accent text-text" : "border border-line bg-surface text-primary"}`}><PackageCheck size={17} />Pickup & delivery</button>
      <button role="tab" aria-selected={tab === "reservations"} onClick={() => setTab("reservations")} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium ${tab === "reservations" ? "bg-accent text-text" : "border border-line bg-surface text-primary"}`}><CalendarDays size={17} />Reservations</button>
    </div>
    {data.isLoading && <Skeleton className="h-40" />}
    {data.error && <ErrorNote error={data.error} retry={() => data.refetch()} />}
    {!data.isLoading && !data.error && !(data.data?.data || []).length && <Empty title={tab === "orders" ? "No online orders" : "No reservations"} hint="New customer activity will appear here." />}

    {tab === "orders" && <ul className="space-y-3">{(orders.data?.data || []).map((order: any) => <li key={order.id}><Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{order.order_number} · <span className="capitalize">{order.fulfillment}</span></p><p className="mt-1 text-sm">{order.customer_name} · {order.customer_phone}</p><p className="text-xs text-muted">{order.customer_email} · {new Date(order.created_at).toLocaleString()}</p></div><Tone status={order.status} /></div>
      <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">{order.items.map((item: any) => <li key={item.id} className="flex justify-between gap-3"><span>{item.quantity} × {item.name}{item.variant_name ? ` · ${item.variant_name}` : ""}</span><span>{money(item.line_total)}</span></li>)}</ul>
      {order.fulfillment === "delivery" && <p className="mt-3 rounded-xl bg-paper p-3 text-sm"><b>Deliver to:</b> {order.delivery_address}</p>}
      {order.note && <p className="mt-2 text-sm text-muted"><b>Note:</b> {order.note}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><span className="font-semibold">Total · {money(order.total)}</span>
        {!readonly && <div className="flex flex-wrap gap-2">{orderActions(order).map((action) => <Button key={action.status} size="sm" variant={action.status === "cancelled" ? "outline" : "primary"} onClick={() => update(`/staff/customer-orders/${order.id}`, { status: action.status }, "customer-service-orders", `Order ${action.label.toLowerCase()}.`)}>{action.label}</Button>)}</div>}
      </div>
    </Card></li>)}</ul>}

    {tab === "reservations" && <ul className="space-y-3">{(reservations.data?.data || []).map((reservation: any) => <li key={reservation.id}><Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{new Date(reservation.starts_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p><p className="mt-1 text-sm">{reservation.customer_name} · {reservation.party_size} guests · Table {reservation.table_number}</p><p className="text-xs text-muted">{reservation.customer_email} · {reservation.customer_phone}</p></div><Tone status={reservation.status} /></div>
      {reservation.note && <p className="mt-3 text-sm text-muted"><b>Note:</b> {reservation.note}</p>}
      {reservation.reminder_sent_at && <p className="mt-2 text-xs text-muted">Confirmation email sent {new Date(reservation.reminder_sent_at).toLocaleString()}</p>}
      {!readonly && reservationActions(reservation).length > 0 && <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">{reservationActions(reservation).map((action) => <Button key={action.status} size="sm" variant={action.status === "cancelled" || action.status === "no_show" ? "outline" : "primary"} onClick={() => update(`/staff/reservations/${reservation.id}`, { status: action.status }, "customer-service-reservations", `Reservation ${action.label.toLowerCase()}.`)}>{action.label}</Button>)}</div>}
    </Card></li>)}</ul>}
  </div>;
}
