"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useTable } from "@/components/customer/session-context";
import { GameBoard } from "@/components/customer/games";
import { Button, Card, Empty, ErrorNote, Skeleton, useToast } from "@/components/ui";

export default function GamePage() {
  const { gameId: slug } = useParams<{ gameId: string }>();
  const roomId = useSearchParams().get("room");
  const { guest, call, base, send, connected } = useTable();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [room, setRoom] = useState<any>(null);
  const games = useQuery({ queryKey: ["games"], queryFn: () => call("/games") });
  const game = games.data?.data.find((g: any) => g.slug === slug);
  const open = useQuery({ queryKey: ["rooms", slug], enabled: !!guest && !roomId, queryFn: () => call(`/games/rooms?game=${slug}`), refetchInterval: 5000 });
  const board = useQuery({ queryKey: ["board", slug], enabled: !!guest && !roomId, queryFn: () => call(`/games/${slug}/leaderboard?scope=restaurant`) });

  // load room, then live updates arrive over the session WebSocket
  useEffect(() => {
    if (!roomId || !guest) { setRoom(null); return; }
    call(`/games/rooms/${roomId}`).then(setRoom).catch((e: any) => toast(e.message, "error"));
    send({ action: "subscribe_game", room_id: roomId });
    const h = (e: any) => {
      const d = e.detail;
      if (d.event === "game_state_updated" && d.data.room.id === roomId) {
        call(`/games/rooms/${roomId}`).then(setRoom).catch((error: any) => toast(error.message, "error"));
      }
    };
    window.addEventListener("game-event", h);
    return () => window.removeEventListener("game-event", h);
  }, [roomId, guest, connected]); // eslint-disable-line

  const create = useCallback(async (scope: string) => {
    try { const r = await call("/games/rooms", { method: "POST", body: { game: slug, scope } }); router.push(`${base}/games/${slug}?room=${r.id}`); } catch (e: any) { toast(e.message, "error"); }
  }, [call, slug, router, base, toast]);
  const join = async (id: string) => { try { await call(`/games/rooms/${id}/join`, { method: "POST" }); router.push(`${base}/games/${slug}?room=${id}`); } catch (e: any) { toast(e.message, "error"); } };
  const act = async (body: object) => { try { const r = await call(`/games/rooms/${roomId}/action`, { method: "POST", body }); setRoom(r); qc.invalidateQueries({ queryKey: ["board"] }); } catch (e: any) { toast(e.message, "error"); throw e; } };

  if (!guest) return <main className="p-6"><Empty title="Join the table to play" action={<Link href={base}><Button>Back to table</Button></Link>} /></main>;
  if (games.isLoading) return <div className="p-4"><Skeleton className="h-40" /></div>;
  if (!game) return <div className="p-4"><ErrorNote error={{ message: "We don't have that game." }} /></div>;

  return (
    <main className="space-y-4 p-4">
      <Link href={roomId ? `${base}/games/${slug}` : `${base}/games`} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted"><ArrowLeft size={16} />{roomId ? "Lobby" : "All games"}</Link>
      <h1 className="text-2xl">{game.name}</h1>
      {roomId ? (room ? <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>{room.scope === "restaurant" ? "Restaurant-wide" : room.scope === "table" ? "Your table" : "Solo"} · {room.status}</span><span>{room.players.map((p: any) => p.name).join(", ")}</span></div>
        {room.status === "waiting" && <p className="rounded-xl bg-[var(--bill-bg)] p-3 text-sm">Waiting for {room.min_players - room.players.length} more player(s). Ask someone at your table to open this game and join your room.</p>}
        <GameBoard key={room.id} room={room} me={guest.guestId} act={act} />
        {room.status === "finished" && <Button className="w-full" onClick={() => create(room.scope)}>Play again</Button>}
      </Card> : <Skeleton className="h-60" />) : <>
        <div className="grid gap-2">
          {game.max_players === 1 || game.min_players === 1 ? <Button size="lg" onClick={() => create("single")}>Play solo</Button> : null}
          {game.max_players > 1 && <Button size="lg" variant="outline" onClick={() => create("table")}>Start a room for my table</Button>}
          {game.max_players > 1 && <Button size="lg" variant="outline" onClick={() => create("restaurant")}>Start a restaurant-wide room</Button>}
        </div>
        <section><h2 className="mb-2 text-lg">Open rooms</h2>
          {open.data?.data.length ? <ul className="space-y-2">{open.data.data.map((r: any) => <li key={r.id}><Card className="flex items-center justify-between p-3 text-sm"><span>{r.players.map((p: any) => p.name).join(", ")} · {r.scope === "restaurant" ? "restaurant-wide" : "your table"} · {r.status}</span><Button size="sm" onClick={() => join(r.id)} disabled={r.players.length >= r.max_players && !r.players.some((p: any) => p.guest_id === guest.guestId)}>{r.players.some((p: any) => p.guest_id === guest.guestId) ? "Resume" : "Join"}</Button></Card></li>)}</ul> : <p className="text-sm text-muted">No open rooms right now.</p>}
        </section>
        <section><h2 className="mb-2 text-lg">Leaderboard</h2>
          {board.data?.data.length ? <ol className="space-y-1 text-sm">{board.data.data.map((s: any, i: number) => <li key={i} className="flex justify-between rounded-lg bg-card px-3 py-2"><span>{i + 1}. {s.name}</span><b>{s.score}</b></li>)}</ol> : <p className="text-sm text-muted">No scores yet. Be the first!</p>}
        </section></>}
    </main>
  );
}
