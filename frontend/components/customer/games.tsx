"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Card, Input, useToast } from "@/components/ui";
import { cn } from "@/lib/utils";

type P = { room: any; me: string; act: (body: object) => Promise<any> };

export function GameBoard(p: P) {
  const g = p.room.game;
  if (g === "tictactoe") return <TicTacToe {...p} />;
  if (g === "number_guess") return <NumberGuess {...p} />;
  if (g === "word_guess") return <WordGuess {...p} />;
  if (g === "quiz" || g === "trivia") return <Quiz {...p} />;
  if (g === "memory") return <Memory {...p} />;
  return null;
}

function TicTacToe({ room, me, act }: P) {
  const s = room.state; const seat = room.players.find((x: any) => x.guest_id === me)?.seat;
  return (
    <div className="space-y-3">
      <p className="text-center text-sm" aria-live="polite">{room.status === "waiting" ? "Waiting for an opponent…" : s.winner ? (s.winner === "draw" ? "It's a draw!" : `${s.winner} wins!`) : s.turn === seat ? "Your turn" : "Opponent's turn"}</p>
      <div className="mx-auto grid max-w-[18rem] grid-cols-3 gap-2">
        {s.board.map((c: string, i: number) => (
          <button key={i} aria-label={`Square ${i + 1} ${c || "empty"}`} disabled={!!c || room.status !== "playing" || s.turn !== seat} onClick={() => act({ cell: i })}
            className={cn("aspect-square rounded-2xl border border-line bg-card font-display text-5xl", s.line?.includes(i) && "bg-forest-soft", c === "X" ? "text-forest" : "text-primary-hover")}>{c}</button>
        ))}
      </div>
      <p className="text-center text-xs text-muted">{room.players.map((x: any) => `${x.name} (${x.seat === 0 ? "X" : "O"})`).join(" vs ")}</p>
    </div>
  );
}

function NumberGuess({ room, act }: P) {
  const [n, setN] = useState("");
  const s = room.state; const done = room.status === "finished";
  return (
    <div className="space-y-3">
      <p className="text-center">Secret number is between <b>{s.low}</b> and <b>{s.high}</b></p>
      {!done && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act({ guess: Number(n) }); setN(""); }}><Input type="number" inputMode="numeric" min={1} max={100} aria-label="Your guess" value={n} onChange={(e) => setN(e.target.value)} /><Button type="submit" disabled={!n}>Guess</Button></form>}
      {done && <p className="text-center text-lg font-medium">{s.winner} found it: {s.secret}!</p>}
      <ul className="space-y-1 text-sm">{[...s.guesses].reverse().map((g: any, i: number) => <li key={i} className="flex justify-between rounded-lg bg-paper px-3 py-1.5"><span>{g.player} guessed {g.guess}</span><b>{g.hint}</b></li>)}</ul>
    </div>
  );
}

function WordGuess({ room, act }: P) {
  const s = room.state; const done = room.status === "finished";
  return (
    <div className="space-y-4 text-center">
      <p className="font-display text-4xl tracking-[0.3em]" aria-label={`Word: ${s.masked.split("").join(" ")}`}>{s.masked.split("").join(" ")}</p>
      <p className="text-sm text-muted">Wrong guesses: {s.wrong.length}/{s.max_wrong} {s.wrong.length ? `(${s.wrong.join(", ")})` : ""}</p>
      {done && <p className="text-lg font-medium">{s.winner ? `${s.winner} solved it!` : `Out of tries. It was “${s.word}”.`}</p>}
      <div className="flex flex-wrap justify-center gap-1.5">{"abcdefghijklmnopqrstuvwxyz".split("").map((l) => <button key={l} disabled={done || s.guessed.includes(l)} onClick={() => act({ letter: l })} className={cn("h-10 w-9 rounded-lg border border-line bg-card font-medium uppercase disabled:opacity-30", s.guessed.includes(l) && !s.wrong.includes(l) && "bg-forest-soft")}>{l}</button>)}</div>
    </div>
  );
}

function Quiz({ room, me, act }: P) {
  const s = room.state; const done = room.status === "finished";
  const answered = s.answered?.[me] !== undefined && s.answered[me] >= s.index;
  return (
    <div className="space-y-3">
      {!done && s.current && <>
        <p className="text-sm text-muted">Question {s.index + 1} of {s.questions_total}</p>
        <p className="font-display text-xl">{s.current.q}</p>
        <div className="grid gap-2">{s.current.o.map((o: string, i: number) => <Button key={i} variant="outline" className="justify-start" disabled={answered} onClick={() => act({ answer: i })}>{o}</Button>)}</div>
        {answered && <p className="text-sm text-muted" aria-live="polite">Locked in. Waiting for the others…</p>}
      </>}
      {!done && s.complete && <p className="text-center text-sm text-muted">You’ve finished your questions. Waiting for the other players…</p>}
      {done && <p className="text-center text-lg font-medium">Final scores</p>}
      <ul className="space-y-1 text-sm">{Object.entries(s.board || {}).sort((a: any, b: any) => b[1] - a[1]).map(([n, v]: any) => <li key={n} className="flex justify-between rounded-lg bg-paper px-3 py-1.5"><span>{n}</span><b>{v}</b></li>)}</ul>
    </div>
  );
}

function Memory({ room, act }: P) {
  const EMOJI = ["🍕", "🍔", "🍟", "🌮", "🍣", "🍰", "🍩", "🥗"];
  const [deck] = useState(() => {
    const cards = [...EMOJI, ...EMOJI];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  });
  const [open, setOpen] = useState<number[]>([]); const [done, setDone] = useState<number[]>([]); const [moves, setMoves] = useState(0);
  const start = useRef(Date.now()); const toast = useToast();
  useEffect(() => {
    if (open.length !== 2) return;
    setMoves((m) => m + 1);
    const [a, b] = open;
    const t = setTimeout(() => { if (deck[a] === deck[b]) setDone((d) => [...d, a, b]); setOpen([]); }, 700);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line
  useEffect(() => {
    if (done.length === deck.length && room.status === "playing") act({ moves, seconds: Math.round((Date.now() - start.current) / 1000) }).catch((e: any) => toast(e.message, "error"));
  }, [done]); // eslint-disable-line
  const finished = room.status === "finished";
  return (
    <div className="space-y-3">
      <p className="text-center text-sm">Moves: {moves}{finished && room.state.score !== undefined && <> · Score <b>{room.state.score}</b></>}</p>
      <div className="mx-auto grid max-w-xs grid-cols-4 gap-2">
        {deck.map((c, i) => { const shown = open.includes(i) || done.includes(i); return (
          <button key={i} aria-label={shown ? c : "Hidden card"} disabled={shown || open.length === 2} onClick={() => setOpen((o) => [...o, i])} className={cn("aspect-square rounded-xl border border-line text-3xl", shown ? "bg-card" : "bg-forest text-transparent")}>{shown ? c : "?"}</button>); })}
      </div>
    </div>
  );
}
