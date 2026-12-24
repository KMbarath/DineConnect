import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const STEPS = ["new", "accepted", "preparing", "ready", "served"];
export const LABEL: Record<string, string> = { new: "Sent", accepted: "Accepted", preparing: "Preparing", ready: "Ready", served: "Served", cancelled: "Cancelled" };
export const TONE: Record<string, "neutral" | "green" | "amber" | "red" | "blue" | "new"> = { new: "new", accepted: "blue", preparing: "amber", ready: "green", served: "neutral", cancelled: "red", out_for_delivery: "new", completed: "green" };

export function Progress({ status }: { status: string }) {
  if (status === "cancelled") return <p className="text-sm font-medium text-danger">This order was cancelled.</p>;
  const idx = STEPS.indexOf(status);
  return (
    <ol className="flex items-center" aria-label={`Order status: ${LABEL[status]}`}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 items-center last:flex-none">
          <span className={cn("flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs", i < idx ? "border-forest bg-forest text-on-primary" : i === idx ? "border-forest bg-forest-soft text-forest" : "border-line text-muted")}>{i < idx ? <Check size={14} /> : i + 1}</span>
          {i < STEPS.length - 1 && <span className={cn("h-0.5 flex-1", i < idx ? "bg-forest" : "bg-line")} />}
        </li>
      ))}
    </ol>
  );
}
