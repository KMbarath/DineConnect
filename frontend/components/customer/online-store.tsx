"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Search, ShoppingBag } from "lucide-react";
import { request } from "@/lib/api";
import { customerRequest, CustomerAccount, loadCustomer } from "@/lib/customer";
import { money } from "@/lib/utils";
import { Button, Card, Empty, Input, Label, Modal, Skeleton, useToast } from "@/components/ui";

type CartLine = { id: string; name: string; price: string; quantity: number; image_url?: string | null };
const CART_KEY = "dineconnect-online-cart";

export function OnlineStore() {
  const toast = useToast();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [customer, setCustomer] = useState<CustomerAccount | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const restaurant = useQuery({ queryKey: ["online-restaurant"], queryFn: () => request("/customer/restaurant"), refetchInterval: 60_000 });
  const menu = useQuery({
    queryKey: ["online-menu", restaurant.data?.slug],
    queryFn: () => request(`/menu?restaurant=${encodeURIComponent(restaurant.data.slug)}`),
    enabled: !!restaurant.data?.slug,
  });

  useEffect(() => {
    try { setCart(JSON.parse(localStorage.getItem(CART_KEY) || "[]")); } catch { setCart([]); }
    setCustomer(loadCustomer()?.customer || null);
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  }, [cart, ready]);

  const items = useMemo(() => (menu.data?.items || []).filter((item: any) =>
    `${item.name} ${item.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())), [menu.data, query]);
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  const total = cart.reduce((sum, line) => sum + Number(line.price) * line.quantity, 0);
  const orderStatus = restaurant.data?.online_order_status;
  const canOrder = orderStatus?.is_open ?? true;

  const add = (dish: any) => {
    if (!dish.available || !canOrder) return;
    setCart((existing) => {
      const line = existing.find((item) => item.id === dish.id);
      return line
        ? existing.map((item) => item.id === dish.id ? { ...item, quantity: Math.min(20, item.quantity + 1) } : item)
        : [...existing, { id: dish.id, name: dish.name, price: dish.price, image_url: dish.image_url, quantity: 1 }];
    });
    toast(`${dish.name} added to your order.`, "success");
  };
  const setQuantity = (id: string, quantity: number) => setCart((current) =>
    quantity <= 0 ? current.filter((line) => line.id !== id)
      : current.map((line) => line.id === id ? { ...line, quantity: Math.min(20, quantity) } : line));

  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const auth = loadCustomer();
    if (!auth) {
      window.location.href = "/customer/login?next=%2Forder";
      return;
    }
    if (!canOrder) {
      setError(orderStatus?.message || "Online ordering is currently closed.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await customerRequest("/customer/orders", {
        method: "POST",
        body: {
          fulfillment,
          phone: String(form.get("phone") || ""),
          delivery_address: fulfillment === "delivery" ? String(form.get("delivery_address") || "") : null,
          note: String(form.get("note") || "") || null,
          items: cart.map((line) => ({ menu_item_id: line.id, quantity: line.quantity })),
        },
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      setCart([]);
      setCheckout(false);
      window.location.href = "/customer/orders";
    } catch (e: any) {
      setError(e.message || "We couldn't place your order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-paper">
      <section className="bg-forest px-4 py-10 text-on-primary sm:py-14">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm font-medium text-on-primary/70">Order directly from</p>
          <h1 className="mt-1 font-display text-4xl text-on-primary sm:text-5xl">{restaurant.data?.name || "Our restaurant"}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-on-primary/75">Fresh from our kitchen, ready for pickup or delivered to your door. This online menu is separate from table QR ordering.</p>
          {orderStatus && <p role="status" className={`mt-4 inline-flex rounded-full px-3 py-1.5 text-sm font-medium ${canOrder ? "bg-surface/15 text-on-primary" : "bg-surface text-forest"}`}>
            <span aria-hidden className={`mr-2 mt-1.5 h-2 w-2 rounded-full ${canOrder ? "bg-success" : "bg-warning"}`} />
            {orderStatus.message}
          </p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/customer/reservations" className="inline-flex min-h-11 items-center rounded-xl border border-on-primary/30 px-4 text-sm font-medium hover:bg-surface/10">Reserve a table</Link>
            {customer && <Link href="/customer/orders" className="inline-flex min-h-11 items-center rounded-xl border border-on-primary/30 px-4 text-sm font-medium hover:bg-surface/10">My orders</Link>}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:pb-36 sm:pt-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="font-display text-2xl">Order the menu</h2><p className="text-sm text-muted">Choose pickup or delivery at checkout.</p></div>
          <div className="relative w-full sm:max-w-xs"><Search size={17} className="absolute left-3 top-3 text-muted" /><Input aria-label="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes" className="pl-9" /></div>
        </div>
        {menu.isLoading && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>}
        {menu.error && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-4 text-sm text-danger">{(menu.error as Error).message}</p>}
        {!menu.isLoading && !menu.error && items.length === 0 && <Empty title="No dishes found" hint="Try another search." />}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((dish: any) => (
            <li key={dish.id}>
              <Card className="flex h-full gap-3 p-3">
                {dish.image_url ? <img src={dish.image_url} alt="" className="h-24 w-24 shrink-0 rounded-xl object-cover" /> : <div aria-hidden className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-forest-soft font-display text-3xl text-forest">{dish.name[0]}</div>}
                <div className="flex min-w-0 flex-1 flex-col">
                  <h3 className="font-semibold">{dish.name}</h3>
                  {dish.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{dish.description}</p>}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                    <span className="font-semibold">{money(dish.price)}</span>
                    <Button size="sm" variant="soft" disabled={!dish.available || !canOrder} onClick={() => add(dish)}>{!canOrder ? "Closed" : dish.available ? <><Plus size={15} />Add</> : "Unavailable"}</Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 p-3 pb-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="text-sm"><p className="font-semibold">{count} {count === 1 ? "item" : "items"}</p><p className="text-muted">{money(total)}</p></div>
          <Button size="lg" disabled={!count || !canOrder} onClick={() => { setError(""); setCheckout(true); }}><ShoppingBag size={18} />Review order</Button>
        </div>
      </div>

      <Modal open={checkout} onClose={() => setCheckout(false)} title="Your order">
        <form className="space-y-4" onSubmit={placeOrder}>
          <ul className="max-h-52 space-y-3 overflow-y-auto">
            {cart.map((line) => <li key={line.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0"><p className="truncate font-medium">{line.name}</p><p className="text-sm text-muted">{money(Number(line.price) * line.quantity)}</p></div>
              <div className="flex items-center gap-1">
                <Button type="button" size="sm" variant="outline" aria-label={`Remove one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity - 1)}><Minus size={14} /></Button>
                <span className="w-6 text-center">{line.quantity}</span>
                <Button type="button" size="sm" variant="outline" aria-label={`Add one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity + 1)}><Plus size={14} /></Button>
              </div>
            </li>)}
          </ul>
          <fieldset><legend className="mb-2 text-sm font-medium">How would you like your order?</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["pickup", "delivery"] as const).map((kind) => <button key={kind} type="button" aria-pressed={fulfillment === kind} onClick={() => setFulfillment(kind)} className={`min-h-11 rounded-xl border text-sm font-medium capitalize ${fulfillment === kind ? "border-forest bg-forest-soft text-forest" : "border-line"}`}>{kind}</button>)}
            </div>
          </fieldset>
          {customer ? <p className="text-sm text-muted">Ordering as {customer.full_name} · {customer.email}</p> : <p className="rounded-xl bg-forest-soft p-3 text-sm text-forest">Sign in or create a customer account to place your order. <Link className="font-semibold underline" href="/customer/login?next=%2Forder">Sign in</Link> · <Link className="font-semibold underline" href="/customer/signup?next=%2Forder">Sign up</Link></p>}
          <div><Label htmlFor="order-phone">Phone number</Label><Input id="order-phone" name="phone" type="tel" required minLength={7} maxLength={30} defaultValue={customer?.phone || ""} /></div>
          {fulfillment === "delivery" && <div><Label htmlFor="delivery-address">Delivery address</Label><textarea id="delivery-address" name="delivery_address" required maxLength={1000} rows={3} className="w-full rounded-xl border border-line bg-surface p-3 text-sm" placeholder="House/flat, street, area, city and postcode" /></div>}
          <div><Label htmlFor="order-note">Order note (optional)</Label><Input id="order-note" name="note" maxLength={500} placeholder="Anything the restaurant should know?" /></div>
          {error && <p role="alert" className="rounded-xl bg-[var(--danger-bg)] p-3 text-sm text-danger">{error}</p>}
          <div className="flex items-center justify-between border-t border-line pt-3"><span className="font-semibold">Subtotal</span><span className="font-semibold">{money(total)}</span></div>
          <p className="text-xs text-muted">Taxes and charges are calculated when the restaurant confirms the order. Payment is handled at pickup or delivery.</p>
          <Button type="submit" className="w-full" loading={busy} disabled={!cart.length || !customer || !canOrder}>Place {fulfillment} order</Button>
        </form>
      </Modal>
    </main>
  );
}
