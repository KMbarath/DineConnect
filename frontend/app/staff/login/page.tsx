"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { request, saveStaff } from "@/lib/api";
import { Button, Card, FieldError, Input, Label } from "@/components/ui";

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
      const role = r.user.is_super_admin ? "super_admin" : first?.role;
      const next = new URLSearchParams(window.location.search).get("next");
      const staffSetup = next === "/admin/staff" && (role === "owner" || role === "manager");
      router.replace(role === "super_admin" ? "/admin/restaurants" : staffSetup ? next : role === "kitchen" ? "/staff/kitchen" : "/staff/dashboard");
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div><h1 className="text-2xl">Staff sign in</h1><p className="text-sm text-muted">Use the account your manager created for you.</p></div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div><Label htmlFor="e">Email</Label><Input id="e" type="email" autoComplete="username" {...f.register("email")} /><FieldError msg={f.formState.errors.email?.message} /></div>
          <div><Label htmlFor="p">Password</Label><Input id="p" type="password" autoComplete="current-password" {...f.register("password")} /><FieldError msg={f.formState.errors.password?.message} /></div>
          {err && <p role="alert" className="rounded-xl bg-[#FBEDE9] p-3 text-sm text-danger">{err}</p>}
          <Button className="w-full" size="lg" type="submit" loading={f.formState.isSubmitting}>Sign in</Button>
        </form>
      </Card>
    </main>
  );
}
