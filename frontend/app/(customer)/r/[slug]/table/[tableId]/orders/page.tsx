"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useTable } from "@/components/customer/session-context";
import { LABEL, Progress, TONE } from "@/components/customer/order-status";
import { Badge, Button, Card, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";
import { money, timeAgo } from "@/lib/utils";

export default function Orders() {
  const { guest, call, base } = useTable();
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["orders", guest?.sessionId], enabled: !!guest, queryFn: () => call(`/sessions/${guest!.sessionId}/orders`), refetchInterval: 30000 });
  if (!guest) return <main className="p-6"><Empty title="No active table session" action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  const newCode = async () => { try { const r = await call(`/sessions/${guest.sessionId}/code`, { method: "POST" }); setCode(r.code); } catch (e: any) { toast(e.message, "error"); } };
  return (
    <main className="space-y-4 p-4">
      <h1 className="text-2xl">Your table's orders</h1>
      {q.isLoading && <Skeleton className="h-32" />}
      {q.error && <ErrorNote error={q.error} retry={() => q.refetch()} />}
      {q.data?.data.length === 0 && <Empty title="No orders yet" hint="Add dishes to the table cart and place your first order." action={<Link href={`${base}/menu`}><Button>Browse menu</Button></Link>} />}
      {q.data?.data.map((o: any) => (
        <Link key={o.id} href={`${base}/orders/${o.id}`} className="block">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between"><span className="font-display text-lg">#{o.order_number}</span><Badge tone={TONE[o.status]}>{LABEL[o.status]}</Badge></div>
            <Progress status={o.status} />
            <p className="text-sm text-muted">{o.items.map((i: any) => `${i.quantity}× ${i.name}`).join(", ")}</p>
            <div className="flex justify-between text-sm"><span className="text-muted">{timeAgo(o.placed_at)}</span><span className="font-semibold">{money(o.total)}</span></div>
          </Card>
        </Link>
      ))}
      <Card className="space-y-2 p-4">
        <p className="flex items-center gap-2 font-medium"><KeyRound size={18} />Friends joining later?</p>
        <p className="text-sm text-muted">Make a fresh table code. The old one stops working.</p>
        {code ? <p className="text-center font-display text-4xl tracking-[0.3em]">{code}</p> : <Button variant="outline" onClick={newCode}>Generate new code</Button>}
      </Card>
    </main>
  );
}
