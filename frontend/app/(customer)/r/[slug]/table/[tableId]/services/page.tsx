"use client";
import Link from "next/link";
import { useState } from "react";
import { Droplets, HandHelping, HandPlatter, Pizza, Utensils, MessageCircle } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { Button, Card, Empty, Input, useToast } from "@/components/ui";

const OPTIONS = [
  { type: "need_waiter", label: "Call waiter", icon: HandPlatter }, { type: "need_water", label: "Need water", icon: Droplets },
  { type: "extra_plates", label: "Extra plates", icon: Pizza }, { type: "cutlery", label: "Cutlery", icon: Utensils },
  { type: "assistance", label: "Need assistance", icon: HandHelping }, { type: "other", label: "Something else", icon: MessageCircle },
];

export default function Services() {
  const { guest, call, base } = useTable();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  if (!guest) return <main className="p-6"><Empty title="Request ordering access first" hint="Once your table is active you can call a waiter from here." action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  const send = async (type: string) => {
    setBusy(type);
    try { await call(`/sessions/${guest.sessionId}/service-requests`, { method: "POST", body: { type, note: note.trim() || null } }); toast("Your waiter has been notified.", "success"); setNote(""); }
    catch (e: any) { toast(e.message, e.status === 429 ? "info" : "error"); } finally { setBusy(null); }
  };
  return (
    <main className="space-y-4 p-4">
      <h1 className="text-2xl">How can we help?</h1>
      <div className="grid grid-cols-2 gap-3">
        {OPTIONS.map((o) => (
          <button key={o.type} disabled={busy !== null} onClick={() => send(o.type)} className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-card p-4 shadow-soft active:scale-[.98] disabled:opacity-50">
            <o.icon className="text-forest" size={28} /><span className="font-medium">{o.label}</span>
          </button>
        ))}
      </div>
      <Card className="p-4"><label htmlFor="n" className="mb-1 block text-sm font-medium">Add a note (optional)</label><Input id="n" maxLength={300} placeholder="e.g. two more glasses, please" value={note} onChange={(e) => setNote(e.target.value)} /></Card>
    </main>
  );
}
