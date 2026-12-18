"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Flame, Plus, Search, Star } from "lucide-react";
import { request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { Badge, Button, Empty, ErrorNote, Input, Modal, Skeleton, useToast } from "@/components/ui";
import { cn, money } from "@/lib/utils";

export type Dish = any;

export function VegMark({ veg }: { veg: boolean }) {
  return <span title={veg ? "Vegetarian" : "Non-vegetarian"} aria-label={veg ? "Vegetarian" : "Non-vegetarian"} className={cn("inline-flex h-4 w-4 items-center justify-center rounded-[3px] border-2", veg ? "border-ok" : "border-danger")}><span className={cn("h-1.5 w-1.5 rounded-full", veg ? "bg-ok" : "bg-danger")} /></span>;
}
export const Spice = ({ n }: { n: number }) => n > 0 ? <span className="inline-flex" title={`Spice level ${n}/3`} aria-label={`Spice level ${n} of 3`}>{Array.from({ length: n }).map((_, i) => <Flame key={i} size={13} className="text-danger" />)}</span> : null;

export function DishImage({ d, className }: { d: Dish; className?: string }) {
  return d.image_url
    ? <img src={d.image_url} alt={d.name} loading="lazy" className={cn("object-cover", className)} />
    : <div aria-hidden className={cn("flex items-center justify-center bg-forest-soft font-display text-3xl text-forest/60", className)}>{d.name[0]}</div>;
}

export function AddToCartSheet({ dish, onClose }: { dish: Dish | null; onClose: () => void }) {
  const { guest, call, base } = useTable();
  const toast = useToast();
  const [variant, setVariant] = useState<string | null>(null);
  const [addons, setAddons] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const v = variant ?? dish?.variants.find((x: any) => x.is_default)?.id ?? dish?.variants[0]?.id ?? null;
  const unit = useMemo(() => {
    if (!dish) return 0;
    const vd = Number(dish.variants.find((x: any) => x.id === v)?.price_delta || 0);
    return Number(dish.price) + vd + dish.addons.filter((a: any) => addons.includes(a.id)).reduce((s: number, a: any) => s + Number(a.price), 0);
  }, [dish, v, addons]);
  if (!dish) return null;
  const add = async () => {
    setBusy(true);
    try {
      await call(`/sessions/${guest!.sessionId}/cart/items`, { method: "POST", body: { menu_item_id: dish.id, variant_id: v, addon_ids: addons, quantity: qty, instructions: note || null } });
      toast(`Added ${qty} × ${dish.name} to the table cart`, "success"); setVariant(null); setAddons([]); setQty(1); setNote(""); onClose();
    } catch (e: any) { toast(e.message, "error"); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={dish.name}>
      <div className="space-y-4">
        {dish.variants.length > 0 && <fieldset><legend className="mb-1 text-sm font-medium">Choose one</legend>
          {dish.variants.map((x: any) => <label key={x.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 hover:bg-paper"><span className="flex items-center gap-2"><input type="radio" name="variant" checked={v === x.id} onChange={() => setVariant(x.id)} />{x.name}</span><span className="text-sm text-muted">{Number(x.price_delta) ? `+${money(x.price_delta)}` : ""}</span></label>)}
        </fieldset>}
        {dish.addons.length > 0 && <fieldset><legend className="mb-1 text-sm font-medium">Add-ons</legend>
          {dish.addons.map((a: any) => <label key={a.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 hover:bg-paper"><span className="flex items-center gap-2"><input type="checkbox" checked={addons.includes(a.id)} onChange={(e) => setAddons((s) => e.target.checked ? [...s, a.id] : s.filter((i) => i !== a.id))} />{a.name}</span><span className="text-sm text-muted">+{money(a.price)}</span></label>)}
        </fieldset>}
        <div><label htmlFor="note" className="mb-1 block text-sm font-medium">Special instructions</label><Input id="note" maxLength={300} placeholder="Less spicy, no onions…" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 rounded-xl border border-line"><Button variant="ghost" aria-label="Decrease" onClick={() => setQty(Math.max(1, qty - 1))}>−</Button><span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span><Button variant="ghost" aria-label="Increase" onClick={() => setQty(Math.min(20, qty + 1))}>+</Button></div>
          <Button size="lg" loading={busy} onClick={add}>Add · {money(unit * qty)}</Button>
        </div>
        <p className="text-xs text-muted">Final prices, taxes and charges are confirmed by the restaurant when you place the order.</p>
      </div>
    </Modal>
  );
}

export function DishCard({ d, onAdd }: { d: Dish; onAdd: (d: Dish) => void }) {
  const { base } = useTable();
  return (
    <li className={cn("flex gap-3 rounded-2xl border border-line bg-card p-3 shadow-soft", !d.available && "opacity-70")}>
      <Link href={`${base}/dish/${d.id}`} className="shrink-0"><DishImage d={d} className="h-24 w-24 rounded-xl" /></Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5"><VegMark veg={d.is_veg} /><Link href={`${base}/dish/${d.id}`} className="truncate font-medium">{d.name}</Link></div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {d.is_bestseller && <Badge tone="amber"><Star size={11} className="mr-0.5" />Bestseller</Badge>}
          {d.is_popular && !d.is_bestseller && <Badge tone="green">Popular</Badge>}
          <Spice n={d.spice_level} /><span className="text-xs text-muted">{d.prep_time_minutes} min</span>
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{d.description}</p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="font-semibold">{money(d.price)}</span>
          {d.available ? <Button size="sm" variant="soft" onClick={() => onAdd(d)} aria-label={`Add ${d.name}`}><Plus size={16} />Add</Button> : <Badge tone="red">{d.unavailable_reason || "Unavailable"}</Badge>}
        </div>
      </div>
    </li>
  );
}

export function MenuView({ initialCategory }: { initialCategory?: string }) {
  const { slug, guest, base } = useTable();
  const toast = useToast();
  const [cat, setCat] = useState<string | undefined>(initialCategory);
  const [q, setQ] = useState("");
  const [veg, setVeg] = useState<"all" | "veg" | "nonveg">("all");
  const [mild, setMild] = useState(false);
  const [sort, setSort] = useState("recommended");
  const [adding, setAdding] = useState<Dish | null>(null);
  const menu = useQuery({ queryKey: ["menu", slug], queryFn: () => request(`/menu?restaurant=${slug}`) });

  const items: Dish[] = useMemo(() => {
    let l: Dish[] = menu.data?.items || [];
    if (cat) l = l.filter((i) => menu.data.categories.find((c: any) => c.slug === cat)?.id === i.category_id);
    if (q.trim()) l = l.filter((i) => (i.name + " " + (i.description || "")).toLowerCase().includes(q.toLowerCase()));
    if (veg !== "all") l = l.filter((i) => i.is_veg === (veg === "veg"));
    if (mild) l = l.filter((i) => i.spice_level <= 1);
    const s = [...l];
    if (sort === "price_asc") s.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "price_desc") s.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === "popular") s.sort((a, b) => Number(b.is_bestseller) * 2 + Number(b.is_popular) - (Number(a.is_bestseller) * 2 + Number(a.is_popular)));
    return s;
  }, [menu.data, cat, q, veg, mild, sort]);

  const onAdd = (d: Dish) => {
    if (!guest) return toast("Request waiter approval using the button above before adding dishes.", "info");
    setAdding(d);
  };
  const featured = !cat && !q && veg === "all" && !mild ? (menu.data?.featured || []) : [];

  return (
    <main>
      <header className="sticky top-0 z-20 space-y-2 border-b border-line bg-paper/95 px-4 pb-2 pt-4 backdrop-blur">
        <div className="relative"><Search size={18} className="absolute left-3 top-3 text-muted" /><Input aria-label="Search the menu" className="pl-10" placeholder="Search dishes" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Categories">
          {[{ slug: undefined, name: "All" }, ...(menu.data?.categories || [])].map((c: any) => (
            <button key={c.name} role="tab" aria-selected={cat === c.slug} onClick={() => setCat(c.slug)} className={cn("min-h-10 shrink-0 rounded-full border px-4 text-sm", cat === c.slug ? "border-forest bg-forest text-white" : "border-line bg-card")}>{c.name}</button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          {(["all", "veg", "nonveg"] as const).map((k) => <button key={k} onClick={() => setVeg(k)} className={cn("min-h-9 rounded-full px-3", veg === k ? "bg-ink text-white" : "bg-line/60")}>{k === "all" ? "All" : k === "veg" ? "Veg" : "Non-veg"}</button>)}
          <button onClick={() => setMild(!mild)} className={cn("min-h-9 rounded-full px-3", mild ? "bg-ink text-white" : "bg-line/60")}>Mild</button>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className="ml-auto min-h-9 rounded-full border border-line bg-card px-2 text-sm">
            <option value="recommended">Recommended</option><option value="popular">Most popular</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option>
          </select>
        </div>
      </header>
      {!guest && <div className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-forest/15 bg-forest-soft p-3">
        <div>
          <p className="text-sm font-semibold text-forest">Browsing as a guest</p>
          <p className="text-xs text-muted">Request waiter approval to add dishes and order.</p>
        </div>
        <Link href={`${base}/session/activate`} className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-forest px-3 text-sm font-medium text-white hover:bg-forest-dark">
          Request access
        </Link>
      </div>}
      <div className="space-y-4 p-4">
        {menu.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        {menu.error && <ErrorNote error={menu.error} retry={() => menu.refetch()} />}
        {featured.length > 0 && <section><h2 className="mb-2 text-xl">Featured today</h2><ul className="space-y-3">{featured.map((d: Dish) => <DishCard key={d.id} d={d} onAdd={onAdd} />)}</ul></section>}
        {!menu.isLoading && !menu.error && (items.length === 0 ? <Empty title="Nothing matches" hint="Try a different search or clear the filters." action={<Button variant="outline" onClick={() => { setQ(""); setVeg("all"); setMild(false); setCat(undefined); }}>Clear filters</Button>} />
          : <ul className="space-y-3">{items.map((d) => <DishCard key={d.id} d={d} onAdd={onAdd} />)}</ul>)}
      </div>
      <AddToCartSheet dish={adding} onClose={() => setAdding(null)} />
    </main>
  );
}
