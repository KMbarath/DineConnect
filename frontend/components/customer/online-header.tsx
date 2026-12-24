"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { loadCustomer, saveCustomer } from "@/lib/customer";

export function OnlineHeader() {
  const [name, setName] = useState("");
  const router = useRouter();
  useEffect(() => { setName(loadCustomer()?.customer.full_name || ""); }, []);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3">
        <Link href="/order" className="flex items-center gap-2 font-display text-lg font-semibold text-forest">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest text-on-primary"><UtensilsCrossed size={18} /></span>
          <span className="hidden sm:inline">DineConnect</span>
        </Link>
        <nav aria-label="Customer navigation" className="ml-auto flex items-center gap-0.5 text-xs sm:gap-2 sm:text-sm">
          <Link href="/order" className="rounded-lg px-1.5 py-2 hover:bg-forest-soft sm:px-2">Menu</Link>
          <Link href="/customer/reservations" className="rounded-lg px-1.5 py-2 hover:bg-forest-soft sm:px-2">Book</Link>
          {name ? <>
            <Link href="/customer/orders" className="rounded-lg px-1.5 py-2 hover:bg-forest-soft sm:px-2">Orders</Link>
            <button type="button" className="rounded-lg px-1.5 py-2 text-muted hover:bg-forest-soft sm:px-2" onClick={() => { saveCustomer(null); setName(""); router.replace("/"); }}>Sign out</button>
          </> : <>
            <Link href="/customer/login" className="rounded-lg px-1.5 py-2 hover:bg-forest-soft sm:px-2">Sign in</Link>
            <Link href="/customer/signup" className="rounded-xl bg-forest px-2 py-2 font-medium text-on-primary hover:bg-forest-dark sm:px-3">Sign up</Link>
          </>}
        </nav>
      </div>
    </header>
  );
}
