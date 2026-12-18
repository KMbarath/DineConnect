"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BillView } from "@/components/customer/bill-view";
import { useTable } from "@/components/customer/session-context";
import { Button, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";

export default function Bill() {
  const { guest, call, base, sessionStatus } = useTable();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["bill", guest?.sessionId], enabled: !!guest, retry: false, queryFn: () => call(`/sessions/${guest!.sessionId}/bill`) });
  if (!guest) return <main className="p-6"><Empty title="No active table session" action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  const request = async () => { setBusy(true); try { await call(`/sessions/${guest.sessionId}/bill`, { method: "POST" }); toast("Your waiter knows you're ready for the bill.", "success"); q.refetch(); } catch (e: any) { toast(e.message, "error"); } finally { setBusy(false); } };
  const noBill = (q.error as any)?.code === "no_bill";
  return (
    <main className="space-y-4 p-4">
      <h1 className="text-2xl">Table bill</h1>
      {q.isLoading && <Skeleton className="h-72" />}
      {q.error && !noBill && <ErrorNote error={q.error} retry={() => q.refetch()} />}
      {noBill && <Empty title="No bill yet" hint="When you're ready to wrap up, request the bill and it will include every order from your table." action={<Button loading={busy} onClick={request}>Request bill</Button>} />}
      {q.data && <>
        <BillView bill={q.data} />
        {q.data.status !== "paid" && <div className="grid gap-2">
          <Button size="lg" onClick={() => router.push(`${base}/checkout`)}>Pay {q.data.amount_due} online</Button>
          {sessionStatus !== "bill_requested" && <Button variant="outline" loading={busy} onClick={request}>Let the waiter know I'm done</Button>}
          <p className="text-center text-xs text-muted">Prefer to pay by cash or card at the table? Your waiter will bring the machine.</p>
        </div>}
        {q.data.status === "paid" && <p className="rounded-xl bg-forest-soft p-3 text-center text-forest">Paid in full. Receipt {q.data.receipt_number}</p>}
      </>}
    </main>
  );
}
