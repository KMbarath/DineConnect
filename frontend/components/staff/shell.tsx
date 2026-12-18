"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BarChart3, Bell, BookOpen, ChefHat, ClipboardList, CreditCard, HandPlatter, LayoutGrid, LogOut, Menu, Package, Settings, Table2, Tags, Users, Volume2, VolumeX, Building2, Receipt, X } from "lucide-react";
import { StaffProvider, useStaff } from "@/lib/staff";
import { cn, timeAgo } from "@/lib/utils";

type Item = { href: string; label: string; icon: any; roles?: string[] };
export const STAFF_NAV: Item[] = [
  { href: "/staff/dashboard", label: "Floor", icon: LayoutGrid }, { href: "/staff/kitchen", label: "Kitchen", icon: ChefHat, roles: ["owner", "manager", "kitchen"] },
  { href: "/staff/orders", label: "Orders", icon: ClipboardList }, { href: "/staff/sessions", label: "Sessions", icon: Users, roles: ["owner", "manager", "waiter"] },
  { href: "/staff/service-requests", label: "Requests", icon: HandPlatter, roles: ["owner", "manager", "waiter"] }, { href: "/staff/billing", label: "Billing", icon: Receipt, roles: ["owner", "manager", "waiter"] },
  { href: "/staff/tables", label: "Tables & QR", icon: Table2, roles: ["owner", "manager", "waiter"] }, { href: "/staff/menu", label: "Menu", icon: BookOpen, roles: ["owner", "manager", "waiter", "kitchen"] },
  { href: "/staff/categories", label: "Categories", icon: Tags, roles: ["owner", "manager"] }, { href: "/staff/inventory", label: "Inventory", icon: Package, roles: ["owner", "manager", "kitchen"] },
  { href: "/staff/analytics", label: "Analytics", icon: BarChart3, roles: ["owner", "manager"] }, { href: "/staff/settings", label: "Settings", icon: Settings, roles: ["owner", "manager"] },
];
export const ADMIN_NAV: Item[] = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutGrid, roles: ["owner", "manager"] }, { href: "/admin/restaurants", label: "Restaurants", icon: Building2, roles: ["super_admin"] },
  { href: "/admin/staff", label: "Staff", icon: Users, roles: ["owner", "manager"] }, { href: "/admin/tables", label: "Tables", icon: Table2, roles: ["owner", "manager"] },
  { href: "/admin/menu", label: "Menu", icon: BookOpen, roles: ["owner", "manager"] }, { href: "/admin/orders", label: "Orders", icon: ClipboardList, roles: ["owner", "manager"] },
  { href: "/admin/payments", label: "Payments", icon: CreditCard, roles: ["owner", "manager"] }, { href: "/admin/reports", label: "Reports", icon: BarChart3, roles: ["owner", "manager"] },
  { href: "/admin/settings", label: "Settings", icon: Settings, roles: ["owner", "manager"] },
];

function Inner({ nav, title, children }: { nav: Item[]; title: string; children: React.ReactNode }) {
  const { me, restaurants, activeRestaurantId, selectRestaurant, can, sound, setSound, connected, logout, feed } = useStaff();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const items = nav.filter((n) => !n.roles || (me.is_super_admin ? true : n.roles.includes(me.role)));
  const restaurantName = restaurants.find((r) => r.id === activeRestaurantId)?.name || "Platform";
  const Side = (
    <nav aria-label={title} className="flex h-full flex-col gap-1 p-3">
      <div className="mb-3 px-3"><p className="font-display text-lg leading-tight">{restaurantName}</p><p className="text-xs capitalize text-muted">{me.role.replace("_", " ")} · {me.full_name}</p></div>
      {items.map((n) => <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={path.startsWith(n.href) ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px]", path.startsWith(n.href) ? "bg-forest text-white" : "hover:bg-line/50")}><n.icon size={19} />{n.label}</Link>)}
      <div className="mt-auto space-y-1 border-t border-line pt-3">
        {title === "Staff" ? me.role !== "waiter" && me.role !== "kitchen" && <Link href="/admin/dashboard" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-line/50">Owner admin →</Link> : <Link href="/staff/dashboard" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-line/50">← Staff floor</Link>}
        <button onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-line/50"><LogOut size={18} />Sign out</button>
      </div>
    </nav>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-line bg-card lg:block">{Side}</aside>
      {open && <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} /><div className="relative h-full w-72 bg-card">{Side}</div></div>}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur">
          <button className="min-h-11 min-w-11 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></button>
          <span className="flex items-center gap-2 text-sm text-muted"><span className={cn("h-2 w-2 rounded-full", connected ? "bg-ok" : "animate-pulse bg-saffron")} />{connected ? "Live" : "Reconnecting…"}</span>
          <div className="ml-auto flex items-center gap-1">
            {restaurants.length > 1 && <label className="sr-only" htmlFor="active-restaurant">Active restaurant</label>}
            {restaurants.length > 1 && <select id="active-restaurant" aria-label="Active restaurant" value={activeRestaurantId || ""} onChange={(e) => selectRestaurant(e.target.value)} className="max-w-48 rounded-xl border border-line bg-card px-3 py-2 text-sm">
              {restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>)}
            </select>}
            <button className="min-h-11 min-w-11 rounded-xl hover:bg-line/50" aria-label={sound ? "Mute alerts" : "Unmute alerts"} aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? <Volume2 className="mx-auto" size={20} /> : <VolumeX className="mx-auto" size={20} />}</button>
            <div className="relative"><button className="relative min-h-11 min-w-11 rounded-xl hover:bg-line/50" aria-label="Notifications" onClick={() => setBell(!bell)}><Bell className="mx-auto" size={20} />{feed.length > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-danger" />}</button>
              {bell && <div className="absolute right-0 mt-2 max-h-96 w-80 overflow-y-auto rounded-2xl border border-line bg-card p-2 shadow-soft"><div className="flex items-center justify-between px-2 py-1"><b className="text-sm">Recent</b><button onClick={() => setBell(false)} aria-label="Close"><X size={16} /></button></div>
                {feed.length === 0 ? <p className="p-3 text-sm text-muted">Nothing new yet.</p> : feed.map((f) => <div key={f.id} className="rounded-xl p-2 text-sm hover:bg-paper"><p>{f.title}</p><p className="text-xs text-muted">{f.body ? `${f.body} · ` : ""}{timeAgo(new Date(f.at).toISOString())}</p></div>)}</div>}
            </div>
          </div>
        </header>
        <main className="p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}

export function Shell({ nav, title, children }: { nav: Item[]; title: string; children: React.ReactNode }) {
  return <StaffProvider><Inner nav={nav} title={title}>{children}</Inner></StaffProvider>;
}
