"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { Badge, Button, Card, Empty, useToast } from "@/components/ui";
import { money } from "@/lib/utils";

export default function CartPage() {
  const { guest, cart, call, base, sessionStatus } = useTable();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID()); // one idempotency key per order attempt

  if (!guest) return <main className="p-6"><Empty title="No active table session" hint="Request ordering access to start a shared cart." action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  const act = async (id: string, fn: () => Promise<any>) => { setBusy(id); try { await fn(); } catch (e: any) { toast(e.message, "error"); } finally { setBusy(null); } };
  const patch = (id: string, body: object) => act(id, () => call(`/cart/items/${id}`, { method: "PATCH", body }));
  const remove = (id: string) => act(id, () => call(`/cart/items/${id}`, { method: "DELETE" }));
  const place = async () => {
    setPlacing(true);
    try {
      await call(`/sessions/${guest.sessionId}/orders`, { method: "POST", body: {}, headers: { "Idempotency-Key": key } });
      setKey(crypto.randomUUID()); toast("Order sent to the kitchen", "success"); router.push(`${base}/orders`);
    } catch (e: any) { toast(e.message, "error"); } finally { setPlacing(false); }
  };
  const items = cart?.items || [];
  const blocked = items.some((i) => !i.available);
  return (
    <main className="space-y-4 p-4">
      <h1 className="text-2xl">Table cart</h1>
      <p className="text-sm text-muted">Everyone at your table sees and edits this same cart in real time.</p>
      {items.length === 0 ? <Empty title="Your cart is empty" hint="Add something delicious from the menu." action={<Link href={`${base}/menu`}><Button>Browse menu</Button></Link>} /> : <>
        <ul className="space-y-3">
          {items.map((i) => (
            <Card key={i.id} className="p-3">
              <li className="list-none">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="font-medium">{i.name}{i.variant_name && <span className="text-muted"> · {i.variant_name}</span>}</p>
                    {i.addons.length > 0 && <p className="text-xs text-muted">+ {i.addons.map((a: any) => a.name).join(", ")}</p>}
                    {i.instructions && <p className="text-xs italic text-muted">“{i.instructions}”</p>}
                    <p className="mt-0.5 text-xs text-muted">Added by {i.added_by_guest_id === guest.guestId ? "you" : i.added_by}</p>
                    {!i.available && <Badge tone="red" className="mt-1">{i.unavailable_reason}</Badge>}</div>
                  <p className="shrink-0 font-semibold">{money(i.line_total)}</p>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div className="flex items-center rounded-xl border border-line">
                    <Button variant="ghost" size="sm" aria-label={`Decrease ${i.name}`} disabled={busy === i.id} onClick={() => patch(i.id, { delta: -1 })}><Minus size={16} /></Button>
                    <span className="w-8 text-center font-medium">{i.quantity}</span>
                    <Button variant="ghost" size="sm" aria-label={`Increase ${i.name}`} disabled={busy === i.id} onClick={() => patch(i.id, { delta: 1 })}><Plus size={16} /></Button>
                  </div>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${i.name}`} onClick={() => remove(i.id)}><Trash2 size={16} /></Button>
                </div>
              </li>
            </Card>
          ))}
        </ul>
        <Card className="space-y-1.5 p-4 text-sm">
          <Row l="Subtotal" v={cart!.subtotal} />
          {Number(cart!.discount) > 0 && <Row l="Discount" v={`-${cart!.discount}`} />}
          {Number(cart!.service_charge) > 0 && <Row l="Service charge" v={cart!.service_charge} />}
          <Row l="Taxes" v={cart!.tax} />
          <div className="flex justify-between border-t border-line pt-2 text-lg font-semibold"><span>Total</span><span>{money(cart!.total)}</span></div>
        </Card>
        {blocked && <p className="text-sm text-danger">Some items are no longer available. Remove them to continue.</p>}
        <Button size="lg" className="w-full" loading={placing} disabled={blocked || sessionStatus === "pending"} onClick={place}>Place order</Button>
      </>}
    </main>
  );
}
const Row = ({ l, v }: { l: string; v: string }) => <div className="flex justify-between"><span className="text-muted">{l}</span><span>{money(v.replace("-", ""))}{v.startsWith("-") ? " off" : ""}</span></div>;
