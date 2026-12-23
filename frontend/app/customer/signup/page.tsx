"use client";
import { Suspense } from "react";
import { OnlineAuthForm } from "@/components/customer/online-auth-form";

export default function CustomerSignupPage() {
  return <main className="min-h-[calc(100dvh-4rem)] px-4 py-8"><Suspense fallback={<div className="mx-auto h-96 max-w-md animate-pulse rounded-3xl bg-line/50" />}><OnlineAuthForm mode="signup" /></Suspense></main>;
}
