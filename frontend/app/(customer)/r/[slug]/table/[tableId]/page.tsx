"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, UtensilsCrossed, Users } from "lucide-react";
import { request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { Button, Card, ErrorNote, Skeleton } from "@/components/ui";
import { pad2 } from "@/lib/utils";

export default function TableLanding() {
  const { tableId, base, guest, ready } = useTable();
  const urlQ = useSearchParams().get("q");
  // The QR token arrives once (from the scanned URL). Remember it for this table so "Back to table" keeps working.
  const [q, setQ] = useState<string | null>(urlQ);
  useEffect(() => {
    try {
      const key = `qr:${tableId}`;
      if (urlQ) { localStorage.setItem(key, urlQ); setQ(urlQ); } else setQ(localStorage.getItem(key));
    } catch {}
  }, [urlQ, tableId]);
  // remember the QR token so deep links keep working after navigation
  const info = useQuery({ queryKey: ["table", tableId, q], queryFn: () => request(`/tables/${tableId}${q ? `?q=${encodeURIComponent(q)}` : ""}`), retry: false });

  if (info.isLoading || !ready) return <div className="space-y-4 p-6"><Skeleton className="h-44" /><Skeleton className="h-10 w-2/3" /><Skeleton className="h-12" /></div>;
  if (info.error) return <div className="p-6"><ErrorNote error={info.error} retry={() => info.refetch()} /></div>;
  const { restaurant: r, table, session_state: state } = info.data;
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";

  return (
    <main>
      <div className="relative h-52 overflow-hidden bg-forest" style={r.cover_url ? { backgroundImage: `url(${r.cover_url})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        <div className="absolute inset-0 bg-gradient-to-t from-forest-dark/90 to-forest-dark/10" />
        <div className="absolute inset-x-0 bottom-0 p-6 text-white">
          {r.logo_url && <img src={r.logo_url} alt="" className="mb-3 h-10 w-10 rounded-full object-cover" />}
          <h1 className="text-3xl leading-tight">Welcome to {r.name}!</h1>
          {r.tagline && <p className="mt-1 text-sm text-white/80">{r.tagline}</p>}
        </div>
      </div>
      <div className="space-y-4 p-6">
        <p className="text-lg">You're dining at <strong>Table {pad2(table.number)}</strong>.</p>

        {guest ? (
          <Card className="space-y-3 p-4">
            <p className="text-sm text-muted">You're part of this table's session as <b className="text-ink">{guest.name}</b>.</p>
            <Link href={`${base}/menu`}><Button className="w-full" size="lg"><UtensilsCrossed size={18} />Go to menu</Button></Link>
          </Card>
        ) : (
          <div className="space-y-3">
            <Link href={`${base}/menu`} className="block"><Button className="w-full" size="lg"><UtensilsCrossed size={18} />Explore menu</Button></Link>
            {state === "none" && <Link href={`${base}/session/activate${qs}`} className="block"><Button variant="outline" className="w-full" size="lg"><KeyRound size={18} />Request ordering access</Button></Link>}
            {state === "pending" && <p className="rounded-xl bg-[#F6E7C6] p-3 text-sm">Someone at this table has already asked for ordering access. Once the waiter approves, ask them for the table code.</p>}
            {(state === "active" || state === "bill_requested") && <Link href={`${base}/session/join`} className="block"><Button variant="outline" className="w-full" size="lg"><Users size={18} />Join existing session</Button></Link>}
            <p className="text-center text-sm text-muted">Browsing is open to everyone. Ordering needs a quick OK from your waiter.</p>
          </div>
        )}
      </div>
    </main>
  );
}
