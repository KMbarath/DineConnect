"""Guest-authenticated ordering: cart, orders, service requests, bill, payments, games."""
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import GuestCtx, StaffCtx, client_ip, current_guest, session_guest_for, tenant_staff
from app.core.config import get_settings
from app.core.ephemeral import store
from app.core.errors import AppError
from app.database.session import get_db
from app.models import (Bill, Cart, CartItem, Game, GameRoom, GameScore, Order, Payment, Refund, RestaurantTable,
                        ServiceRequest, SessionGuest, TableSession)
from app.models.base import utcnow
from app.schemas.api import (CartAddIn, CartPatchIn, GameActionIn, GameRoomIn, OfflinePaymentIn, OrderIn, RefundIn, ServiceIn,
                             ServicePatchIn, StatusIn, VerifyPaymentIn)
from app.services import billing, cart as cart_svc, events, games, orders as order_svc

router = APIRouter(tags=["ordering"])


# ---------------- cart ----------------
@router.get("/sessions/{session_id}/cart")
def get_cart(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    return cart_svc.cart_view(db, cart_svc.get_or_create_cart(db, ctx.session))


def _own(ctx: GuestCtx, session_id: uuid.UUID):
    if ctx.session.id != session_id:
        raise AppError(403, "forbidden", "You cannot access another table's session.")


@router.post("/sessions/{session_id}/cart/items", status_code=201)
def add_cart_item(session_id: uuid.UUID, body: CartAddIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    if ctx.session.status == "bill_requested" and db.scalar(select(Bill.status).where(Bill.session_id == session_id)) == "paid":
        raise AppError(409, "bill_paid", "This table's bill is already paid.")
    return cart_svc.add_item(db, ctx.session, ctx.guest, body.menu_item_id, body.variant_id, body.addon_ids, body.quantity, body.instructions)


def _cart_item_ctx(db: Session, ctx: GuestCtx, item_id: uuid.UUID) -> CartItem:
    ci = db.get(CartItem, item_id)
    cart = db.scalar(select(Cart).where(Cart.session_id == ctx.session.id))
    if not ci or not cart or ci.cart_id != cart.id:  # item exists only if it is in MY table's cart
        raise AppError(404, "not_found", "That item is no longer in the cart.")
    return ci


@router.patch("/cart/items/{item_id}")
def patch_cart_item(item_id: uuid.UUID, body: CartPatchIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _cart_item_ctx(db, ctx, item_id)
    if body.quantity is None and body.delta is None and "instructions" not in body.model_fields_set:
        raise AppError(400, "nothing_to_update", "Nothing to update.")
    return cart_svc.update_item(db, ctx.session, ctx.guest, item_id, body.quantity, body.delta, body.instructions, "instructions" in body.model_fields_set)


@router.delete("/cart/items/{item_id}")
def delete_cart_item(item_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _cart_item_ctx(db, ctx, item_id)
    return cart_svc.remove_item(db, ctx.session, ctx.guest, item_id)


# ---------------- orders ----------------
@router.post("/sessions/{session_id}/orders", status_code=201)
def place_order(session_id: uuid.UUID, body: OrderIn, idempotency_key: str | None = Header(default=None, max_length=100), ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    order, created = order_svc.place_order(db, ctx.session, ctx.guest, idempotency_key, body.note)
    return order_svc.order_view(db, order)


@router.get("/sessions/{session_id}/orders")
def session_orders(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    rows = db.scalars(select(Order).where(Order.session_id == session_id).order_by(Order.created_at.desc())).all()
    return {"data": [order_svc.order_view(db, o) for o in rows]}


@router.get("/orders/{order_id}")
def get_order(order_id: uuid.UUID, db: Session = Depends(get_db), authorization: str | None = Header(default=None)):
    """Works for a guest of that table or staff of that restaurant."""
    from app.api.deps import _bearer, decode_token, resolve_guest, resolve_staff

    token = _bearer(authorization)
    o = db.get(Order, order_id)
    claims = decode_token(token) if token else {}
    if claims.get("typ") == "guest":
        g = resolve_guest(db, token)
        if not o or o.session_id != g.session.id:
            raise AppError(404, "not_found", "Order not found.")
    else:
        s = resolve_staff(db, token)
        if not o or (s.role != "super_admin" and o.restaurant_id != s.restaurant_id):
            raise AppError(404, "not_found", "Order not found.")
    return order_svc.order_view(db, o)


@router.patch("/orders/{order_id}/status")
def set_order_status(order_id: uuid.UUID, body: StatusIn, ctx: StaffCtx = Depends(tenant_staff("waiter", "kitchen")), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o or o.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Order not found.")
    o = order_svc.change_status(db, o, body.status, ctx.role, ctx.user.id, body.reason)
    return order_svc.order_view(db, o)


@router.patch("/orders/{order_id}/assign")
def assign_order(order_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff("waiter", "kitchen")), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o or o.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Order not found.")
    o.assigned_to_user_id = ctx.user.id
    events.staff(db, o.restaurant_id, "order_assigned", {"order_id": str(o.id), "assigned_to": ctx.user.full_name})
    db.commit()
    return order_svc.order_view(db, o)


@router.post("/orders/{order_id}/cancel-request")
def cancel_request(order_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o or o.session_id != ctx.session.id:
        raise AppError(404, "not_found", "Order not found.")
    if o.status not in ("new", "accepted"):
        raise AppError(409, "too_late", "The kitchen has already started this order. Please ask your waiter.")
    t = db.get(RestaurantTable, o.table_id)
    events.staff(db, o.restaurant_id, "order_cancel_requested", {"order_id": str(o.id)}, title=f"Table {t.number:02d} asked to cancel {o.order_number}.")
    db.commit()
    return {"status": "requested"}


# ---------------- service requests ----------------
LABELS = {"need_waiter": "needs a waiter", "need_water": "needs water", "extra_plates": "needs extra plates", "cutlery": "needs cutlery", "assistance": "needs assistance", "other": "has a request"}


def _sr_view(r: ServiceRequest, number=None, host_name=None) -> dict:
    return {"id": str(r.id), "type": r.type, "note": r.note, "status": r.status, "table_id": str(r.table_id), "table_number": number,
            "session_id": str(r.session_id), "host_name": host_name or "Guest",
            "created_at": r.created_at.isoformat(), "acknowledged_at": r.acknowledged_at.isoformat() if r.acknowledged_at else None}


@router.post("/sessions/{session_id}/service-requests", status_code=201)
def create_service_request(session_id: uuid.UUID, body: ServiceIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    cd = get_settings().service_request_cooldown_seconds
    if store.get(f"svc:{session_id}:{body.type}"):
        raise AppError(429, "cooldown", "We've already let the staff know. Please wait a moment before asking again.", {"retry_after_seconds": store.ttl(f"svc:{session_id}:{body.type}")})
    store.set(f"svc:{session_id}:{body.type}", "1", cd)
    t = db.get(RestaurantTable, ctx.session.table_id)
    r = ServiceRequest(restaurant_id=ctx.restaurant_id, table_id=t.id, session_id=session_id, type=body.type, note=body.note, requested_by_guest_id=ctx.guest.id)
    db.add(r)
    db.flush()
    ctx.session.last_activity_at = utcnow()
    host = db.get(SessionGuest, ctx.session.host_guest_id)
    v = _sr_view(r, t.number, host.display_name if host else None)
    events.staff(db, ctx.restaurant_id, "service_requested", {"request": v}, title=f"Table {t.number:02d} {LABELS[body.type]}.", body=body.note)
    db.commit()
    return v


@router.get("/staff/service-requests")
def list_service_requests(status: str | None = None, ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "waiter")), db: Session = Depends(get_db)):
    stmt = (select(ServiceRequest, RestaurantTable.number, SessionGuest.display_name)
            .join(RestaurantTable, RestaurantTable.id == ServiceRequest.table_id)
            .join(TableSession, TableSession.id == ServiceRequest.session_id)
            .outerjoin(SessionGuest, SessionGuest.id == TableSession.host_guest_id)
            .where(ServiceRequest.restaurant_id == ctx.restaurant_id))
    stmt = stmt.where(ServiceRequest.status == status) if status else stmt.where(ServiceRequest.status != "resolved")
    return {"data": [_sr_view(r, n, host_name) for r, n, host_name in db.execute(stmt.order_by(ServiceRequest.created_at))]}


@router.patch("/service-requests/{request_id}")
def patch_service_request(request_id: uuid.UUID, body: ServicePatchIn, ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "waiter")), db: Session = Depends(get_db)):
    r = db.get(ServiceRequest, request_id)
    if not r or r.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Request not found.")
    t = db.get(RestaurantTable, r.table_id)
    if body.status == "acknowledged" and r.status == "open":
        r.status, r.acknowledged_at, r.acknowledged_by_user_id = "acknowledged", utcnow(), ctx.user.id
        events.session(db, r.restaurant_id, r.session_id, "service_acknowledged", {"request_id": str(r.id)}, title="A waiter is on the way.")
    elif body.status == "resolved" and r.status != "resolved":
        r.status, r.resolved_at = "resolved", utcnow()
        if not r.acknowledged_at:
            r.acknowledged_at, r.acknowledged_by_user_id = utcnow(), ctx.user.id
        events.session(db, r.restaurant_id, r.session_id, "service_acknowledged", {"request_id": str(r.id), "resolved": True})
    sess = db.get(TableSession, r.session_id)
    host = db.get(SessionGuest, sess.host_guest_id) if sess and sess.host_guest_id else None
    view = _sr_view(r, t.number, host.display_name if host else None)
    events.staff(db, r.restaurant_id, "service_updated", {"request": view})
    db.commit()
    return view


# ---------------- bill & payments ----------------
@router.post("/sessions/{session_id}/bill")
def request_bill(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    return billing.bill_view(db, billing.request_bill(db, ctx.session, ctx.guest.id))


@router.get("/sessions/{session_id}/bill")
def get_bill(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _own(ctx, session_id)
    bill = db.scalar(select(Bill).where(Bill.session_id == session_id))
    if not bill:
        raise AppError(404, "no_bill", "No bill yet. Request it when you're ready.")
    if bill.status != "paid":
        bill = billing.refresh_bill(db, ctx.session)
        db.commit()
    return billing.bill_view(db, bill)


@router.post("/payments/create-order")
def create_payment_order(ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    _, payload = billing.create_online_payment(db, ctx.session)
    return payload


@router.post("/payments/verify")
def verify_payment(body: VerifyPaymentIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    pay = db.scalar(select(Payment).where(Payment.razorpay_order_id == body.razorpay_order_id))
    if not pay or pay.session_id != ctx.session.id:  # can only verify payments for my own table
        raise AppError(404, "payment_not_found", "We couldn't find that payment.")
    if not billing.verify_signature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature):
        events.audit(db, "payment.bad_signature", restaurant_id=pay.restaurant_id, actor_type="guest", actor_id=ctx.guest.id, entity="payment", entity_id=pay.id)
        db.commit()
        raise AppError(400, "bad_signature", "We couldn't verify this payment. If money was deducted, it will be confirmed automatically or refunded.")
    pay = billing.settle(db, pay.id, body.razorpay_payment_id)
    bill = db.get(Bill, pay.bill_id)
    return {"status": pay.status, "payment_id": str(pay.id), "receipt_number": bill.receipt_number, "bill": billing.bill_view(db, bill)}


@router.post("/payments/webhook")
async def payment_webhook(request: Request, db: Session = Depends(get_db)):
    from starlette.concurrency import run_in_threadpool

    raw = await request.body()
    res = await run_in_threadpool(billing.process_webhook, db, raw, request.headers.get("x-razorpay-signature"), request.headers.get("x-razorpay-event-id"))
    return {"status": res}


@router.get("/payments/{payment_id}")
def get_payment(payment_id: uuid.UUID, db: Session = Depends(get_db), authorization: str | None = Header(default=None)):
    from app.api.deps import _bearer, decode_token, resolve_guest, resolve_staff

    token = _bearer(authorization)
    p = db.get(Payment, payment_id)
    if decode_token(token).get("typ") == "guest":
        if not p or p.session_id != resolve_guest(db, token).session.id:
            raise AppError(404, "payment_not_found", "Payment not found.")
    else:
        s = resolve_staff(db, token)
        if not p or (s.role != "super_admin" and p.restaurant_id != s.restaurant_id):
            raise AppError(404, "payment_not_found", "Payment not found.")
    bill = db.get(Bill, p.bill_id)
    return {"id": str(p.id), "status": p.status, "amount": str(p.amount), "currency": p.currency, "method": p.method, "provider": p.provider,
            "failure_reason": p.failure_reason, "captured_at": p.captured_at.isoformat() if p.captured_at else None, "receipt_number": bill.receipt_number,
            "razorpay_payment_id": p.razorpay_payment_id, "bill": billing.bill_view(db, bill)}


@router.post("/staff/billing/{session_id}/record-payment")
def record_offline(session_id: uuid.UUID, body: OfflinePaymentIn, ctx: StaffCtx = Depends(tenant_staff("owner", "manager")), db: Session = Depends(get_db)):
    """Cash / POS-terminal payments taken at the table by staff. Clearly labelled, audited, never 'online'."""
    sess = db.get(TableSession, session_id)
    if not sess or sess.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    bill = billing.refresh_bill(db, sess)
    due = bill.total - bill.amount_paid
    if due <= 0:
        raise AppError(409, "already_paid", "This bill is already paid.")
    amount = body.amount or due
    if amount > due:
        raise AppError(400, "overpayment", f"That's more than the amount due ({due}).")
    p = Payment(restaurant_id=sess.restaurant_id, bill_id=bill.id, session_id=sess.id, provider=body.method, method=body.method, amount=amount, status="created")
    db.add(p)
    db.flush()
    if sess.status == "active":
        sess.status = "bill_requested"
    return _payment_dict(billing.settle(db, p.id, None, body.method, ctx.user.id))


def _payment_dict(p: Payment):
    return {"id": str(p.id), "status": p.status, "amount": str(p.amount), "method": p.method}


@router.post("/payments/{payment_id}/refund")
def refund_payment(payment_id: uuid.UUID, body: RefundIn, ctx: StaffCtx = Depends(tenant_staff("owner")), db: Session = Depends(get_db)):
    p = db.get(Payment, payment_id)
    if not p or p.restaurant_id != ctx.restaurant_id or p.status not in ("captured", "partially_refunded"):
        raise AppError(404, "payment_not_found", "No refundable payment found.")
    amount = body.amount or p.amount
    refunded = sum((r.amount for r in db.scalars(select(Refund).where(Refund.payment_id == p.id, Refund.status != "failed"))), 0)
    if amount + refunded > p.amount:
        raise AppError(400, "over_refund", "Refund is more than the amount paid.")
    rzp_id = None
    if p.provider == "razorpay":
        try:
            res = billing.rzp_client().payment.refund(p.razorpay_payment_id, {"amount": int(amount * 100), "notes": {"reason": body.reason or ""}})
            rzp_id = res["id"]
        except Exception:
            raise AppError(502, "provider_error", "The payment provider couldn't process the refund. Try again shortly.")
    row = Refund(restaurant_id=p.restaurant_id, payment_id=p.id, razorpay_refund_id=rzp_id, amount=amount, status="pending" if rzp_id else "processed", reason=body.reason, created_by_user_id=ctx.user.id)
    db.add(row)
    if not rzp_id:
        p.status = "refunded" if amount + refunded >= p.amount else "partially_refunded"
    events.audit(db, "payment.refund", restaurant_id=p.restaurant_id, actor_type="staff", actor_id=ctx.user.id, entity="payment", entity_id=p.id, meta={"amount": str(amount)})
    db.commit()
    return {"status": row.status, "amount": str(amount)}


# ---------------- games ----------------
@router.get("/games")
def list_games(db: Session = Depends(get_db)):
    games.ensure_games(db)
    db.commit()
    return {"data": [{"slug": g.slug, "name": g.name, "description": g.description, "min_players": g.min_players, "max_players": g.max_players}
                     for g in db.scalars(select(Game).where(Game.is_active.is_(True)).order_by(Game.name))]}


@router.post("/games/rooms", status_code=201)
def create_room(body: GameRoomIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    games.ensure_games(db)
    return games.room_view(db, games.create_room(db, ctx.session, ctx.guest, body.game, body.scope), ctx.guest.id)


@router.get("/games/rooms")
def open_rooms(game: str | None = None, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    stmt = select(GameRoom).where(GameRoom.restaurant_id == ctx.restaurant_id, GameRoom.status != "finished", GameRoom.scope != "single")
    rooms = [r for r in db.scalars(stmt.order_by(GameRoom.created_at.desc()).limit(30)) if r.scope == "restaurant" or r.table_id == ctx.session.table_id]
    out = [games.room_view(db, r) for r in rooms]
    return {"data": [r for r in out if not game or r["game"] == game]}


@router.post("/games/rooms/{room_id}/join")
def join_room(room_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    room = games.check_access(db, db.get(GameRoom, room_id), ctx.session)
    games.join_room(db, room, ctx.guest)
    return games.room_view(db, room, ctx.guest.id)


@router.get("/games/rooms/{room_id}")
def get_room(room_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    return games.room_view(db, games.check_access(db, db.get(GameRoom, room_id), ctx.session), ctx.guest.id)


@router.post("/games/rooms/{room_id}/action")
def room_action(room_id: uuid.UUID, body: GameActionIn, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    room = games.check_access(db, db.get(GameRoom, room_id), ctx.session)
    return games.room_view(db, games.act(db, room, ctx.guest, body.model_dump()), ctx.guest.id)


@router.get("/games/{slug}/leaderboard")
def game_leaderboard(slug: str, scope: str = "restaurant", ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    return {"data": games.leaderboard(db, ctx.restaurant_id, slug, ctx.session.table_id if scope == "table" else None)}
