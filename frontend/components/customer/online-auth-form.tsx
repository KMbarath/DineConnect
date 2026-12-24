"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowRight, CalendarDays, Crown, ShieldCheck, ShoppingBag, Sparkles, UtensilsCrossed } from "lucide-react";
import { request } from "@/lib/api";
import { saveCustomer } from "@/lib/customer";
import { Button, Input, Label, PasswordInput } from "@/components/ui";

export function OnlineAuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const search = useSearchParams();
  const signup = mode === "signup";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries()) as Record<string, FormDataEntryValue>;
    if (signup && !String(body.phone || "").trim()) delete body.phone;
    try {
      const result = await request(`/customer/${signup ? "signup" : "login"}`, { method: "POST", body });
      saveCustomer({ access: result.access_token, customer: result.customer });
      const next = search.get("next");
      router.replace(next?.startsWith("/") && !next.startsWith("//") ? next : "/order");
    } catch (e: any) {
      setError(e.message || "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl items-stretch gap-3 lg:grid-cols-[1fr_.88fr] lg:gap-8">
      <aside className="relative isolate flex min-h-0 flex-col justify-between overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-[var(--primary)] via-[var(--primary-hover)] to-[var(--primary-hover)] p-4 text-on-primary shadow-[var(--shadow-panel)] sm:p-9 lg:min-h-[35rem] lg:rounded-[2rem] lg:p-11">
        <div aria-hidden="true" className="absolute -right-28 -top-32 -z-10 h-80 w-80 rounded-full border border-[var(--accent)]/20" />
        <div aria-hidden="true" className="absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full border border-[var(--accent)]/15" />
        <div aria-hidden="true" className="absolute -bottom-40 -left-24 -z-10 h-80 w-80 rounded-full bg-[var(--accent)]/[0.07] blur-2xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent)]/40 bg-surface/5 text-[var(--accent)]">
            <UtensilsCrossed size={21} />
          </span>
          <div>
            <p className="font-display text-lg font-semibold tracking-wide">DineConnect</p>
            <p className="text-[10px] uppercase tracking-[0.22em] text-on-primary/55">A finer way to dine</p>
          </div>
        </div>
        <div className="relative mt-8 hidden lg:my-auto lg:block lg:py-12">
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
            <Crown size={15} /> {signup ? "Your place at the table" : "Welcome to the table"}
          </p>
          <h2 className="max-w-xl font-display text-3xl leading-tight tracking-tight text-on-primary sm:text-4xl lg:text-5xl">
            {signup ? <>Good food.<br /><span className="text-[var(--accent)]">Made personal.</span></> : <>A lovely meal<br /><span className="text-[var(--accent)]">starts here.</span></>}
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-on-primary/70 sm:text-base sm:leading-7">
            {signup
              ? "Create one account for effortless ordering, table reservations and all the little details that make dining memorable."
              : "Your favourite dishes, thoughtful service and upcoming reservations are just a moment away."}
          </p>
        </div>
        <div className="relative mt-6 hidden grid-cols-2 gap-3 sm:grid-cols-3 lg:grid">
          <div className="flex items-center gap-2 rounded-xl border border-on-primary/10 bg-surface/[0.06] px-3 py-2.5 text-xs text-on-primary/85">
            <ShoppingBag size={16} className="shrink-0 text-[var(--accent)]" /> Easy ordering
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-on-primary/10 bg-surface/[0.06] px-3 py-2.5 text-xs text-on-primary/85">
            <CalendarDays size={16} className="shrink-0 text-[var(--accent)]" /> Table bookings
          </div>
          <div className="col-span-2 flex items-center gap-2 rounded-xl border border-on-primary/10 bg-surface/[0.06] px-3 py-2.5 text-xs text-on-primary/85 sm:col-span-1">
            <ShieldCheck size={16} className="shrink-0 text-[var(--accent)]" /> Your account, your way
          </div>
        </div>
      </aside>

      <section className="rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-8 lg:flex lg:items-center lg:rounded-[2rem] lg:p-10">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-4 sm:mb-8">
            <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bill-bg)] text-[var(--primary)]">
              <Sparkles size={18} />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">Customer account</p>
            <h1 className="mt-2 font-display text-3xl tracking-tight text-primary sm:text-4xl">{signup ? "Create your account" : "Welcome back"}</h1>
            <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">{signup ? "Order for pickup or delivery and manage your table reservations." : "Sign in to place orders and manage your reservations."}</p>
          </div>
          <form className="space-y-3 sm:space-y-5" onSubmit={submit}>
            {signup && <div><Label htmlFor="full_name" className="text-[13px] text-[var(--text)]">Full name</Label><Input id="full_name" name="full_name" autoComplete="name" required maxLength={200} className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" /></div>}
            <div><Label htmlFor="email" className="text-[13px] text-[var(--text)]">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required maxLength={320} className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" /></div>
            {signup && <div><Label htmlFor="phone" className="text-[13px] text-[var(--text)]">Phone <span className="font-normal text-muted">(optional)</span></Label><Input id="phone" name="phone" type="tel" autoComplete="tel" minLength={7} maxLength={30} className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" /></div>}
            <div><Label htmlFor="password" className="text-[13px] text-[var(--text)]">Password</Label><PasswordInput id="password" name="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} maxLength={200} className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" /></div>
            {error && <p role="alert" className="rounded-xl border border-[var(--danger-bg)] bg-[var(--danger-bg)] p-3 text-sm text-danger">{error}</p>}
            <Button type="submit" className="group min-h-12 w-full justify-between rounded-xl bg-[var(--primary)] px-5 text-on-primary hover:bg-primary-hover" loading={busy}>
              {signup ? "Create account" : "Sign in"} <ArrowRight size={17} className="text-[var(--accent)] transition-transform group-hover:translate-x-1" />
            </Button>
          </form>
          <p className="mt-4 border-t border-[var(--border)] pt-4 text-center text-sm text-[var(--text-muted)] sm:mt-6 sm:pt-5">
            {signup ? "Already have an account? " : "New to DineConnect? "}
            <Link className="font-semibold text-[var(--primary)] underline decoration-[var(--accent)] underline-offset-4" href={signup ? "/customer/login" : "/customer/signup"}>{signup ? "Sign in" : "Sign up"}</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
