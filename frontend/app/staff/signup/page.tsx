"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Check, Crown, ShieldCheck, Sparkles, UtensilsCrossed } from "lucide-react";
import { request, saveStaff } from "@/lib/api";
import { Button, FieldError, Input, Label, PasswordInput } from "@/components/ui";

const schema = z.object({
  restaurant_name: z.string().trim().min(1, "Enter your restaurant name").max(200),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens"),
  owner_name: z.string().trim().min(1, "Enter your name").max(200),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  fssai_number: z.string().trim().refine((value) => !value || /^[0-9]{14}$/.test(value), "Enter a 14-digit FSSAI number"),
  gstin: z.string().trim().toUpperCase().refine((value) => !value || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value), "Enter a valid 15-character GSTIN"),
});

type SignupValues = z.infer<typeof schema>;

function toSlug(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export default function OwnerSignup() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const f = useForm<SignupValues>({
    resolver: zodResolver(schema),
    defaultValues: { restaurant_name: "", slug: "", owner_name: "", email: "", password: "", fssai_number: "", gstin: "" },
  });
  const restaurantName = f.watch("restaurant_name");
  const submit = f.handleSubmit(async (values) => {
    setErr(null);
    try {
      const result = await request("/auth/owner-signup", {
        method: "POST",
        body: {
          ...values,
          fssai_number: values.fssai_number || null,
          gstin: values.gstin || null,
        },
      });
      const membership = result.user.memberships[0];
      saveStaff({
        access: result.access_token,
        refresh: result.refresh_token,
        restaurantId: membership.restaurant_id,
      });
      router.replace("/staff/dashboard");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not create your restaurant account.");
    }
  });

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-[var(--bg)] px-4 py-4 sm:px-6 sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute -right-36 top-0 -z-10 h-96 w-96 rounded-full bg-[var(--accent)]/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-36 -z-10 h-96 w-96 rounded-full bg-[var(--success-bg)]/70 blur-3xl" />
      <div className="mx-auto w-full max-w-7xl">
        <Link href="/" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--primary)]">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <div className="grid items-stretch gap-3 lg:grid-cols-[.82fr_1.18fr] lg:gap-8">
          <aside className="relative isolate flex min-h-0 flex-col justify-between overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-[var(--primary)] via-[var(--primary-hover)] to-[var(--primary-hover)] p-4 text-on-primary shadow-[var(--shadow-panel)] sm:p-9 lg:min-h-[46rem] lg:rounded-[2rem] lg:p-11">
            <div aria-hidden="true" className="absolute -right-28 -top-32 -z-10 h-80 w-80 rounded-full border border-[var(--accent)]/20" />
            <div aria-hidden="true" className="absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full border border-[var(--accent)]/15" />
            <div aria-hidden="true" className="absolute -bottom-40 -left-24 -z-10 h-80 w-80 rounded-full bg-[var(--accent)]/[0.07] blur-2xl" />
            <div className="relative flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent)]/40 bg-surface/5 text-[var(--accent)]"><UtensilsCrossed size={21} /></span>
              <div><p className="font-display text-lg font-semibold tracking-wide">DineConnect</p><p className="text-[10px] uppercase tracking-[0.22em] text-on-primary/55">A finer way to dine</p></div>
            </div>
            <div className="relative mt-8 hidden lg:my-auto lg:block lg:py-12">
              <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]"><Crown size={15} /> For the art of hospitality</p>
              <h1 className="max-w-xl font-display text-3xl leading-tight tracking-tight text-on-primary sm:text-4xl lg:text-5xl">
                Make every<br /><span className="text-[var(--accent)]">table feel special.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-on-primary/70 sm:text-base sm:leading-7">
                A beautifully considered workspace for your restaurant, your team and every guest you welcome.
              </p>
            </div>
            <div className="relative mt-6 hidden space-y-3 lg:block">
              {["One workspace for your restaurant", "Live orders, tables and service", "Your team, managed with ease"].map((item) => (
                <p key={item} className="flex items-center gap-2.5 text-sm text-on-primary/85">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)]"><Check size={14} /></span>{item}
                </p>
              ))}
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-on-primary/10 bg-surface/[0.06] px-3 py-2 text-xs text-on-primary/70">
                <ShieldCheck size={15} className="text-[var(--accent)]" /> Your restaurant details stay in your workspace
              </div>
            </div>
          </aside>

          <section className="rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-8 lg:rounded-[2rem] lg:p-10">
            <div className="mb-4 sm:mb-8">
              <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bill-bg)] text-[var(--primary)]"><Sparkles size={18} /></span>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">Restaurant owner</p>
              <h2 className="mt-2 font-display text-3xl tracking-tight text-primary sm:text-4xl">Create your account</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">Begin with your restaurant and owner details. You can add tables and menu items after signing in.</p>
            </div>

            <form onSubmit={submit} className="space-y-4 sm:space-y-5" noValidate>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">Restaurant details</p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="restaurant-name" className="text-[13px] text-[var(--text)]">Restaurant name</Label>
                    <Input id="restaurant-name" autoComplete="organization" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("restaurant_name", {
                      onChange: (event) => {
                        if (!f.getValues("slug") || f.getValues("slug") === toSlug(restaurantName || "")) {
                          f.setValue("slug", toSlug(event.target.value), { shouldValidate: true });
                        }
                      },
                    })} />
                    <FieldError msg={f.formState.errors.restaurant_name?.message} />
                  </div>
                  <div>
                    <Label htmlFor="restaurant-url" className="text-[13px] text-[var(--text)]">Restaurant URL name</Label>
                    <Input id="restaurant-url" autoCapitalize="none" autoComplete="off" placeholder="my-restaurant" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("slug")} />
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Lowercase letters, numbers and hyphens.</p>
                    <FieldError msg={f.formState.errors.slug?.message} />
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">Owner login</p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="owner-name" className="text-[13px] text-[var(--text)]">Your name</Label>
                    <Input id="owner-name" autoComplete="name" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("owner_name")} />
                    <FieldError msg={f.formState.errors.owner_name?.message} />
                  </div>
                  <div>
                    <Label htmlFor="owner-email" className="text-[13px] text-[var(--text)]">Email address</Label>
                    <Input id="owner-email" type="email" autoComplete="email" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("email")} />
                    <FieldError msg={f.formState.errors.email?.message} />
                  </div>
                </div>
                <div className="mt-3 sm:mt-4">
                  <Label htmlFor="owner-password" className="text-[13px] text-[var(--text)]">Password</Label>
                  <PasswordInput id="owner-password" autoComplete="new-password" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("password")} />
                  <FieldError msg={f.formState.errors.password?.message} />
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">Business registrations <span className="font-normal normal-case tracking-normal text-muted">· optional</span></p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="fssai-number" className="text-[13px] text-[var(--text)]">FSSAI license / registration number</Label>
                    <Input id="fssai-number" inputMode="numeric" maxLength={14} autoComplete="off" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("fssai_number")} />
                    <p className="mt-1 text-xs text-[var(--text-muted)]">14 digits, if available.</p>
                    <FieldError msg={f.formState.errors.fssai_number?.message} />
                  </div>
                  <div>
                    <Label htmlFor="gstin" className="text-[13px] text-[var(--text)]">GSTIN</Label>
                    <Input id="gstin" autoCapitalize="characters" maxLength={15} autoComplete="off" className="min-h-12 border-[var(--border)] focus:border-[var(--primary)]" {...f.register("gstin")} />
                    <p className="mt-1 text-xs text-[var(--text-muted)]">15-character format, if registered.</p>
                    <FieldError msg={f.formState.errors.gstin?.message} />
                  </div>
                </div>
              </div>

              {err && <p role="alert" className="rounded-xl border border-[var(--danger-bg)] bg-[var(--danger-bg)] p-3 text-sm text-danger">{err}</p>}
              <Button className="group min-h-12 w-full justify-between rounded-xl bg-[var(--primary)] px-5 text-on-primary hover:bg-primary-hover" size="lg" type="submit" loading={f.formState.isSubmitting}>
                Create restaurant account <ArrowRight size={18} className="text-[var(--accent)] transition-transform group-hover:translate-x-1" />
              </Button>
            </form>

            <p className="mt-4 border-t border-[var(--border)] pt-4 text-center text-sm text-[var(--text-muted)] sm:mt-6 sm:pt-5">
              Already have an account? <Link href="/staff/login" className="font-semibold text-[var(--primary)] underline decoration-[var(--accent)] underline-offset-4">Sign in</Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
