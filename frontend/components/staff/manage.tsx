"use client";
import { useEffect, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Nfc, Pencil, Plus, QrCode, RotateCw, Trash2 } from "lucide-react";
import { API_URL, loadStaff, request } from "@/lib/api";
import { useStaff } from "@/lib/staff";
import { Badge, Button, Card, Empty, ErrorNote, FieldError, Input, Label, Modal, Skeleton, Textarea, useToast } from "@/components/ui";
import { money, pad2 } from "@/lib/utils";

function useRefetch(keys: string[]) { const qc = useQueryClient(); return () => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] })); }
function useAct() { const toast = useToast(); return async (fn: () => Promise<any>, ok?: string) => { try { const r = await fn(); if (ok) toast(ok, "success"); return r ?? true; } catch (e: any) { toast(e.message, "error"); return false; } }; }
const onlineWeekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const defaultOnlineHours = () => Object.fromEntries(onlineWeekdays.map((day) => [day, { closed: false, opens_at: "09:00", closes_at: "21:00" }]));

/* ---------------- Tables & QR ---------------- */
export function TablesManager() {
  const { api, can } = useStaff(); const act = useAct(); const toast = useToast(); const refetch = useRefetch(["m-tables"]);
  const q = useQuery({ queryKey: ["m-tables"], queryFn: () => api("/manage/tables") });
  const [qr, setQr] = useState<{ n: number; src: string; url: string; id: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const f = useForm({ resolver: zodResolver(z.object({ number: z.coerce.number().int().min(1, "Enter a table number"), capacity: z.coerce.number().int().min(1).max(50) })), defaultValues: { number: 1, capacity: 4 } });
  const manager = can("owner");
  const showQr = async (t: any) => {
    const a = loadStaff(); const r = await fetch(`${API_URL}/tables/${t.id}/qr?base_url=${encodeURIComponent(location.origin)}`, { headers: { Authorization: `Bearer ${a?.access}`, ...(a?.restaurantId && { "X-Restaurant-Id": a.restaurantId }) } });
    if (!r.ok) return toast("Couldn't create the QR code", "error");
    setQr({ n: t.number, id: t.id, src: URL.createObjectURL(await r.blob()), url: r.headers.get("X-Table-Url") || "" });
  };
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  return (<div className="space-y-4">
    {manager && <Button onClick={() => setAdding(true)}><Plus size={16} />Add table</Button>}
    {q.data.data.length === 0 && <Empty title="No tables yet" hint="Add your first table to generate its QR code and NFC link." />}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{q.data.data.map((t: any) => (
      <Card key={t.id} className="space-y-3 p-4"><div className="flex items-center justify-between"><span className="font-display text-3xl">{pad2(t.number)}</span><Badge>{t.capacity} seats</Badge></div>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => showQr(t)}><QrCode size={15} />QR</Button>
          {manager && <Button size="sm" variant="ghost" aria-label={`Delete table ${t.number}`} onClick={() => confirm(`Delete table ${t.number}? Its QR code will stop working.`) && act(async () => { await api(`/manage/tables/${t.id}`, { method: "DELETE" }); refetch(); }, "Table removed")}><Trash2 size={15} /></Button>}</div></Card>))}</div>
    <Modal open={!!qr} onClose={() => { qr && URL.revokeObjectURL(qr.src); setQr(null); }} title={qr ? `Table ${pad2(qr.n)} QR` : ""}>{qr && <div className="space-y-3 text-center">
      <img src={qr.src} alt={`QR code for table ${qr.n}`} className="mx-auto h-64 w-64" /><p className="break-all text-xs text-muted">{qr.url}</p>
      <div className="flex flex-wrap justify-center gap-2"><Button variant="outline" size="sm" onClick={() => { const w = window.open("", "_blank"); w?.document.write(`<body style="font-family:Georgia;text-align:center;padding:40px"><h1>Table ${qr.n}</h1><img src="${qr.src}" width="320"><p>Scan to view the menu &amp; order</p></body>`); w?.print(); }}>Print</Button>
        <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(qr.url); toast("NFC / link copied. Write this URL to the tag.", "success"); }}><Nfc size={15} />Copy NFC URL</Button>
        {manager && <Button variant="danger" size="sm" onClick={() => confirm("Rotate this table's code? Printed QR codes and NFC tags must be replaced.") && act(async () => { await api(`/tables/${qr.id}/qr/rotate`, { method: "POST" }); setQr(null); }, "QR rotated. Download the new one.")}><RotateCw size={15} />Rotate</Button>}</div></div>}</Modal>
    <Modal open={adding} onClose={() => setAdding(false)} title="Add table"><form className="space-y-3" onSubmit={f.handleSubmit(async (v) => { if (await act(async () => { await api("/manage/tables", { method: "POST", body: v }); refetch(); }, "Table added")) setAdding(false); })}>
      <div><Label htmlFor="tn">Table number</Label><Input id="tn" type="number" {...f.register("number")} /><FieldError msg={f.formState.errors.number?.message} /></div><div><Label htmlFor="tc">Seats</Label><Input id="tc" type="number" {...f.register("capacity")} /></div><Button type="submit" className="w-full">Add</Button></form></Modal>
  </div>);
}

/* ---------------- Categories ---------------- */
export function CategoriesManager() {
  const { api, can } = useStaff(); const act = useAct(); const refetch = useRefetch(["m-cats", "m-items"]);
  const owner = can("owner");
  const q = useQuery({ queryKey: ["m-cats"], queryFn: () => api("/manage/categories") });
  const [edit, setEdit] = useState<any | null>(null);
  const f = useForm({ resolver: zodResolver(z.object({ name: z.string().trim().min(1, "Name is required").max(100), sort_order: z.coerce.number().int(), is_active: z.boolean() })) });
  useEffect(() => { if (edit) f.reset(edit.id ? { name: edit.name, sort_order: edit.sort_order, is_active: edit.is_active } : { name: "", sort_order: (q.data?.data.length || 0), is_active: true }); }, [edit]); // eslint-disable-line
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  return (<div className="space-y-4">{owner && <Button onClick={() => setEdit({})}><Plus size={16} />Add category</Button>}
    <ul className="divide-y divide-line rounded-2xl border border-line bg-card">{q.data.data.map((c: any) => <li key={c.id} className="flex items-center justify-between gap-3 p-3"><span>{c.name} {!c.is_active && <Badge tone="red">Hidden</Badge>}<span className="ml-2 text-xs text-muted">order {c.sort_order}</span></span>
      {owner && <span className="flex gap-1"><Button size="sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}><Pencil size={15} /></Button><Button size="sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => confirm(`Delete “${c.name}”?`) && act(async () => { await api(`/manage/categories/${c.id}`, { method: "DELETE" }); refetch(); }, "Category deleted")}><Trash2 size={15} /></Button></span>}</li>)}</ul>
    {owner && <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit category" : "New category"}><form className="space-y-3" onSubmit={f.handleSubmit(async (v) => { if (await act(async () => { await api(edit.id ? `/manage/categories/${edit.id}` : "/manage/categories", { method: edit.id ? "PUT" : "POST", body: v }); refetch(); }, "Saved")) setEdit(null); })}>
      <div><Label htmlFor="cn">Name</Label><Input id="cn" {...f.register("name")} /><FieldError msg={f.formState.errors.name?.message as string} /></div><div><Label htmlFor="co">Display order</Label><Input id="co" type="number" {...f.register("sort_order")} /></div>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" {...f.register("is_active")} />Visible on the menu</label><Button type="submit" className="w-full">Save</Button></form></Modal>}</div>);
}

/* ---------------- Menu items ---------------- */
const itemSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200), category_id: z.string().min(1, "Choose a category"), price: z.coerce.number().min(0, "Price can't be negative"),
  description: z.string().optional(), image_url: z.string().url("Must be a full URL").or(z.literal("")).optional(), ingredients: z.string().optional(), allergens: z.string().optional(),
  is_veg: z.boolean(), spice_level: z.coerce.number().min(0).max(3), prep_time_minutes: z.coerce.number().min(1).max(240),
  is_popular: z.boolean(), is_bestseller: z.boolean(), is_featured: z.boolean(), is_available: z.boolean(), stock_quantity: z.string().optional(),
});
export function MenuManager() {
  const { api, can } = useStaff(); const act = useAct(); const refetch = useRefetch(["m-items"]);
  const items = useQuery({ queryKey: ["m-items"], queryFn: () => api("/manage/items") });
  const cats = useQuery({ queryKey: ["m-cats"], queryFn: () => api("/manage/categories") });
  const [edit, setEdit] = useState<any | null>(null); const [search, setSearch] = useState("");
  const manager = can("owner");
  const f = useForm<any>({ resolver: zodResolver(itemSchema) });
  useEffect(() => { if (!edit) return; f.reset(edit.id ? { ...edit, price: Number(edit.price), ingredients: edit.ingredients.join(", "), allergens: edit.allergens.join(", "), image_url: edit.image_url || "", stock_quantity: edit.stock_quantity ?? "" } : { name: "", category_id: cats.data?.data[0]?.id || "", price: 0, description: "", image_url: "", ingredients: "", allergens: "", is_veg: true, spice_level: 0, prep_time_minutes: 15, is_popular: false, is_bestseller: false, is_featured: false, is_available: true, stock_quantity: "" }); }, [edit]); // eslint-disable-line
  const save = f.handleSubmit(async (v: any) => {
    const body = { ...v, ingredients: (v.ingredients || "").split(",").map((s: string) => s.trim()).filter(Boolean), allergens: (v.allergens || "").split(",").map((s: string) => s.trim()).filter(Boolean), stock_quantity: v.stock_quantity === "" || v.stock_quantity == null ? null : Number(v.stock_quantity), image_url: v.image_url || "", pairs_with: edit.pairs_with || [], sort_order: edit.sort_order || 0, variants: edit.variants?.map((x: any) => ({ name: x.name, price_delta: x.price_delta, is_default: x.is_default })), addons: edit.addons?.map((x: any) => ({ name: x.name, price: x.price })) };
    if (await act(async () => { await api(edit.id ? `/manage/items/${edit.id}` : "/manage/items", { method: edit.id ? "PUT" : "POST", body }); refetch(); }, "Dish saved")) setEdit(null);
  });
  if (items.isLoading) return <Skeleton className="h-60" />;
  if (items.error) return <ErrorNote error={items.error} retry={() => items.refetch()} />;
  const catName = (id: string) => cats.data?.data.find((c: any) => c.id === id)?.name;
  const list = items.data.data.filter((i: any) => i.name.toLowerCase().includes(search.toLowerCase()));
  return (<div className="space-y-4">
    <div className="flex flex-wrap gap-2"><Input className="max-w-xs" placeholder="Search dishes" aria-label="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} />{manager && <Button onClick={() => setEdit({})} disabled={!cats.data?.data.length}><Plus size={16} />Add dish</Button>}</div>
    {cats.data && !cats.data.data.length && <p className="text-sm text-muted">Create a category first.</p>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((i: any) => (
      <Card key={i.id} className="flex gap-3 p-3">{i.image_url ? <img src={i.image_url} alt="" className="h-20 w-20 rounded-xl object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-forest-soft font-display text-2xl text-forest/60">{i.name[0]}</div>}
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.name}</p><p className="text-xs text-muted">{catName(i.category_id)} · {money(i.price)}</p><div className="mt-1 flex flex-wrap gap-1">{!i.is_available && <Badge tone="red">Off menu</Badge>}{i.stock_quantity != null && <Badge tone="amber">{i.stock_quantity} left</Badge>}</div>
          <div className="mt-1 flex gap-1">{can("owner", "manager", "kitchen") && <Button size="sm" variant="outline" onClick={() => act(async () => { await api(`/manage/items/${i.id}/availability`, { method: "PATCH", body: { is_available: !i.is_available } }); refetch(); })}>{i.is_available ? "Mark unavailable" : "Make available"}</Button>}
            {manager && <><Button size="sm" variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => setEdit(i)}><Pencil size={15} /></Button><Button size="sm" variant="ghost" aria-label={`Delete ${i.name}`} onClick={() => confirm(`Delete “${i.name}”?`) && act(async () => { await api(`/manage/items/${i.id}`, { method: "DELETE" }); refetch(); }, "Dish deleted")}><Trash2 size={15} /></Button></>}</div></div></Card>))}</div>
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit dish" : "New dish"}><form onSubmit={save} className="space-y-3" noValidate>
      <div><Label htmlFor="in">Name</Label><Input id="in" {...f.register("name")} /><FieldError msg={f.formState.errors.name?.message as string} /></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div><Label htmlFor="ic">Category</Label><select id="ic" className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" {...f.register("category_id")}>{cats.data?.data.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div><div><Label htmlFor="ip">Price (₹)</Label><Input id="ip" type="number" step="0.01" {...f.register("price")} /><FieldError msg={f.formState.errors.price?.message as string} /></div></div>
      <div><Label htmlFor="id">Description</Label><Textarea id="id" rows={2} {...f.register("description")} /></div>
      <div><Label htmlFor="img">Photo URL</Label><Input id="img" placeholder="https://…" {...f.register("image_url")} /><FieldError msg={f.formState.errors.image_url?.message as string} /></div>
      <div><Label htmlFor="ing">Ingredients (comma separated)</Label><Input id="ing" {...f.register("ingredients")} /></div><div><Label htmlFor="alg">Allergens (comma separated)</Label><Input id="alg" {...f.register("allergens")} /></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><div><Label htmlFor="sp">Spice 0–3</Label><Input id="sp" type="number" {...f.register("spice_level")} /></div><div><Label htmlFor="pt">Prep (min)</Label><Input id="pt" type="number" {...f.register("prep_time_minutes")} /></div><div><Label htmlFor="st">Stock</Label><Input id="st" type="number" placeholder="∞" {...f.register("stock_quantity")} /></div></div>
      <div className="grid grid-cols-2 gap-1 text-sm">{([["is_veg", "Vegetarian"], ["is_available", "Available"], ["is_popular", "Popular"], ["is_bestseller", "Bestseller"], ["is_featured", "Featured"]] as const).map(([k, l]) => <label key={k} className="flex min-h-10 items-center gap-2"><input type="checkbox" {...f.register(k)} />{l}</label>)}</div>
      <Button type="submit" className="w-full" loading={f.formState.isSubmitting}>Save dish</Button></form></Modal></div>);
}

/* ---------------- Inventory ---------------- */
export function InventoryManager() {
  const { api } = useStaff(); const act = useAct(); const refetch = useRefetch(["m-inv"]);
  const q = useQuery({ queryKey: ["m-inv"], queryFn: () => api("/staff/inventory") });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const setStock = async (i: any) => { const v = window.prompt(`Stock for ${i.name}. Leave blank to stop tracking.`, i.stock_quantity ?? ""); if (v === null) return; await act(async () => { await api(`/manage/items/${i.id}/availability`, { method: "PATCH", body: { stock_quantity: v === "" ? null : Number(v), ...(v !== "" && Number(v) > 0 && { is_available: true }) } }); refetch(); }, "Updated"); };
  return <table className="mobile-stack-table w-full text-left text-sm sm:min-w-[30rem]"><thead className="text-muted"><tr><th className="py-2">Dish</th><th>Stock</th><th>Status</th><th /></tr></thead><tbody className="divide-y divide-line">{q.data.data.map((i: any) => <tr key={i.id}><td data-label="Dish" className="py-3">{i.name}</td><td data-label="Stock">{i.stock_quantity ?? "Not tracked"}</td><td data-label="Status">{!i.is_available ? <Badge tone="red">Unavailable</Badge> : i.low ? <Badge tone="amber">Low</Badge> : <Badge tone="green">OK</Badge>}</td><td data-label="Actions" className="text-right"><Button size="sm" variant="outline" onClick={() => setStock(i)}>Set stock</Button></td></tr>)}</tbody></table>;
}

/* ---------------- Staff ---------------- */
export function StaffManager() {
  const { api, me } = useStaff(); const act = useAct(); const refetch = useRefetch(["m-staff"]);
  const q = useQuery({ queryKey: ["m-staff"], queryFn: () => api("/manage/staff") });
  const [adding, setAdding] = useState(false);
  const assignableRoles = ["manager", "waiter", "kitchen"];
  const f = useForm({ resolver: zodResolver(z.object({ full_name: z.string().trim().min(1, "Required"), email: z.string().email("Enter a valid email"), password: z.string().min(8, "At least 8 characters"), role: z.enum(["manager", "waiter", "kitchen"]) })), defaultValues: { full_name: "", email: "", password: "", role: "waiter" as const } });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  return (<div className="space-y-4"><Button onClick={() => setAdding(true)}><Plus size={16} />Add staff member</Button>
    <table className="mobile-stack-table w-full text-left text-sm sm:min-w-[34rem]"><thead className="text-muted"><tr><th className="py-2">Name</th><th>Role</th><th>Status</th><th /></tr></thead><tbody className="divide-y divide-line">{q.data.data.map((s: any) => {
      const ownerAccount = s.role === "owner";
      return <tr key={s.id}><td data-label="Name" className="py-3">{s.full_name}<span className="block text-xs text-muted">{s.email}</span></td>
        <td data-label="Role">{ownerAccount ? <span className="capitalize">Owner</span> : <select aria-label={`Role for ${s.full_name}`} className="min-h-9 rounded-lg border border-line bg-surface px-2 capitalize" value={s.role} disabled={s.user_id === me.id} onChange={(e) => act(async () => { await api(`/manage/staff/${s.id}`, { method: "PATCH", body: { role: e.target.value } }); refetch(); }, "Role updated")}>{assignableRoles.map((r) => <option key={r} value={r}>{r}</option>)}</select>}</td>
        <td data-label="Status">{s.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</td>
        <td data-label="Actions" className="space-x-1 text-right">{ownerAccount ? !s.is_active && s.user_id !== me.id && <Button size="sm" variant="outline" onClick={() => act(async () => { await api(`/manage/staff/${s.id}`, { method: "PATCH", body: { is_active: true } }); refetch(); })}>Enable</Button> : s.user_id !== me.id && <><Button size="sm" variant="outline" onClick={() => act(async () => { await api(`/manage/staff/${s.id}`, { method: "PATCH", body: { is_active: !s.is_active } }); refetch(); })}>{s.is_active ? "Disable" : "Enable"}</Button><Button size="sm" variant="ghost" onClick={() => { const p = window.prompt("New password (min 8 characters)"); if (p) act(async () => { await api(`/manage/staff/${s.id}`, { method: "PATCH", body: { password: p } }); }, "Password reset"); }}>Reset password</Button><Button size="sm" variant="danger" aria-label={`Delete ${s.full_name}`} onClick={() => { if (confirm(`Remove ${s.full_name} from this restaurant? Their access will end immediately.`)) act(async () => { await api(`/manage/staff/${s.id}`, { method: "DELETE" }); refetch(); }, "Staff account deleted"); }}><Trash2 size={15} />Delete</Button></>}</td></tr>;
    })}</tbody></table>
    <Modal open={adding} onClose={() => setAdding(false)} title="Add staff member"><form className="space-y-3" onSubmit={f.handleSubmit(async (v) => { if (await act(async () => { await api("/manage/staff", { method: "POST", body: v }); refetch(); }, "Staff member added")) { setAdding(false); f.reset(); } })} noValidate>
      {(["full_name", "email", "password"] as const).map((k) => <div key={k}><Label htmlFor={k}>{k === "full_name" ? "Full name" : k === "email" ? "Email" : "Temporary password"}</Label><Input id={k} type={k === "password" ? "password" : k === "email" ? "email" : "text"} autoComplete="off" {...f.register(k)} /><FieldError msg={f.formState.errors[k]?.message as string} /></div>)}
      <div><Label htmlFor="role">Role</Label><select id="role" className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 capitalize" {...f.register("role")}>{assignableRoles.map((r) => <option key={r} value={r}>{r}</option>)}</select></div><Button type="submit" className="w-full">Add</Button></form></Modal></div>);
}

/* ---------------- Settings ---------------- */
export function SettingsForm() {
  const { api, can } = useStaff(); const act = useAct(); const qc = useQueryClient(); const toast = useToast();
  const q = useQuery({ queryKey: ["m-settings"], queryFn: () => api("/manage/settings") });
  const manager = can("owner");
  const s = useForm<any>(); const w = useForm<any>(); const r = useForm<any>(); const online = useForm<any>();
  const [hoursConfigured, setHoursConfigured] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  useEffect(() => { if (q.data) { s.reset(q.data.settings); w.reset(q.data.wifi || { ssid: "", password: "", security: "WPA2", instructions: "", is_enabled: true }); r.reset(q.data.restaurant); const hours = q.data.settings.online_hours; setHoursConfigured(hours !== null); online.reset({ enabled: q.data.settings.online_orders_enabled, hours: hours || defaultOnlineHours() }); } }, [q.data]); // eslint-disable-line
  if (q.isLoading) return <Skeleton className="h-60" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const done = () => qc.invalidateQueries({ queryKey: ["m-settings"] });
  const uploadLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast("Choose a PNG, JPEG, or WebP image.", "error");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast("The logo must be 2 MB or smaller.", "error");
      return;
    }

    setLogoUploading(true);
    try {
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the selected image."));
        reader.onerror = () => reject(reader.error || new Error("Could not read the selected image."));
        reader.readAsDataURL(file);
      });
      const result = await act(
        () => api("/manage/restaurant/logo", { method: "POST", body: { image_data_url: imageDataUrl } }),
        "Logo uploaded",
      );
      if (result && result.logo_url) r.setValue("logo_url", result.logo_url, { shouldDirty: true });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not read the selected image.", "error");
    } finally {
      setLogoUploading(false);
    }
  };
  const logoUrl = r.watch("logo_url");
  return (<div className="grid gap-6 xl:grid-cols-2">
    <Card className="p-5"><h2 className="mb-3 text-xl">Billing & sessions</h2><form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={s.handleSubmit((v: any) => act(async () => { await api("/manage/settings", { method: "PUT", body: { tax_percent: Number(v.tax_percent), service_charge_percent: Number(v.service_charge_percent), discount_percent: Number(v.discount_percent), session_code_length: Number(v.session_code_length), session_code_ttl_minutes: Number(v.session_code_ttl_minutes), session_idle_expiry_hours: Number(v.session_idle_expiry_hours) } }); done(); }, "Settings saved"))}>
      {([["tax_percent", "Tax %"], ["service_charge_percent", "Service charge %"], ["discount_percent", "Standing discount %"], ["session_code_length", "Table code digits (4–10)"], ["session_code_ttl_minutes", "Code valid for (min)"], ["session_idle_expiry_hours", "Idle session expiry (h)"]] as const).map(([k, l]) => <div key={k}><Label htmlFor={k}>{l}</Label><Input id={k} type="number" step="0.01" disabled={!manager} {...s.register(k)} /></div>)}
      {manager && <Button type="submit" className="col-span-1 sm:col-span-2">Save</Button>}</form></Card>
    <Card className="p-5"><h2 className="mb-1 text-xl">Online order availability</h2><p className="mb-4 text-sm text-muted">Customers can place orders only while online ordering is enabled and within these hours.</p>
      <form className="space-y-4" onSubmit={online.handleSubmit((values: any) => act(async () => {
        const hours = hoursConfigured ? Object.fromEntries(onlineWeekdays.map((day) => [day, {
          closed: Boolean(values.hours[day].closed),
          opens_at: values.hours[day].closed ? null : values.hours[day].opens_at,
          closes_at: values.hours[day].closed ? null : values.hours[day].closes_at,
        }])) : null;
        await api("/manage/online-order-settings", { method: "PUT", body: { enabled: values.enabled, hours } });
        done();
      }, "Online order availability saved"))}>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!manager} {...online.register("enabled")} />Accept online orders</label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={hoursConfigured} disabled={!manager} onChange={(event) => setHoursConfigured(event.target.checked)} />
          Use weekly opening hours
        </label>
        {!hoursConfigured && <p className="text-xs text-muted">When weekly hours are off, enabled online ordering is available all day.</p>}
        {hoursConfigured && <div className="space-y-2">
          {onlineWeekdays.map((day) => {
            const closed = online.watch(`hours.${day}.closed`);
            return <div key={day} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-line p-2 sm:grid-cols-[minmax(5rem,1fr)_auto_minmax(5.5rem,1fr)_minmax(5.5rem,1fr)]">
              <span className="text-sm capitalize">{day}</span>
              <label className="flex items-center gap-1 text-xs text-muted"><input aria-label={`${day} closed`} type="checkbox" disabled={!manager} {...online.register(`hours.${day}.closed`)} />Closed</label>
              <Input aria-label={`${day} opens`} type="time" disabled={!manager || closed} {...online.register(`hours.${day}.opens_at`)} />
              <Input aria-label={`${day} closes`} type="time" disabled={!manager || closed} {...online.register(`hours.${day}.closes_at`)} />
            </div>;
          })}
          <p className="text-xs text-muted">Set each day’s opening and closing times in the restaurant’s local timezone. Closing times may be after midnight.</p>
        </div>}
        {manager && <Button type="submit">Save online order settings</Button>}
      </form>
    </Card>
    <Card className="p-5"><h2 className="mb-3 text-xl">Wi-Fi for guests</h2><form className="space-y-3" onSubmit={w.handleSubmit((v: any) => act(async () => { await api("/manage/wifi", { method: "PUT", body: v }); done(); }, "Wi-Fi saved"))}>
      <div><Label htmlFor="ssid">Network name</Label><Input id="ssid" disabled={!manager} {...w.register("ssid")} /></div><div><Label htmlFor="wp">Password</Label><Input id="wp" disabled={!manager} {...w.register("password")} /></div><div><Label htmlFor="wi">Instructions</Label><Textarea id="wi" rows={2} disabled={!manager} {...w.register("instructions")} /></div>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!manager} {...w.register("is_enabled")} />Show to guests</label>{manager && <Button type="submit">Save Wi-Fi</Button>}</form></Card>
    <Card className="p-5 xl:col-span-2"><h2 className="mb-3 text-xl">Restaurant profile</h2><form className="grid gap-3 md:grid-cols-2" onSubmit={r.handleSubmit((v: any) => act(async () => { await api("/manage/restaurant", { method: "PUT", body: { name: v.name, tagline: v.tagline, logo_url: v.logo_url, cover_url: v.cover_url, address: v.address, fssai_number: v.fssai_number?.trim() || null, gstin: v.gstin?.trim().toUpperCase() || null } }); done(); }, "Profile saved"))}>
      {([["name", "Name"], ["tagline", "Tagline"]] as const).map(([k, l]) => <div key={k}><Label htmlFor={`r${k}`}>{l}</Label><Input id={`r${k}`} disabled={!manager} {...r.register(k)} /></div>)}
      <div><Label htmlFor="rfssai">FSSAI license / registration number</Label><Input id="rfssai" inputMode="numeric" maxLength={14} disabled={!manager} {...r.register("fssai_number")} /><p className="mt-1 text-xs text-muted">Optional · 14 digits</p></div>
      <div><Label htmlFor="rgstin">GSTIN</Label><Input id="rgstin" autoCapitalize="characters" maxLength={15} disabled={!manager} {...r.register("gstin")} /><p className="mt-1 text-xs text-muted">Optional · only if GST-registered</p></div>
      <div className="space-y-2"><Label htmlFor="rlogo_url">Logo URL</Label><Input id="rlogo_url" disabled={!manager} {...r.register("logo_url")} />
        <Label htmlFor="logo-file">Upload logo from your device or a synced drive</Label><Input id="logo-file" type="file" accept="image/png,image/jpeg,image/webp" disabled={!manager || logoUploading} onChange={uploadLogo} />
        <p className="text-xs text-muted">PNG, JPEG, or WebP. Maximum 2 MB. Cloud drives can be selected when available in your device’s file picker.</p>
        {logoUrl && <img src={logoUrl} alt="Restaurant logo preview" className="h-16 w-16 rounded-lg border border-line object-contain" />}
      </div>
      {([["cover_url", "Cover photo URL"], ["address", "Address"]] as const).map(([k, l]) => <div key={k}><Label htmlFor={`r${k}`}>{l}</Label><Input id={`r${k}`} disabled={!manager} {...r.register(k)} /></div>)}{manager && <Button type="submit" className="md:col-span-2">Save profile</Button>}</form></Card>
  </div>);
}

/* ---------------- Platform: restaurants (super admin) ---------------- */
export function RestaurantsManager() {
  const { me } = useStaff(); const act = useAct(); const refetch = useRefetch(["platform"]);
  const { api } = useStaff();
  const q = useQuery({ queryKey: ["platform"], enabled: me.is_super_admin, queryFn: () => api("/platform/restaurants") });
  const [adding, setAdding] = useState(false);
  const f = useForm({ resolver: zodResolver(z.object({ name: z.string().min(1, "Required"), slug: z.string().regex(/^[a-z0-9-]{2,}$/, "Lowercase letters, digits and dashes"), owner_name: z.string().min(1, "Required"), owner_email: z.string().email(), owner_password: z.string().min(8, "At least 8 characters") })) });
  if (!me.is_super_admin) return <Empty title="Platform admins only" hint="Ask your platform administrator to onboard or change restaurants." />;
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.error) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  return (<div className="space-y-4"><Button onClick={() => setAdding(true)}><Plus size={16} />Onboard restaurant</Button>
    <ul className="divide-y divide-line rounded-2xl border border-line bg-card">{q.data.data.map((r: any) => <li key={r.id} className="flex items-center justify-between gap-3 p-3"><span>{r.name}<span className="block text-xs text-muted">/r/{r.slug}</span></span><span className="flex items-center gap-2">{r.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Paused</Badge>}<Button size="sm" variant="outline" onClick={() => act(async () => { await api(`/platform/restaurants/${r.id}`, { method: "PATCH", body: { is_active: !r.is_active } }); refetch(); })}>{r.is_active ? "Pause" : "Resume"}</Button></span></li>)}</ul>
    <Modal open={adding} onClose={() => setAdding(false)} title="Onboard restaurant"><form className="space-y-3" noValidate onSubmit={f.handleSubmit(async (v) => { if (await act(async () => { await api("/platform/restaurants", { method: "POST", body: v }); refetch(); }, "Restaurant created")) { setAdding(false); f.reset(); } })}>
      {([["name", "Restaurant name"], ["slug", "URL slug"], ["owner_name", "Owner name"], ["owner_email", "Owner email"], ["owner_password", "Owner temporary password"]] as const).map(([k, l]) => <div key={k}><Label htmlFor={`o${k}`}>{l}</Label><Input id={`o${k}`} type={k === "owner_password" ? "password" : "text"} autoComplete="off" {...f.register(k)} /><FieldError msg={f.formState.errors[k]?.message as string} /></div>)}<Button type="submit" className="w-full">Create</Button></form></Modal></div>);
}
