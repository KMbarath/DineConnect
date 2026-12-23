"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Copy, Hourglass } from "lucide-react";
import { request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { Button, Card, FieldError, Input, Label, useToast } from "@/components/ui";

const schema = z.object({
  display_name: z.string().trim().min(1, "Tell us your name").max(60),
  party_size: z.coerce.number().int().min(1, "At least one guest is required").max(50, "For larger parties, please ask a waiter"),
});

export default function Activate() {
  const { tableId, base, guest, setGuest, call, sessionStatus } = useTable();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ code: string } | null>(null);
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { display_name: "", party_size: 1 } });

  // once approved, the host claims the one-time code (shown exactly once)
  useEffect(() => {
    if (guest && sessionStatus === "active" && !code) {
      call(`/sessions/${guest.sessionId}/claim-code`, { method: "POST" }).then(setCode).catch(() => setCode({ code: "" }));
    }
  }, [guest, sessionStatus]); // eslint-disable-line

  const submit = form.handleSubmit(async (v) => {
    setBusy(true);
    try {
      const r = await request(`/tables/${tableId}/activation-request`, { method: "POST", body: v });
      setGuest({ token: r.token, sessionId: r.session_id, guestId: r.guest_id, name: v.display_name });
    } catch (e: any) { toast(e.message, "error"); }
    finally { setBusy(false); }
  });

  if (guest && code) return (
    <main className="space-y-5 p-6">
      <h1 className="text-2xl">Your table code</h1>
      {code.code ? <>
        <Card className="p-6 text-center">
          <p className="font-display text-5xl tracking-[0.3em]">{code.code}</p>
          <p className="mt-2 text-sm text-muted">Share this only with people in your party. Anyone who joins can see your party's shared cart and bill. The code expires soon and is shown once.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => { navigator.clipboard?.writeText(code.code); toast("Code copied", "success"); }}><Copy size={16} />Copy</Button>
        </Card>
      </> : <p className="text-sm text-muted">The code was already shown. You can make a new one from the Orders tab at any time.</p>}
      <Button size="lg" className="w-full" onClick={() => router.push(`${base}/menu`)}>Open your private order</Button>
    </main>
  );

  if (guest && sessionStatus === "pending") return (
    <main className="space-y-4 p-6 text-center">
      <Hourglass className="mx-auto mt-10 text-forest" size={40} />
      <h1 className="text-2xl">Waiting for your waiter</h1>
      <p className="text-muted">We've let the staff know. This page updates the moment they approve.</p>
    </main>
  );

  return (
    <main className="space-y-5 p-6">
      <h1 className="text-2xl">Request ordering access</h1>
      <p className="text-muted">A waiter will approve your private party session. If your party needs more than one table, staff will assign tables before opening one shared order and bill.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><Label htmlFor="n">Your name</Label><Input id="n" placeholder="e.g. Priya" autoComplete="given-name" {...form.register("display_name")} /><FieldError msg={form.formState.errors.display_name?.message} /></div>
        <div><Label htmlFor="party-size">People in your party</Label><Input id="party-size" type="number" min={1} max={50} {...form.register("party_size", { valueAsNumber: true })} /><FieldError msg={form.formState.errors.party_size?.message} /></div>
        <Button size="lg" className="w-full" loading={busy} type="submit">Send request</Button>
      </form>
    </main>
  );
}
