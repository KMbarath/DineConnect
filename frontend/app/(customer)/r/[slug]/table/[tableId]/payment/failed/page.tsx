"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { XCircle } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { Button } from "@/components/ui";

export default function Failed() {
  const { base } = useTable();
  const router = useRouter();
  const reason = useSearchParams().get("reason");
  return (
    <main className="space-y-5 p-6 text-center">
      <XCircle className="mx-auto mt-6 text-danger" size={56} />
      <h1 className="text-3xl">Payment didn't go through</h1>
      <p className="text-muted">{reason || "Your payment could not be completed."} If money left your account, it is confirmed automatically or refunded by your bank, usually within a few days.</p>
      <div className="grid gap-2"><Button size="lg" onClick={() => router.replace(`${base}/checkout`)}>Try again</Button><Button variant="outline" onClick={() => router.replace(`${base}/bill`)}>Back to bill</Button></div>
    </main>
  );
}
