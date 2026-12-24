"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { request } from "@/lib/api";
import { customerRequest, CustomerAccount, loadCustomer } from "@/lib/customer";
import { Badge, Button, Card, Empty, Input, Label, Skeleton } from "@/components/ui";
import { useToast } from "@/components/ui";

const RESERVATION_TONE: Record<string, "neutral" | "green" | "red" | "blue" | "bill"> = {
  booked: "bill",
  awaiting_confirmation: "bill",
  restaurant_confirmed: "blue",
  confirmed: "blue",
  checked_in: "blue",
  completed: "green",
  cancelled: "red",
  no_show: "red",
};

function localDateTime(hoursAhead: number) {
  const date = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  date.setMinutes(Math.ceil(date.getMinutes() / 30) * 30, 0, 0);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ReservationList() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [minTime, setMinTime] = useState("");
  const [maxTime, setMaxTime] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [customer, setCustomer] = useState<CustomerAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const q = useQuery({ queryKey: ["customer-reservations"], queryFn: () => customerRequest("/customer/reservations"), enabled: authReady && !!customer });
  const reservationSettings = useQuery({
    queryKey: ["online-reservation-settings"],
    queryFn: () => request("/customer/restaurant"),
  });
  const reservationsEnabled = reservationSettings.data?.reservation_reminders_enabled === true;

  useEffect(() => {
    const account = loadCustomer()?.customer || null;
    setCustomer(account);
    if (account?.phone) setPhone(account.phone);
    setStartsAt(localDateTime(1));
    setMinTime(localDateTime(0.5));
    setMaxTime(localDateTime(24 * 60));
    setAuthReady(true);
  }, []);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await customerRequest("/customer/reservations", { method: "POST", body: { starts_at: startsAt, party_size: Number(partySize), phone, note: note || null } });
      setNote("");
      await queryClient.invalidateQueries({ queryKey: ["customer-reservations"] });
      toast("Reservation booked. We’ll email you 15 minutes before to confirm.", "success");
    } catch (e: any) {
      setError(e.message || "We couldn't make that reservation.");
    } finally { setBusy(false); }
  }

  async function cancel(id: string) {
    try {
      await customerRequest(`/customer/reservations/${id}/cancel`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["customer-reservations"] });
      toast("Reservation cancelled.", "success");
    } catch (e: any) { toast(e.message, "error"); }
  }

  if (!authReady) return <Skeleton className="h-72" />;
  if (!customer) return <Card className="p-6 text-center">
    <h1 className="font-display text-3xl">Reserve a table</h1>
    <p className="mx-auto mt-2 max-w-md text-sm text-muted">Sign in or create a customer account to book a table and get an email reminder before your visit.</p>
    <div className="mt-5 flex justify-center gap-3"><Link className="rounded-xl bg-forest px-4 py-3 text-sm font-medium text-on-primary" href="/customer/login?next=%2Fcustomer%2Freservations">Sign in</Link><Link className="rounded-xl border border-line px-4 py-3 text-sm font-medium" href="/customer/signup?next=%2Fcustomer%2Freservations">Create account</Link></div>
  </Card>;

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
    <Card className="p-5 sm:p-6">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-soft text-forest"><CalendarDays size={21} /></span><div><h1 className="font-display text-2xl">Book a table</h1><p className="text-sm text-muted">Choose your arrival time and party size.</p></div></div>
      <form className="mt-5 space-y-4" onSubmit={create}>
        <div><Label htmlFor="reservation-time">Date and time</Label><Input id="reservation-time" type="datetime-local" required min={minTime} max={maxTime} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
        <div><Label htmlFor="party-size">Number of guests</Label><Input id="party-size" type="number" min={1} max={50} required value={partySize} onChange={(e) => setPartySize(e.target.value)} /></div>
        <div><Label htmlFor="reservation-phone">Phone number</Label><Input id="reservation-phone" type="tel" minLength={7} maxLength={30} required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div><Label htmlFor="reservation-note">Note (optional)</Label><Input id="reservation-note" maxLength={500} placeholder="Accessibility or seating request" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {error && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-danger">{error}</p>}
        {reservationSettings.isError && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-danger">We couldn’t check whether reservations are available. Please refresh and try again.</p>}
        {!reservationSettings.isLoading && !reservationSettings.isError && !reservationsEnabled && <p role="status" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-danger">Reservations are temporarily unavailable because email reminders are not configured. Please contact the restaurant.</p>}
        <Button type="submit" className="w-full" loading={busy} disabled={busy || !reservationsEnabled}>Reserve table</Button>
      </form>
      <p className="mt-4 text-xs leading-5 text-muted">When reservations are available, tables are held for 90 minutes. We’ll email you 15 minutes before your booking. Confirm that you’re coming by the booked time, or the table will be released.</p>
    </Card>

    <section>
      <h2 className="mb-3 font-display text-2xl">Your reservations</h2>
      {q.isLoading && <Skeleton className="h-40" />}
      {q.error && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-4 text-sm text-danger">{(q.error as Error).message}</p>}
      {!q.isLoading && !q.error && !q.data?.data.length && <Empty title="No reservations yet" hint="Your upcoming and past bookings will appear here." />}
      <ul className="space-y-3">{(q.data?.data || []).map((r: any) => <li key={r.id}><Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{new Date(r.starts_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p><p className="mt-1 text-sm text-muted">{r.party_size} guests · Table {r.table_number}</p></div><Badge tone={RESERVATION_TONE[r.status] || "neutral"} className="capitalize">{r.status.replaceAll("_", " ")}</Badge></div>
        {r.status === "booked" || r.status === "restaurant_confirmed" || r.status === "awaiting_confirmation" || r.status === "confirmed" ? <Button className="mt-3" size="sm" variant="outline" onClick={() => cancel(r.id)}>Cancel reservation</Button> : null}
      </Card></li>)}</ul>
    </section>
  </div>;
}

export function ReservationsPage() {
  return <main className="mx-auto min-h-[calc(100dvh-4rem)] max-w-6xl px-4 py-7">
    <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">DineConnect · table booking</p><p className="mt-1 text-sm text-muted">Reservations are separate from the dining-room QR ordering flow.</p></div>
    <ReservationList />
  </main>;
}
