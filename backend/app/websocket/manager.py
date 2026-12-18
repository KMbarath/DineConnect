"""Channel-based WebSocket hub.

Channels:  staff:{restaurant_id}   all staff of one restaurant
           sess:{session_id}       every guest at one table session
           game:{room_id}          players of one game room
"""
import asyncio
import json
import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("app.ws")


class Hub:
    def __init__(self):
        self.channels: dict[str, set[WebSocket]] = defaultdict(set)
        self.loop: asyncio.AbstractEventLoop | None = None

    async def connect(self, ws: WebSocket, *channels: str):
        await ws.accept()
        self.loop = asyncio.get_running_loop()
        for c in channels:
            self.channels[c].add(ws)

    def subscribe(self, ws: WebSocket, channel: str):
        self.channels[channel].add(ws)

    def disconnect(self, ws: WebSocket):
        for subs in self.channels.values():
            subs.discard(ws)

    async def send(self, channel: str, event: str, data: dict | None = None):
        msg = json.dumps({"event": event, "data": data or {}}, default=str)
        for ws in list(self.channels.get(channel, ())):
            try:
                await ws.send_text(msg)
            except Exception:
                self.disconnect(ws)

    def publish(self, channel: str, event: str, data: dict | None = None):
        """Thread-safe: callable from sync (threadpool) request handlers."""
        if not self.loop or not self.channels.get(channel):
            return
        asyncio.run_coroutine_threadsafe(self.send(channel, event, data), self.loop)


hub = Hub()
