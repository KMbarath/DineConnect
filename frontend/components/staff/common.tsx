"use client";
import { Badge } from "@/components/ui";

export const FLOOR: Record<string, { label: string; cls: string }> = {
  available: { label: "Available", cls: "border-line bg-card" },
  occupied: { label: "Occupied", cls: "border-info/30 bg-info-bg text-info" },
  activation_requested: { label: "Activation requested", cls: "border-request bg-request-bg text-request ring-2 ring-request/40" },
  active_session: { label: "Active session", cls: "border-info/40 bg-info-bg text-info" },
  new_order: { label: "New order", cls: "border-new bg-new-bg text-new ring-2 ring-new/30" },
  food_preparing: { label: "Food preparing", cls: "border-warning/60 bg-warning-bg text-warning" },
  food_ready: { label: "Food ready", cls: "border-success bg-success-bg text-success ring-2 ring-success/40" },
  service_requested: { label: "Service requested", cls: "border-request bg-request-bg text-request ring-2 ring-request/40" },
  bill_requested: { label: "Bill requested", cls: "border-bill bg-bill-bg text-bill" },
  payment_pending: { label: "Payment pending", cls: "border-danger bg-danger-bg text-danger" },
};
export const SERVICE_LABEL: Record<string, string> = { need_waiter: "Needs a waiter", need_water: "Needs water", extra_plates: "Extra plates", cutlery: "Cutlery", assistance: "Assistance", other: "Other", paid_with_open_orders: "Paid, orders open" };
export const STATUS_TONE: Record<string, "neutral" | "green" | "amber" | "red" | "blue" | "request" | "new" | "bill"> = {
  new: "new", accepted: "blue", preparing: "amber", ready: "green", served: "neutral", cancelled: "red",
  created: "red", captured: "green", failed: "red", refunded: "neutral", partially_refunded: "neutral",
  open: "request", acknowledged: "blue", resolved: "green", paid: "green",
  booked: "bill", awaiting_confirmation: "bill", restaurant_confirmed: "blue", confirmed: "blue",
  checked_in: "blue", completed: "green", no_show: "red", out_for_delivery: "new",
  occupied: "blue", active_session: "blue", activation_requested: "request", new_order: "new",
  food_preparing: "amber", food_ready: "green", service_requested: "request", bill_requested: "bill",
  payment_pending: "red", available: "neutral", pending: "request", active: "blue", closed: "neutral",
};
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={STATUS_TONE[s] || "neutral"} className="capitalize">{s.replace("_", " ")}</Badge>;
export const NEXT: Record<string, { to: string; label: string; roles: string[] }[]> = {
  new: [{ to: "accepted", label: "Accept", roles: ["waiter", "kitchen"] }],
  accepted: [{ to: "preparing", label: "Start preparing", roles: ["kitchen"] }],
  preparing: [{ to: "ready", label: "Mark ready", roles: ["kitchen"] }],
  ready: [{ to: "served", label: "Mark served", roles: ["waiter"] }],
};
export const CANCELLABLE = ["new", "accepted", "preparing"];
export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl">{title}</h1>{sub && <p className="text-sm text-muted">{sub}</p>}</div>{right}</div>;
}
