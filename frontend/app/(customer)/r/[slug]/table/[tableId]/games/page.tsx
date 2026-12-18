"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Dices } from "lucide-react";
import { request } from "@/lib/api";
import { useTable } from "@/components/customer/session-context";
import { Button, Card, Empty, Skeleton } from "@/components/ui";

export default function Games() {
  const { guest, base } = useTable();
  const q = useQuery({ queryKey: ["games"], queryFn: () => request("/games") });
  if (!guest) return <main className="p-6"><Empty title="Games unlock once your table is active" hint="Request ordering access, then play while you wait." action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  return (
    <main className="space-y-4 p-4">
      <h1 className="text-2xl">While you wait</h1>
      <p className="text-sm text-muted">Play solo, with your table, or take on the whole restaurant. Games never touch your order or bill.</p>
      {q.isLoading && <Skeleton className="h-40" />}
      <ul className="grid gap-3">{q.data?.data.map((g: any) => (
        <li key={g.slug}><Link href={`${base}/games/${g.slug}`}><Card className="flex items-center gap-4 p-4"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-forest-soft text-forest"><Dices /></span><div><p className="font-medium">{g.name}</p><p className="text-sm text-muted">{g.description}</p><p className="text-xs text-muted">{g.min_players === g.max_players ? `${g.max_players} players` : `${g.min_players}–${g.max_players} players`}</p></div></Card></Link></li>
      ))}</ul>
      <Link href={`${base}/wifi`} className="block"><Button variant="outline" className="w-full">Wi-Fi details</Button></Link>
    </main>
  );
}
