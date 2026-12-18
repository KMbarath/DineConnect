"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Copy, Wifi } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { Button, Card, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";

export default function WifiPage() {
  const { guest, call, base } = useTable();
  const toast = useToast();
  const sess = useQuery({ queryKey: ["session", guest?.sessionId], enabled: !!guest, queryFn: () => call(`/sessions/${guest!.sessionId}`) });
  const rid = sess.data?.restaurant.id;
  const q = useQuery({ queryKey: ["wifi", rid], enabled: !!rid, queryFn: () => call(`/restaurants/${rid}/wifi`) });
  if (!guest) return <main className="p-6"><Empty title="Join the table to see Wi-Fi details" action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  if (sess.isLoading || q.isLoading) return <div className="p-4"><Skeleton className="h-48" /></div>;
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} /></div>;
  const w = q.data;
  return (
    <main className="space-y-4 p-4">
      <h1 className="flex items-center gap-2 text-2xl"><Wifi className="text-forest" />Wi-Fi</h1>
      <Card className="space-y-4 p-5">
        <div><p className="text-xs uppercase tracking-wide text-muted">Network</p><p className="text-xl font-medium">{w.ssid}</p></div>
        {w.password && <div><p className="text-xs uppercase tracking-wide text-muted">Password</p><p className="font-mono text-xl">{w.password}</p>
          <Button className="mt-2" variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(w.password); toast("Password copied", "success"); }}><Copy size={16} />Copy password</Button></div>}
        <p className="text-sm text-muted">Security: {w.security}</p>
        {w.instructions && <p className="rounded-xl bg-paper p-3 text-sm">{w.instructions}</p>}
      </Card>
    </main>
  );
}
