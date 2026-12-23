"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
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
    <section className="mx-auto w-full max-w-md rounded-3xl border border-line bg-card p-5 shadow-soft sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Customer account</p>
      <h1 className="mt-2 font-display text-3xl">{signup ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-2 text-sm text-muted">{signup ? "Order for pickup or delivery and manage your table reservations." : "Sign in to place orders and manage your reservations."}</p>
      <form className="mt-6 space-y-4" onSubmit={submit}>
        {signup && <div><Label htmlFor="full_name">Full name</Label><Input id="full_name" name="full_name" autoComplete="name" required maxLength={200} /></div>}
        <div><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required maxLength={320} /></div>
        {signup && <div><Label htmlFor="phone">Phone (optional)</Label><Input id="phone" name="phone" type="tel" autoComplete="tel" minLength={7} maxLength={30} /></div>}
        <div><Label htmlFor="password">Password</Label><PasswordInput id="password" name="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} maxLength={200} /></div>
        {error && <p role="alert" className="rounded-xl bg-[#FBEDE9] p-3 text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" loading={busy}>{signup ? "Create account" : "Sign in"}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">
        {signup ? "Already have an account? " : "New to DineConnect? "}
        <Link className="font-medium text-forest underline" href={signup ? "/customer/login" : "/customer/signup"}>{signup ? "Sign in" : "Sign up"}</Link>
      </p>
    </section>
  );
}
