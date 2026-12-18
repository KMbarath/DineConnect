"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { BillView } from "@/components/customer/bill-view";
import { useTable } from "@/components/customer/session-context";
import { Button } from "@/components/ui";

export default function Success() {
  const { base, leave } = useTable();
  const router = useRouter();
  const [r, setR] = useState<any>(null);
  useEffect(() => { try { setR(JSON.parse(sessionStorage.getItem("last-receipt") || "null")); } catch {} }, []);
  return (
    <main className="space-y-5 p-6 text-center">
      <CheckCircle2 className="mx-auto mt-6 text-ok" size={56} />
      <h1 className="text-3xl">Payment successful</h1>
      <p className="text-muted">Thank you for dining with us.{r?.receipt_number && <> Receipt <b>{r.receipt_number}</b>.</>}</p>
      {r?.bill && <div className="text-left"><BillView bill={r.bill} /></div>}
      <p className="text-xs text-muted">This table's code is now retired. The next guests will start a fresh session.</p>
      <Button size="lg" className="w-full" onClick={() => { leave(); sessionStorage.removeItem("last-receipt"); router.replace(base); }}>Done</Button>
    </main>
  );
}
