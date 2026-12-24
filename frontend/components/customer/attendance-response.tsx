"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { request } from "@/lib/api";
import { Button, Card } from "@/components/ui";

function AttendanceResponse() {
  const search = useSearchParams();
  const token = search.get("token") || "";
  const initialAction = search.get("action") === "cancel" ? "cancel" : "confirm";
  const [action, setAction] = useState<"confirm" | "cancel">(initialAction);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function respond() {
    setError("");
    setBusy(true);
    try {
      const result = await request("/customer/reservations/respond", { method: "POST", body: { token, action } });
      setStatus(result.status);
    } catch (e: any) {
      setError(e.message || "This reservation link could not be used.");
    } finally { setBusy(false); }
  }
  return <Card className="mx-auto w-full max-w-lg p-5 text-center sm:p-8">
    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Reservation check-in</p>
    <h1 className="mt-2 font-display text-3xl">{status === "confirmed" ? "Thanks for confirming" : status === "cancelled" ? "Reservation cancelled" : "Are you still coming?"}</h1>
    {status ? <p className="mt-3 text-sm text-muted">{status === "confirmed" ? "We look forward to seeing you." : "The table is available for other guests."}</p> : <>
      <p className="mt-3 text-sm text-muted">Please confirm by your reservation time so we can hold your table.</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button type="button" variant={action === "confirm" ? "primary" : "outline"} onClick={() => setAction("confirm")}>I’m coming</Button>
        <Button type="button" variant={action === "cancel" ? "danger" : "outline"} onClick={() => setAction("cancel")}>Cancel booking</Button>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-[var(--danger-bg)] p-3 text-left text-sm text-danger">{error}</p>}
      <Button className="mt-4 w-full" loading={busy} onClick={respond}>{action === "confirm" ? "Confirm attendance" : "Cancel reservation"}</Button>
    </>}
  </Card>;
}

import { Suspense } from "react";
export function AttendanceResponsePage() {
  return <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-8"><Suspense fallback={<Card className="h-56 w-full max-w-lg animate-pulse" />}><AttendanceResponse /></Suspense></main>;
}
