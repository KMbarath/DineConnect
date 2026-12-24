import asyncio
import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from app.api.deps import resolve_guest, resolve_staff
from app.core.errors import AppError
from app.database.session import SessionLocal
from app.models import GameRoom
from app.services import games
from app.services.cart import cart_view, get_or_create_cart
from app.websocket.manager import hub

router = APIRouter()


def _auth_guest(token: str):
    with SessionLocal() as db:
        ctx = resolve_guest(db, token, require_active=False)
        return ctx.session.id, ctx.session.restaurant_id, ctx.session.table_id, ctx.guest.id, ctx.session.status


def _auth_staff(token: str, rid: str | None):
    with SessionLocal() as db:
        ctx = resolve_staff(db, token, uuid.UUID(rid) if rid else None)
        if not ctx.restaurant_id:
            raise AppError(400, "restaurant_required", "Select a restaurant.")
        return ctx.restaurant_id, ctx.role


def _snapshot(session_id):
    """State resync payload sent on every (re)connect."""
    from app.models import TableSession

    with SessionLocal() as db:
        s = db.get(TableSession, session_id)
        snap = {"session_status": s.status}
        if s.status in ("active", "bill_requested"):
            snap["cart"] = cart_view(db, get_or_create_cart(db, s))
            db.commit()
        return snap


def _check_room(token: str, room_id: uuid.UUID):
    with SessionLocal() as db:
        ctx = resolve_guest(db, token)
        games.check_access(db, db.get(GameRoom, room_id), ctx.session)
        return games.room_view(db, db.get(GameRoom, room_id), ctx.guest.id)


@router.websocket("/ws/session")
async def ws_session(ws: WebSocket, token: str):
    """Guests: cart/order/service/payment events for their own table session only."""
    try:
        sid, rid, tid, gid, _ = await run_in_threadpool(_auth_guest, token)
    except Exception:
        await ws.close(code=4401)
        return
    await hub.connect(ws, f"sess:{sid}")
    await ws.send_json({"event": "snapshot", "data": await run_in_threadpool(_snapshot, sid)})
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("action") == "ping":
                await ws.send_json({"event": "pong", "data": {}})
            elif msg.get("action") == "resync":
                await ws.send_json({"event": "snapshot", "data": await run_in_threadpool(_snapshot, sid)})
            elif msg.get("action") == "subscribe_game":
                try:
                    room = await run_in_threadpool(_check_room, token, uuid.UUID(msg["room_id"]))
                    hub.subscribe(ws, f"game:{room['id']}")
                    await ws.send_json({"event": "game_state_updated", "data": {"room": room}})
                except Exception:
                    await ws.send_json({"event": "error", "data": {"message": "You can't join that game room."}})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.disconnect(ws)


@router.websocket("/ws/staff")
async def ws_staff(ws: WebSocket, token: str, restaurant_id: str | None = None):
    """Staff: only their own restaurant's channel."""
    try:
        rid, role = await run_in_threadpool(_auth_staff, token, restaurant_id)
    except Exception:
        await ws.close(code=4401)
        return
    await hub.connect(ws, f"staff:{rid}")
    await ws.send_json({"event": "snapshot", "data": {"role": role}})
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("action") == "ping":
                await ws.send_json({"event": "pong", "data": {}})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.disconnect(ws)
