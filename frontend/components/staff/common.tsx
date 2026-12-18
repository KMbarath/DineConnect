"use client";
import { Badge } from "@/components/ui";

export const FLOOR: Record<string, { label: string; cls: string }> = {
  available: { label: "Available", cls: "border-line bg-card" },
  occupied: { label: "Occupied", cls: "border-forest/30 bg-forest-soft" },
  activation_requested: { label: "Activation requested", cls: "border-saffron bg-[#FBF0D6] ring-2 ring-saffron/40" },
  active_session: { label: "Active session", cls: "border-forest/40 bg-forest-soft" },
  new_order: { label: "New order", cls: "border-[#24527A] bg-[#DCE8F3] ring-2 ring-[#24527A]/30" },
  food_preparing: { label: "Food preparing", cls: "border-saffron/60 bg-[#FBF0D6]" },
  food_ready: { label: "Food ready", cls: "border-ok bg-[#D8EDDF] ring-2 ring-ok/40" },
  service_requested: { label: "Service requested", cls: "border-danger bg-[#FBE3DC] ring-2 ring-danger/40" },
  bill_requested: { label: "Bill requested", cls: "border-saffron bg-[#F6E7C6]" },
  payment_pending: { label: "Payment pending", cls: "border-saffron bg-[#F6E7C6]" },
};
export const SERVICE_LABEL: Record<string, string> = { need_waiter: "Needs a waiter", need_water: "Needs water", extra_plates: "Extra plates", cutlery: "Cutlery", assistance: "Assistance", other: "Other", paid_with_open_orders: "Paid, orders open" };
export const STATUS_TONE: Record<string, "neutral" | "green" | "amber" | "red" | "blue"> = { new: "blue", accepted: "blue", preparing: "amber", ready: "green", served: "neutral", cancelled: "red", created: "amber", captured: "green", failed: "red", refunded: "neutral", partially_refunded: "neutral", open: "amber", acknowledged: "blue", resolved: "green", paid: "green" };
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={STATUS_TONE[s] || "neutral"} className="capitalize">{s.replace("_", " ")}</Badge>;
export const NEXT: Record<string, { to: string; label: string; roles: string[] }[]> = {
  new: [{ to: "accepted", label: "Accept", roles: ["owner", "manager", "waiter", "kitchen"] }],
  accepted: [{ to: "preparing", label: "Start preparing", roles: ["owner", "manager", "kitchen"] }],
  preparing: [{ to: "ready", label: "Mark ready", roles: ["owner", "manager", "kitchen"] }],
  ready: [{ to: "served", label: "Mark served", roles: ["owner", "manager", "waiter"] }],
};
export const CANCELLABLE = ["new", "accepted", "preparing"];
export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl">{title}</h1>{sub && <p className="text-sm text-muted">{sub}</p>}</div>{right}</div>;
}
