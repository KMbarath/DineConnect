"use client";
import { useEffect, useRef } from "react";

type Handler = (event: string, data: any) => void;

/** Auto-reconnecting WebSocket. Server sends a `snapshot` on every (re)connect, which handlers use to resync state. */
export function useSocket(url: string | null, onEvent: Handler, onStatus?: (open: boolean) => void) {
  const handler = useRef(onEvent);
  const status = useRef(onStatus);
  handler.current = onEvent;
  status.current = onStatus;
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!url) return;
    let stop = false, tries = 0, timer: any, ping: any;
    const connect = () => {
      const ws = new WebSocket(url);
      wsRef.current = ws;
      ws.onopen = () => { tries = 0; status.current?.(true); ping = setInterval(() => ws.readyState === 1 && ws.send('{"action":"ping"}'), 25000); };
      ws.onmessage = (m) => { try { const { event, data } = JSON.parse(m.data); handler.current(event, data); } catch {} };
      ws.onclose = (e) => {
        clearInterval(ping); status.current?.(false);
        if (stop || e.code === 4401) return;
        timer = setTimeout(connect, Math.min(15000, 500 * 2 ** tries++));
      };
    };
    connect();
    return () => { stop = true; clearTimeout(timer); clearInterval(ping); wsRef.current?.close(); };
  }, [url]);

  return { send: (msg: object) => wsRef.current?.readyState === 1 && wsRef.current.send(JSON.stringify(msg)) };
}
