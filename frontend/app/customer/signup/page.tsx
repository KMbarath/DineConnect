"use client";
import { Suspense } from "react";
import { OnlineAuthForm } from "@/components/customer/online-auth-form";

export default function CustomerSignupPage() {
  return (
    <main className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center overflow-hidden bg-[var(--bg)] px-4 py-5 sm:px-6 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -right-36 top-12 -z-10 h-96 w-96 rounded-full bg-[var(--accent)]/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-36 -z-10 h-96 w-96 rounded-full bg-[var(--success-bg)]/70 blur-3xl" />
      <Suspense fallback={<div className="mx-auto h-[34rem] w-full max-w-6xl animate-pulse rounded-[2rem] bg-line/50" />}>
        <OnlineAuthForm mode="signup" />
      </Suspense>
    </main>
  );
}
