from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (Bill, CartItem, MenuItem, Order, OrderItem, OrderStatusHistory, RestaurantTable,
                        SessionGuest, SessionTableAllocation, TableSession)
from app.models.base import utcnow
from app.services import cart as cart_svc
from app.services import events
from app.services.pricing import compute_totals, get_settings_row, price_line, q

TRANSITIONS = {
    "new": {"accepted", "cancelled"},
    "accepted": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"served"},
    "served": set(),
    "cancelled": set(),
}
ACTIVE = ("new", "accepted", "preparing", "ready")
# who may move an order into which status
ROLE_TARGETS = {
    "kitchen": {"accepted", "preparing", "ready"},
    "waiter": {"accepted", "served", "cancelled"},
    "super_admin": {"accepted", "preparing", "ready", "served", "cancelled"},
}


def order_view(db: Session, o: Order) -> dict:
    items = db.scalars(select(OrderItem).where(OrderItem.order_id == o.id).order_by(OrderItem.created_at)).all()
    table = db.get(RestaurantTable, o.table_id)
    sess = db.get(TableSession, o.session_id)
    host = db.get(SessionGuest, sess.host_guest_id) if sess and sess.host_guest_id else None
    table_numbers = db.scalars(
        select(RestaurantTable.number)
        .join(SessionTableAllocation, SessionTableAllocation.table_id == RestaurantTable.id)
        .where(SessionTableAllocation.session_id == o.session_id)
        .order_by(RestaurantTable.number)
    ).all()
    if not table_numbers and table:
        table_numbers = [table.number]
    return {
        "id": str(o.id), "order_number": o.order_number, "table_id": str(o.table_id), "table_number": table.number if table else None,
        "table_numbers": table_numbers,
        "session_id": str(o.session_id), "host_name": host.display_name if host else "Guest",
        "status": o.status, "subtotal": str(o.subtotal), "tax": str(o.tax_amount),
        "service_charge": str(o.service_charge), "discount": str(o.discount_amount), "total": str(o.total),
        "placed_at": o.created_at.isoformat(), "accepted_at": o.accepted_at.isoformat() if o.accepted_at else None,
        "estimated_ready_at": o.estimated_ready_at.isoformat() if o.estimated_ready_at else None,
        "assigned_to_user_id": str(o.assigned_to_user_id) if o.assigned_to_user_id else None, "cancel_reason": o.cancel_reason,
        "items": [{"id": str(i.id), "name": i.name, "variant_name": i.variant_name, "addons": i.addons or [], "quantity": i.quantity,
                   "unit_price": str(i.unit_price), "line_total": str(i.line_total), "instructions": i.instructions} for i in items],
    }


def place_order(db: Session, sess: TableSession, guest, idempotency_key: str | None, note: str | None = None) -> tuple[Order, bool]:
    if idempotency_key:
        prior = db.scalar(select(Order).where(Order.session_id == sess.id, Order.idempotency_key == idempotency_key))
        if prior:
            return prior, False
    # Lock the session row so concurrent "Place order" taps serialize.
    sess = db.scalar(select(TableSession).where(TableSession.id == sess.id).with_for_update())
    if sess.status not in ("active", "bill_requested"):
        raise AppError(409, "session_not_active", "Ordering isn't open for this table.")
    bill = db.scalar(select(Bill).where(Bill.session_id == sess.id))
    if bill and bill.status == "paid":
        raise AppError(409, "bill_paid", "This table's bill is already paid.")
    cart = cart_svc.get_or_create_cart(db, sess, lock=True)
    lines = db.scalars(select(CartItem).where(CartItem.cart_id == cart.id)).all()
    if not lines:
        raise AppError(400, "empty_cart", "Your cart is empty. Add something first.")

    priced, subtotal = [], Decimal("0")
    for ci in lines:
        item = db.scalar(select(MenuItem).where(MenuItem.id == ci.menu_item_id).with_for_update())
        _, variant, addons, unit, total = price_line(db, sess.restaurant_id, ci.menu_item_id, ci.variant_id, ci.addon_ids, ci.quantity)
        priced.append((ci, item, variant, addons, unit, total))
        subtotal += total
    # aggregate stock check (same dish may appear on several lines)
    need: dict = {}
    for ci, item, *_ in priced:
        need[item.id] = need.get(item.id, 0) + ci.quantity
    for ci, item, *_ in priced:
        if item.stock_quantity is not None and item.stock_quantity < need[item.id]:
            raise AppError(409, "item_unavailable", f"{item.name}: only {item.stock_quantity} left.", {"item_id": str(item.id)})
    for ci, item, *_ in priced:
        if item.stock_quantity is not None:
            item.stock_quantity -= ci.quantity
            if item.stock_quantity <= 0:
                item.is_available = False

    totals = compute_totals(subtotal, get_settings_row(db, sess.restaurant_id))
    table = db.scalar(select(RestaurantTable).where(RestaurantTable.id == sess.table_id).with_for_update())
    table.order_counter += 1
    number = f"T{table.number:02d}-{table.order_counter:03d}"
    order = Order(restaurant_id=sess.restaurant_id, table_id=table.id, session_id=sess.id, order_number=number, status="new",
                  subtotal=totals.subtotal, tax_amount=totals.tax, service_charge=totals.service_charge, discount_amount=totals.discount,
                  total=totals.total, idempotency_key=idempotency_key, placed_by_guest_id=guest.id)
    db.add(order)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        prior = db.scalar(select(Order).where(Order.session_id == sess.id, Order.idempotency_key == idempotency_key))
        if prior:
            return prior, False
        raise
    for ci, item, variant, addons, unit, total in priced:
        db.add(OrderItem(restaurant_id=sess.restaurant_id, order_id=order.id, menu_item_id=item.id, name=item.name,
                         variant_name=variant.name if variant else None, addons=[{"name": a.name, "price": str(a.price)} for a in addons],
                         unit_price=unit, quantity=ci.quantity, line_total=total, instructions=ci.instructions, prep_time_minutes=item.prep_time_minutes))
    db.add(OrderStatusHistory(restaurant_id=sess.restaurant_id, order_id=order.id, from_status=None, to_status="new"))
    for ci in lines:
        db.delete(ci)
    db.flush()
    cart.version += 1
    sess.last_activity_at = utcnow()
    view = order_view(db, order)
    events.audit(db, "order.placed", restaurant_id=sess.restaurant_id, actor_type="guest", actor_id=guest.id, entity="order", entity_id=order.id)
    table_labels = ", ".join(f"{number:02d}" for number in view["table_numbers"])
    events.staff(db, sess.restaurant_id, "order_placed", {"order": view}, title=f"New order {number}", body=f"Table(s) {table_labels}")
    events.session(db, sess.restaurant_id, sess.id, "order_placed", {"order": view}, title=f"Order {number} sent to the kitchen.")
    events.session(db, sess.restaurant_id, sess.id, "cart_updated", {"cart": cart_svc.cart_view(db, cart)})
    db.commit()
    return order, True


def change_status(db: Session, order: Order, to: str, role: str, user_id, reason: str | None = None) -> Order:
    order = db.scalar(select(Order).where(Order.id == order.id).with_for_update())
    if to not in ROLE_TARGETS.get(role, set()):
        raise AppError(403, "forbidden", "Your role can't set that status.")
    if to not in TRANSITIONS[order.status]:
        raise AppError(409, "bad_transition", f"An order that is {order.status} can't move to {to}.")
    frm, order.status = order.status, to
    now = utcnow()
    if to == "accepted":
        order.accepted_at = now
        prep = db.scalar(select(func.max(OrderItem.prep_time_minutes)).where(OrderItem.order_id == order.id)) or 15
        order.estimated_ready_at = now + timedelta(minutes=prep)
    if to == "ready":
        order.ready_at = now
    if to == "cancelled":
        order.cancel_reason = reason
        for oi in db.scalars(select(OrderItem).where(OrderItem.order_id == order.id)):  # restore tracked stock
            mi = db.get(MenuItem, oi.menu_item_id) if oi.menu_item_id else None
            if mi and mi.stock_quantity is not None:
                mi.stock_quantity += oi.quantity
    db.add(OrderStatusHistory(restaurant_id=order.restaurant_id, order_id=order.id, from_status=frm, to_status=to, changed_by_user_id=user_id))
    events.audit(db, f"order.{to}", restaurant_id=order.restaurant_id, actor_type="staff", actor_id=user_id, entity="order", entity_id=order.id)
    view = order_view(db, order)
    ev = f"order_{to}"
    copy = {"accepted": "Your order was accepted.", "preparing": "Your food is being prepared.", "ready": "Your food is ready.",
            "served": "Enjoy your meal!", "cancelled": "An order was cancelled."}[to]
    events.staff(db, order.restaurant_id, ev, {"order": view})
    events.session(db, order.restaurant_id, order.session_id, ev, {"order": view}, title=copy)
    db.commit()
    if to in ("served", "cancelled"):
        from app.services import billing

        billing.maybe_close_after_payment(db, order.session_id)
    return order
