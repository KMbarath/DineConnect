"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell, BookOpen, CalendarDays, ChefHat, ClipboardList, CreditCard, HandPlatter, LayoutGrid, LogOut, Menu, Package, Receipt, Settings, Table2, Tags, Users, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { StaffProvider, useStaff, type Feed, type StaffNotification } from "@/lib/staff";
import { cn, timeAgo } from "@/lib/utils";

type WorkspaceItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: string[];
  section: "operations" | "management";
};

const WORKSPACE_NAV: WorkspaceItem[] = [
  { href: "/staff/dashboard", label: "Floor", icon: LayoutGrid, section: "operations" },
  { href: "/staff/orders", label: "Orders", icon: ClipboardList, section: "operations" },
  { href: "/staff/kitchen", label: "Kitchen", icon: ChefHat, roles: ["owner", "manager", "kitchen"], section: "operations" },
  { href: "/staff/sessions", label: "Sessions", icon: Users, roles: ["owner", "manager", "waiter"], section: "operations" },
  { href: "/staff/service-requests", label: "Requests", icon: HandPlatter, roles: ["owner", "manager", "waiter"], section: "operations" },
  { href: "/staff/billing", label: "Billing", icon: Receipt, roles: ["owner", "manager", "waiter"], section: "operations" },
  { href: "/staff/customer-service", label: "Online orders", icon: CalendarDays, roles: ["manager"], section: "operations" },
  { href: "/staff/menu", label: "Menu", icon: BookOpen, roles: ["owner", "manager", "waiter", "kitchen"], section: "operations" },
  { href: "/staff/tables", label: "Tables & QR", icon: Table2, roles: ["owner", "manager", "waiter"], section: "operations" },
  { href: "/staff/inventory", label: "Inventory", icon: Package, roles: ["owner", "manager", "kitchen"], section: "operations" },
  { href: "/owner/dashboard", label: "Overview", icon: LayoutGrid, roles: ["owner"], section: "management" },
  { href: "/owner/staff", label: "Staff", icon: Users, roles: ["owner"], section: "management" },
  { href: "/staff/categories", label: "Categories", icon: Tags, roles: ["owner"], section: "management" },
  { href: "/owner/payments", label: "Payments", icon: CreditCard, roles: ["owner"], section: "management" },
  { href: "/owner/customer-service", label: "Online orders", icon: CalendarDays, roles: ["owner"], section: "management" },
  { href: "/staff/settings", label: "Settings", icon: Settings, roles: ["owner"], section: "management" },
];

function NavigationSections({ items, path, onSelect, alerts, dark = false }: { items: WorkspaceItem[]; path: string; onSelect?: () => void; alerts: Record<string, boolean>; dark?: boolean }) {
  return (
    <div className="space-y-5">
      {(["operations", "management"] as const).map((section) => {
        const sectionItems = items.filter((item) => item.section === section);
        if (!sectionItems.length) return null;
        return (
          <section key={section} aria-label={section === "operations" ? "Restaurant operations" : "Restaurant management"}>
            <h2 className={cn("mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.16em]", dark ? "text-accent" : "text-muted")}>{section === "operations" ? "Operations" : "Management"}</h2>
            <ul className="space-y-1">
              {sectionItems.map((item) => {
                const Icon = item.icon;
                const active = path === item.href || path.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={onSelect} aria-current={active ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors", active ? "bg-accent text-text" : dark ? "text-on-primary hover:bg-primary-hover" : "text-ink hover:bg-line/50")}>
                      <Icon size={19} aria-hidden="true" />{item.label}
                      {alerts[item.href] && <><span aria-hidden="true" className="ml-auto h-2.5 w-2.5 rounded-full bg-danger" /><span className="sr-only">New request</span></>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Inner({ children }: { children: React.ReactNode }) {
  const { me, restaurants, activeRestaurantId, connected, logout, feed, sound, setSound, requestCounts, notifications, markNotificationsRead } = useStaff();
  const path = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const workspaceRole = me.role;
  const items = WORKSPACE_NAV.filter((item) => !item.roles || item.roles.includes(workspaceRole));
  const restaurantName = restaurants.find((restaurant) => restaurant.id === activeRestaurantId)?.name || me.memberships[0]?.restaurant_name || "Restaurant workspace";
  const roleLabel = me.role.replace("_", " ");
  const currentItem = items.find((item) => path === item.href || path.startsWith(`${item.href}/`));
  const primaryPaths = me.role === "kitchen"
    ? ["/staff/kitchen", "/staff/orders", "/staff/menu"]
    : me.role === "waiter"
      ? ["/staff/dashboard", "/staff/orders", "/staff/service-requests"]
      : ["/staff/dashboard", "/staff/orders", "/staff/menu"];
  const primaryItems = primaryPaths.map((href) => items.find((item) => item.href === href)).filter((item): item is WorkspaceItem => Boolean(item));
  const primaryHrefs = new Set(primaryItems.map((item) => item.href));
  const moreItems = items.filter((item) => !primaryHrefs.has(item.href));
  const alerts: Record<string, boolean> = {
    "/staff/sessions": requestCounts.pending_sessions > 0,
    "/staff/service-requests": requestCounts.service_requests > 0,
    "/staff/orders": requestCounts.new_orders > 0,
    "/staff/kitchen": requestCounts.new_orders > 0 || requestCounts.online_orders > 0,
    "/staff/billing": requestCounts.bill_requests > 0,
    "/staff/customer-service": requestCounts.online_orders > 0 || requestCounts.reservations > 0,
    "/owner/customer-service": requestCounts.online_orders > 0 || requestCounts.reservations > 0,
  };

  return (
    <div className="min-h-dvh lg:flex">
      <aside data-sidebar className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-primary-hover bg-primary text-on-primary lg:block">
        <div className="flex h-full flex-col">
          <div className="border-b border-primary-hover px-5 py-5">
            <p className="font-display text-lg leading-tight">DineConnect</p>
            <p className="mt-1 truncate text-sm text-on-primary/75">{restaurantName}</p>
            <p className="text-xs capitalize text-on-primary/70">{roleLabel} workspace</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
            <nav aria-label="Workspace pages"><NavigationSections items={items} path={path} alerts={alerts} dark /></nav>
          </div>
          <div className="border-t border-primary-hover p-3">
            <button onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-on-primary hover:bg-primary-hover"><LogOut size={18} />Sign out</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex min-h-14 items-center gap-3 border-b border-line bg-surface/95 px-3 backdrop-blur sm:px-4">
          <div className="min-w-0">
            <p className="truncate text-xs text-muted">{restaurantName}</p>
            <p className="truncate text-sm font-semibold">{currentItem?.label || "Restaurant workspace"}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <span className="flex items-center gap-1.5 px-1 text-xs text-muted" title={connected ? "Live" : "Reconnecting"}>
              <span className={cn("h-2 w-2 rounded-full", connected ? "bg-ok" : "animate-pulse bg-saffron")} />
              <span className="hidden sm:inline">{connected ? "Live" : "Reconnecting…"}</span>
            </span>
            <button className="flex min-h-11 min-w-10 items-center justify-center rounded-xl hover:bg-line/50" aria-label={sound ? "Mute alerts" : "Unmute alerts"} aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
            <NotificationButton feed={feed} notifications={notifications} markRead={markNotificationsRead} />
          </div>
        </header>
        <main className="min-w-0 p-3 sm:p-4 lg:p-6">{children}</main>
      </div>

      <nav data-sidebar aria-label="Primary navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-primary-hover bg-primary text-on-primary shadow-[0_-8px_24px_rgba(31,36,31,0.12)] pb-safe lg:hidden">
        <ul className="mx-auto flex max-w-xl">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const active = path === item.href || path.startsWith(`${item.href}/`);
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <Link href={item.href} aria-current={active ? "page" : undefined} className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px]", active ? "rounded-xl bg-accent font-semibold text-text" : "text-on-primary")}>
                  <Icon size={20} aria-hidden="true" /><span className="truncate">{item.label}</span>
                  {alerts[item.href] && <span aria-hidden="true" className="absolute right-1 top-2 h-2 w-2 rounded-full bg-danger" />}
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 flex-1">
            <button type="button" aria-expanded={moreOpen} aria-controls="workspace-more-menu" onClick={() => setMoreOpen(true)} className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] text-on-primary">
              <Menu size={20} aria-hidden="true" /><span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <div data-sidebar className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close workspace menu" onClick={() => setMoreOpen(false)} className="absolute inset-0 bg-ink/40" />
          <section id="workspace-more-menu" role="dialog" aria-modal="true" aria-label="Restaurant workspace navigation" className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-3xl border-t border-line bg-card pb-safe text-ink shadow-soft">
            <header className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{restaurantName}</p>
                <p className="text-xs capitalize text-muted">{roleLabel} workspace</p>
              </div>
              <button type="button" aria-label="Close workspace menu" onClick={() => setMoreOpen(false)} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-line/50"><X size={20} /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
              <nav aria-label="More workspace pages"><NavigationSections items={moreItems} path={path} onSelect={() => setMoreOpen(false)} alerts={alerts} /></nav>
              <button onClick={logout} className="mt-5 flex min-h-11 w-full items-center gap-3 rounded-xl border-t border-line px-3 pt-3 text-sm text-muted hover:bg-line/50"><LogOut size={18} />Sign out</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function NotificationButton({ feed, notifications, markRead }: { feed: Feed[]; notifications: StaffNotification[]; markRead: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [readThrough, setReadThrough] = useState(0);
  const items = [
    ...notifications.map((item) => ({ id: item.id, type: item.type, title: item.title, body: item.body, at: new Date(item.created_at).getTime(), read: !!item.read_at })),
    ...feed.filter((item) => !notifications.some((saved) => saved.type === item.event && saved.title === item.title))
      .map((item) => ({ id: String(item.id), type: item.event, title: item.title, body: item.body, at: item.at, read: item.at <= readThrough })),
  ].sort((a, b) => b.at - a.at).slice(0, 30);
  const unread = items.some((item) => !item.read);
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (unread && await markRead()) setReadThrough(Date.now());
  };
  return (
    <div className="relative">
      <button className="relative flex min-h-11 min-w-10 items-center justify-center rounded-xl hover:bg-line/50" aria-label="Notifications" aria-expanded={open} onClick={toggle}>
        <Bell size={20} />{unread && <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-danger" />}
      </button>
      {open && <div className="absolute right-0 z-40 mt-2 max-h-96 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-line bg-card p-2 shadow-soft">
        <div className="flex items-center justify-between px-2 py-1"><b className="text-sm">Recent</b><button onClick={() => setOpen(false)} aria-label="Close notifications"><X size={16} /></button></div>
        {items.length === 0 ? <p className="p-3 text-sm text-muted">Nothing new yet.</p> : items.map((item) => <div key={item.id} className="rounded-xl p-2 text-sm hover:bg-paper"><p>{item.title}</p><p className="text-xs text-muted">{item.body ? `${item.body} · ` : ""}{timeAgo(new Date(item.at).toISOString())}</p></div>)}
      </div>}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return <StaffProvider><Inner>{children}</Inner></StaffProvider>;
}
