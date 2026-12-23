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
    <main className="relative isolate min-h-dvh overflow-hidden bg-[#F5F0E7] px-4 py-4 sm:px-6 sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute -right-36 top-0 -z-10 h-96 w-96 rounded-full bg-[#D9C58F]/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-36 -z-10 h-96 w-96 rounded-full bg-[#DCE8D9]/70 blur-3xl" />
      <div className="mx-auto w-full max-w-7xl">
        <Link href="/" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#716B5F] hover:text-[#153D30]">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <div className="grid items-stretch gap-3 lg:grid-cols-[.82fr_1.18fr] lg:gap-8">
          <aside className="relative isolate flex min-h-0 flex-col justify-between overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-[#102E24] via-[#174333] to-[#285840] p-4 text-white shadow-[0_24px_70px_-35px_rgba(16,46,36,.8)] sm:p-9 lg:min-h-[46rem] lg:rounded-[2rem] lg:p-11">
            <div aria-hidden="true" className="absolute -right-28 -top-32 -z-10 h-80 w-80 rounded-full border border-[#E4C77D]/20" />
            <div aria-hidden="true" className="absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full border border-[#E4C77D]/15" />
            <div aria-hidden="true" className="absolute -bottom-40 -left-24 -z-10 h-80 w-80 rounded-full bg-[#E4C77D]/[0.07] blur-2xl" />
            <div className="relative flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E4C77D]/40 bg-white/5 text-[#E4C77D]"><UtensilsCrossed size={21} /></span>
              <div><p className="font-display text-lg font-semibold tracking-wide">DineConnect</p><p className="text-[10px] uppercase tracking-[0.22em] text-white/55">A finer way to dine</p></div>
            </div>
            <div className="relative mt-8 hidden lg:my-auto lg:block lg:py-12">
              <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#E4C77D]"><Crown size={15} /> For the art of hospitality</p>
              <h1 className="max-w-xl font-display text-3xl leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                Make every<br /><span className="text-[#E4C77D]">table feel special.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/70 sm:text-base sm:leading-7">
                A beautifully considered workspace for your restaurant, your team and every guest you welcome.
              </p>
            </div>
            <div className="relative mt-6 hidden space-y-3 lg:block">
              {["One workspace for your restaurant", "Live orders, tables and service", "Your team, managed with ease"].map((item) => (
                <p key={item} className="flex items-center gap-2.5 text-sm text-white/85">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E4C77D]/15 text-[#E4C77D]"><Check size={14} /></span>{item}
                </p>
              ))}
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-2 text-xs text-white/70">
                <ShieldCheck size={15} className="text-[#E4C77D]" /> Your restaurant details stay in your workspace
              </div>
            </div>
          </aside>

          <section className="rounded-[1.75rem] border border-[#E8DFC9] bg-[#FFFEFA] p-4 shadow-[0_24px_70px_-35px_rgba(30,48,37,.28)] sm:p-8 lg:rounded-[2rem] lg:p-10">
            <div className="mb-4 sm:mb-8">
              <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4EBD5] text-[#9A7427]"><Sparkles size={18} /></span>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A7427]">Restaurant owner</p>
              <h2 className="mt-2 font-display text-3xl tracking-tight text-[#24241F] sm:text-4xl">Create your account</h2>
              <p className="mt-2 text-sm leading-6 text-[#716B5F]">Begin with your restaurant and owner details. You can add tables and menu items after signing in.</p>
            </div>

            <form onSubmit={submit} className="space-y-4 sm:space-y-5" noValidate>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7427]">Restaurant details</p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="restaurant-name" className="text-[13px] text-[#37362F]">Restaurant name</Label>
                    <Input id="restaurant-name" autoComplete="organization" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("restaurant_name", {
                      onChange: (event) => {
                        if (!f.getValues("slug") || f.getValues("slug") === toSlug(restaurantName || "")) {
                          f.setValue("slug", toSlug(event.target.value), { shouldValidate: true });
                        }
                      },
                    })} />
                    <FieldError msg={f.formState.errors.restaurant_name?.message} />
                  </div>
                  <div>
                    <Label htmlFor="restaurant-url" className="text-[13px] text-[#37362F]">Restaurant URL name</Label>
                    <Input id="restaurant-url" autoCapitalize="none" autoComplete="off" placeholder="my-restaurant" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("slug")} />
                    <p className="mt-1 text-xs text-[#817A6D]">Lowercase letters, numbers and hyphens.</p>
                    <FieldError msg={f.formState.errors.slug?.message} />
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7427]">Owner login</p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="owner-name" className="text-[13px] text-[#37362F]">Your name</Label>
                    <Input id="owner-name" autoComplete="name" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("owner_name")} />
                    <FieldError msg={f.formState.errors.owner_name?.message} />
                  </div>
                  <div>
                    <Label htmlFor="owner-email" className="text-[13px] text-[#37362F]">Email address</Label>
                    <Input id="owner-email" type="email" autoComplete="email" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("email")} />
                    <FieldError msg={f.formState.errors.email?.message} />
                  </div>
                </div>
                <div className="mt-3 sm:mt-4">
                  <Label htmlFor="owner-password" className="text-[13px] text-[#37362F]">Password</Label>
                  <PasswordInput id="owner-password" autoComplete="new-password" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("password")} />
                  <FieldError msg={f.formState.errors.password?.message} />
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7427]">Business registrations <span className="font-normal normal-case tracking-normal text-muted">· optional</span></p>
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <Label htmlFor="fssai-number" className="text-[13px] text-[#37362F]">FSSAI license / registration number</Label>
                    <Input id="fssai-number" inputMode="numeric" maxLength={14} autoComplete="off" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("fssai_number")} />
                    <p className="mt-1 text-xs text-[#817A6D]">14 digits, if available.</p>
                    <FieldError msg={f.formState.errors.fssai_number?.message} />
                  </div>
                  <div>
                    <Label htmlFor="gstin" className="text-[13px] text-[#37362F]">GSTIN</Label>
                    <Input id="gstin" autoCapitalize="characters" maxLength={15} autoComplete="off" className="min-h-12 border-[#DED7C8] focus:border-[#9A7427] focus:ring-2 focus:ring-[#C9A858]/20" {...f.register("gstin")} />
                    <p className="mt-1 text-xs text-[#817A6D]">15-character format, if registered.</p>
                    <FieldError msg={f.formState.errors.gstin?.message} />
                  </div>
                </div>
              </div>

              {err && <p role="alert" className="rounded-xl border border-[#E9C9BE] bg-[#FBEDE9] p-3 text-sm text-danger">{err}</p>}
              <Button className="group min-h-12 w-full justify-between rounded-xl bg-[#153D30] px-5 text-white hover:bg-[#1F4D3A]" size="lg" type="submit" loading={f.formState.isSubmitting}>
                Create restaurant account <ArrowRight size={18} className="text-[#E4C77D] transition-transform group-hover:translate-x-1" />
              </Button>
            </form>

            <p className="mt-4 border-t border-[#EEE8DB] pt-4 text-center text-sm text-[#817A6D] sm:mt-6 sm:pt-5">
              Already have an account? <Link href="/staff/login" className="font-semibold text-[#153D30] underline decoration-[#C9A858] underline-offset-4">Sign in</Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
