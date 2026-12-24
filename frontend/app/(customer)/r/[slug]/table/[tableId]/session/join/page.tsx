"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ApiError, request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { Button, FieldError, Input, Label } from "@/components/ui";

const schema = z.object({ display_name: z.string().trim().min(1, "Tell us your name").max(60), code: z.string().regex(/^\d{4,10}$/, "Enter the digits your host sees") });

export default function Join() {
  const { tableId, base, setGuest } = useTable();
  const router = useRouter();
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const f = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { display_name: "", code: "" } });

  const submit = f.handleSubmit(async (v) => {
    setBusy(true); setErr(null);
    try {
      const r = await request("/sessions/join", { method: "POST", body: { table_id: tableId, ...v } });
      setGuest({ token: r.token, sessionId: r.session_id, guestId: r.guest_id, name: v.display_name });
      router.replace(`${base}/menu`);
    } catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  });
  const locked = err?.code === "locked_out";
  return (
    <main className="space-y-5 p-6">
      <h1 className="text-2xl">Join your table</h1>
      <p className="text-muted">Enter the code from someone in your party. Do not use a code from another party at this table.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><Label htmlFor="n">Your name</Label><Input id="n" autoComplete="given-name" {...f.register("display_name")} /><FieldError msg={f.formState.errors.display_name?.message} /></div>
        <div><Label htmlFor="c">Table code</Label><Input id="c" inputMode="numeric" autoComplete="one-time-code" maxLength={10} className="text-center font-display text-2xl tracking-[0.3em]" {...f.register("code")} /><FieldError msg={f.formState.errors.code?.message} /></div>
        {err && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-danger">{err.message}</p>}
        <Button size="lg" className="w-full" loading={busy} disabled={locked} type="submit">Join table</Button>
      </form>
    </main>
  );
}
