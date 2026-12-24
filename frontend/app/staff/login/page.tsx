"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Crown, LockKeyhole, UtensilsCrossed } from "lucide-react";
import { request, saveStaff } from "@/lib/api";
import { Button, FieldError, Input, Label, PasswordInput } from "@/components/ui";

const schema = z.object({ email: z.string().email("Enter a valid email"), password: z.string().min(1, "Enter your password") });

export default function Login() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const f = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });
  const submit = f.handleSubmit(async (v) => {
    setErr(null);
    try {
      const r = await request("/auth/login", { method: "POST", body: v });
      const first = r.user.memberships[0];
      saveStaff({ access: r.access_token, refresh: r.refresh_token, restaurantId: first?.restaurant_id });
      const role = first?.role;
      const next = new URLSearchParams(window.location.search).get("next");
      const staffSetup = next === "/owner/staff" && role === "owner";
      router.replace(staffSetup ? next : role === "kitchen" ? "/staff/kitchen" : "/staff/dashboard");
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <main className="min-h-screen bg-[var(--bg)] lg:grid lg:grid-cols-[1.04fr_.96fr]">
      <section className="relative isolate flex min-h-0 flex-col overflow-hidden bg-[var(--primary)] px-5 py-4 text-on-primary sm:min-h-[16rem] sm:px-10 sm:py-6 lg:min-h-screen lg:px-16 lg:py-10">
        <div aria-hidden className="absolute -right-32 -top-40 -z-10 h-[28rem] w-[28rem] rounded-full border border-[var(--accent)]/20" />
        <div aria-hidden className="absolute -right-16 -top-24 -z-10 h-[22rem] w-[22rem] rounded-full border border-[var(--accent)]/15" />
        <div aria-hidden className="absolute -bottom-48 -left-32 -z-10 h-[28rem] w-[28rem] rounded-full bg-[var(--accent)]/[0.06] blur-2xl" />

        <Link href="/" className="inline-flex w-fit items-center gap-3 rounded-xl focus-visible:outline-accent">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--accent)]/40 bg-surface/5 text-[var(--accent)] sm:h-11 sm:w-11 sm:rounded-xl">
            <UtensilsCrossed size={21} />
          </span>
          <span className="font-display text-lg font-semibold tracking-wide sm:text-xl">DineConnect</span>
        </Link>

        <div className="max-w-xl py-4 sm:my-auto sm:py-12 lg:py-20">
          <p className="mb-2 inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent)] sm:mb-5 sm:text-xs sm:tracking-[0.24em]">
            <Crown size={13} /> Hospitality, in harmony
          </p>
          <h1 className="font-display text-[1.65rem] leading-[1.08] tracking-tight text-on-primary sm:text-5xl lg:text-6xl">
            Every detail,
            <span className="mt-1 block text-[var(--accent)]">beautifully served.</span>
          </h1>
          <p className="mt-3 hidden max-w-md text-xs leading-5 text-on-primary/70 sm:mt-6 sm:block sm:text-base sm:leading-7">
            Your service floor, kitchen and guests — all in sync. Sign in to make every table feel taken care of.
          </p>
          <div className="mt-9 hidden items-center gap-3 text-sm text-on-primary/75 sm:flex">
            <span className="h-px w-10 bg-[var(--accent)]/70" />
            A better welcome begins with your team.
          </div>
        </div>

        <p className="hidden text-xs tracking-wide text-on-primary/45 lg:block">A considered experience for every seat at the table.</p>
      </section>

      <section className="flex min-h-0 items-center justify-center px-4 py-6 sm:px-8 sm:py-12 lg:min-h-screen lg:px-12">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--primary)] sm:mb-8">
            <ArrowLeft size={16} /> Back to home
          </Link>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] sm:rounded-[1.75rem] sm:p-9">
            <div className="mb-5 sm:mb-7">
              <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bill-bg)] text-[var(--primary)] sm:mb-4 sm:h-10 sm:w-10 sm:rounded-xl">
                <Crown size={19} />
              </span>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">Restaurant workspace</p>
              <h2 className="font-display text-[1.7rem] tracking-tight text-[var(--text)] sm:text-[2.1rem]">Welcome back</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">Sign in with your restaurant account. Your role determines which tools are available.</p>
            </div>
            <form onSubmit={submit} className="space-y-4 sm:space-y-5" noValidate>
              <div>
                <Label htmlFor="e" className="mb-2 text-[13px] text-[var(--text)]">Email address</Label>
                <Input id="e" type="email" autoComplete="username" placeholder="you@restaurant.com" className="min-h-12 rounded-xl border-[var(--border)] bg-surface px-4 focus:border-[var(--primary)]" {...f.register("email")} />
                <FieldError msg={f.formState.errors.email?.message} />
              </div>
              <div>
                <Label htmlFor="p" className="mb-2 text-[13px] text-[var(--text)]">Password</Label>
                <PasswordInput id="p" autoComplete="current-password" placeholder="Enter your password" className="min-h-12 rounded-xl border-[var(--border)] bg-surface px-4 focus:border-[var(--primary)]" {...f.register("password")} />
                <FieldError msg={f.formState.errors.password?.message} />
              </div>
              {err && <p role="alert" className="rounded-xl border border-[var(--danger-bg)] bg-[var(--danger-bg)] p-3 text-sm text-danger">{err}</p>}
              <Button className="group min-h-12 w-full justify-between rounded-xl bg-[var(--primary)] px-5 text-on-primary shadow-[var(--shadow-button)] hover:bg-primary-hover" size="lg" type="submit" loading={f.formState.isSubmitting}>
                <span>Sign in to your workspace</span>
                <ArrowRight size={18} className="text-[var(--accent)] transition-transform group-hover:translate-x-1" />
              </Button>
            </form>
            <div className="mt-5 flex items-center justify-center gap-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--text-muted)] sm:mt-6 sm:pt-5">
              <LockKeyhole size={14} className="text-[var(--primary)]" />
              Secure access for your restaurant team
            </div>
          </div>
          <p className="mt-4 text-center text-xs leading-5 text-[var(--text-muted)] sm:mt-6">
            Need access? Contact your restaurant owner, or <Link href="/staff/signup" className="font-medium underline">create a restaurant account</Link>.
          </p>
        </div>
      </section>
    </main>
  );
}
