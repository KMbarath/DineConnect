"use client";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BillView } from "@/components/customer/bill-view";
import { useTable } from "@/components/customer/session-context";
import { Button, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";

declare global { interface Window { Razorpay?: any } }

export default function Checkout() {
  const { guest, call, base } = useTable();
  const router = useRouter();
  const toast = useToast();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["bill", guest?.sessionId], enabled: !!guest, queryFn: () => call(`/sessions/${guest!.sessionId}/bill`) });
  useEffect(() => { if (window.Razorpay) setLoaded(true); }, []);

  if (!guest) return <main className="p-6"><Empty title="No active table session" hint="Request ordering access before starting checkout." action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;

  const pay = async () => {
    setBusy(true); setErr(null);
    try {
      const o = await call("/payments/create-order", { method: "POST" });
      const primaryColor = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim();
      const rz = new window.Razorpay({
        key: o.key_id, amount: o.amount, currency: o.currency, order_id: o.razorpay_order_id, name: q.data.restaurant_name, description: `Table ${q.data.table_number} bill`,
        theme: { color: primaryColor },
        // The success callback is only a hint; the server verifies the signature before anything is marked paid.
        handler: async (r: any) => {
          try {
            const v = await call("/payments/verify", { method: "POST", body: r });
            sessionStorage.setItem("last-receipt", JSON.stringify(v));
            router.replace(`${base}/payment/success?p=${v.payment_id}`);
          } catch (e: any) {
            if (e.status === 410) router.replace(`${base}/payment/success?confirmed=1`); // webhook already settled and closed the table
            else router.replace(`${base}/payment/failed?reason=${encodeURIComponent(e.message)}`);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rz.on("payment.failed", (r: any) => router.replace(`${base}/payment/failed?reason=${encodeURIComponent(r.error?.description || "Payment failed")}`));
      rz.open();
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  if (q.isLoading) return <div className="p-4"><Skeleton className="h-72" /></div>;
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} retry={() => q.refetch()} /></div>;
  return (
    <main className="space-y-4 p-4">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onLoad={() => setLoaded(true)} />
      <h1 className="text-2xl">Pay securely</h1>
      <BillView bill={q.data} />
      {err && <ErrorNote error={{ message: err }} />}
      <Button size="lg" className="w-full" loading={busy} disabled={!loaded || q.data.status === "paid"} onClick={pay}>Pay {money(q.data.amount_due)}</Button>
      <p className="text-center text-xs text-muted">UPI, cards and wallets are shown by Razorpay according to what this restaurant has enabled. Card details never touch our servers.</p>
    </main>
  );
}
