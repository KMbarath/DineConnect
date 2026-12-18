"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock } from "lucide-react";
import { request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { AddToCartSheet, DishCard, DishImage, Spice, VegMark } from "@/components/menu/menu-view";
import { Badge, Button, ErrorNote, Skeleton, useToast } from "@/components/ui";
import { money } from "@/lib/utils";

export default function DishPage() {
  const { dishId } = useParams<{ dishId: string }>();
  const { slug, base, guest } = useTable();
  const toast = useToast();
  const [adding, setAdding] = useState<any>(null);
  const q = useQuery({ queryKey: ["dish", dishId], queryFn: () => request(`/menu/items/${dishId}?restaurant=${slug}`) });
  if (q.isLoading) return <div className="space-y-3 p-4"><Skeleton className="h-64" /><Skeleton className="h-8 w-1/2" /><Skeleton className="h-20" /></div>;
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} retry={() => q.refetch()} /></div>;
  const d = q.data;
  const onAdd = (x: any) => guest ? setAdding(x) : toast("Request ordering access first.", "info");
  return (
    <main>
      <div className="relative"><DishImage d={d} className="h-72 w-full" /><Link href={`${base}/menu`} aria-label="Back to menu" className="absolute left-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-card shadow-soft"><ArrowLeft size={20} /></Link></div>
      <div className="space-y-4 p-5">
        <div><div className="flex items-center gap-2"><VegMark veg={d.is_veg} /><h1 className="text-2xl">{d.name}</h1></div>
          <div className="mt-2 flex flex-wrap items-center gap-2">{d.is_bestseller && <Badge tone="amber">Bestseller</Badge>}{d.is_popular && <Badge tone="green">Popular</Badge>}<Spice n={d.spice_level} /><span className="flex items-center gap-1 text-sm text-muted"><Clock size={14} />{d.prep_time_minutes} min</span></div></div>
        <p className="text-muted">{d.description}</p>
        {d.ingredients.length > 0 && <section><h2 className="text-lg">Ingredients</h2><p className="text-sm text-muted">{d.ingredients.join(", ")}</p></section>}
        {d.allergens.length > 0 && <section><h2 className="text-lg">Allergens</h2><div className="mt-1 flex flex-wrap gap-1">{d.allergens.map((a: string) => <Badge key={a} tone="red">{a}</Badge>)}</div></section>}
        <div className="flex items-center justify-between rounded-2xl border border-line bg-card p-4">
          <span className="text-xl font-semibold">{money(d.price)}</span>
          {d.available ? <Button size="lg" onClick={() => onAdd(d)}>Add to cart</Button> : <Badge tone="red">{d.unavailable_reason || "Unavailable"}</Badge>}
        </div>
        {d.recommended?.length > 0 && <section><h2 className="mb-2 text-lg">Goes well with</h2><ul className="space-y-3">{d.recommended.map((r: any) => <DishCard key={r.id} d={r} onAdd={onAdd} />)}</ul></section>}
      </div>
      <AddToCartSheet dish={adding} onClose={() => setAdding(null)} />
    </main>
  );
}
