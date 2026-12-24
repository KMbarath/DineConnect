"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Gamepad2, HandPlatter, Receipt, ShoppingBag, Wifi } from "lucide-react";
import { useTable } from "./session-context";
import { cn, money } from "@/lib/utils";

export function BottomNav() {
  const { base, guest, cart } = useTable();
  const path = usePathname();
  if (!guest) return null;
  const tabs = [
    { href: `${base}/menu`, label: "Menu", icon: BookOpen },
    { href: `${base}/orders`, label: "Orders", icon: ShoppingBag },
    { href: `${base}/services`, label: "Call waiter", icon: HandPlatter },
    { href: `${base}/games`, label: "Play", icon: Gamepad2 },
    { href: `${base}/bill`, label: "Bill", icon: Receipt },
  ];
  return (
    <nav aria-label="Table navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur pb-safe">
      <ul className="mx-auto flex max-w-xl">
        {tabs.map((t) => {
          const on = path.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]", on ? "font-semibold text-forest" : "text-muted")} aria-current={on ? "page" : undefined}>
                <t.icon size={21} />{t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function FloatingCart() {
  const { base, cart, guest } = useTable();
  const path = usePathname();
  if (!guest || !cart || cart.item_count === 0 || path.startsWith(`${base}/cart`) || path.startsWith(`${base}/checkout`)) return null;
  return (
    <Link href={`${base}/cart`} className="fixed inset-x-4 bottom-20 z-30 mx-auto flex max-w-md items-center justify-between rounded-2xl bg-forest px-5 py-3.5 text-on-primary shadow-soft">
      <span className="flex items-center gap-2 font-medium"><ShoppingBag size={20} />{cart.item_count} {cart.item_count === 1 ? "item" : "items"} in table cart</span>
      <span className="font-semibold">{money(cart.subtotal)}</span>
    </Link>
  );
}

export function ConnectionDot() {
  const { guest, connected } = useTable();
  if (!guest) return null;
  return <span title={connected ? "Live" : "Reconnecting…"} className={cn("inline-block h-2 w-2 rounded-full", connected ? "bg-ok" : "animate-pulse bg-saffron")} />;
}
