"""Separate customer accounts, off-premise orders, and table reservations."""
import logging
import uuid
from datetime import timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import CustomerCtx, StaffCtx, client_ip, current_customer, tenant_staff
from app.core.config import get_settings
from app.core.ephemeral import store
from app.core.errors import AppError
from app.core.security import create_customer_token, hash_password, verify_password
from app.database.session import get_db
from app.models import (CustomerAccount, CustomerOrder, CustomerOrderItem, MenuItem, Restaurant, RestaurantReservation,
                        RestaurantTable, TableSession, OPEN_STATUSES)
from app.models.base import utcnow
from app.schemas.api import (CustomerLoginIn, CustomerOrderIn, CustomerOrderStatusIn, CustomerSignupIn,
                             ReservationIn, ReservationResponseIn, ReservationStatusIn)
from app.services import events
from app.services.online_orders import online_order_status
from app.services.pricing import compute_totals, get_settings_row, price_line, q
from app.services.reservations import reservation_from_token

log = logging.getLogger(__name__)
router = APIRouter(prefix="/customer", tags=["online customer"])
staff_router = APIRouter(prefix="/staff", tags=["customer service"])
RESERVATION_DURATION = timedelta(minutes=90)
ACTIVE_RESERVATIONS = ("booked", "restaurant_confirmed", "awaiting_confirmation", "confirmed", "checked_in")


def _restaurant(db: Session) -> Restaurant:
    restaurant = db.scalar(
        select(Restaurant).where(
            Restaurant.slug == get_settings().customer_restaurant_slug,
            Restaurant.deleted_at.is_(None),
            Restaurant.is_active.is_(True),
        )
    )
    if not restaurant:
        raise AppError(404, "restaurant_not_found", "Online ordering is not available for this restaurant.")
    return restaurant


def _customer_out(customer: CustomerAccount) -> dict:
    return {"id": str(customer.id), "email": customer.email, "full_name": customer.full_name, "phone": customer.phone}


def _auth_out(customer: CustomerAccount) -> dict:
    return {"access_token": create_customer_token(customer.id, customer.restaurant_id), "token_type": "bearer",
            "customer": _customer_out(customer)}


@router.get("/restaurant")
def customer_restaurant(db: Session = Depends(get_db)):
    r = _restaurant(db)
    settings = get_settings()
    order_settings = get_settings_row(db, r.id)
    return {"id": str(r.id), "name": r.name, "slug": r.slug, "tagline": r.tagline, "address": r.address,
            "currency": r.currency, "timezone": r.timezone,
            "online_order_status": online_order_status(r, order_settings),
            "reservation_reminders_enabled": bool(settings.smtp_host and settings.smtp_from_email)}


@router.post("/signup", status_code=201)
def customer_signup(body: CustomerSignupIn, request: Request, db: Session = Depends(get_db)):
    r = _restaurant(db)
    email = str(body.email).lower()
    ip = client_ip(request)
    if store.incr(f"customer-signup:{ip}", 900) > 10:
        raise AppError(429, "too_many_requests", "Too many account requests. Try again in 15 minutes.")
    if db.scalar(select(CustomerAccount.id).where(CustomerAccount.restaurant_id == r.id, CustomerAccount.email == email)):
        raise AppError(409, "customer_exists", "An account with that email already exists. Sign in instead.")
    customer = CustomerAccount(restaurant_id=r.id, email=email, full_name=body.full_name.strip(),
                               phone=body.phone, password_hash=hash_password(body.password))
    db.add(customer)
    db.commit()
    return _auth_out(customer)


@router.post("/login")
def customer_login(body: CustomerLoginIn, request: Request, db: Session = Depends(get_db)):
    r = _restaurant(db)
    email = str(body.email).lower()
    ip = client_ip(request)
    if store.incr(f"customer-login:{ip}:{email}", 900) > 10:
        raise AppError(429, "too_many_requests", "Too many sign-in attempts. Try again in 15 minutes.")
    customer = db.scalar(select(CustomerAccount).where(CustomerAccount.restaurant_id == r.id, CustomerAccount.email == email))
    if not customer or not customer.is_active or not verify_password(body.password, customer.password_hash):
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    customer.last_login_at = utcnow()
    db.commit()
    return _auth_out(customer)


@router.get("/me")
def customer_me(ctx: CustomerCtx = Depends(current_customer)):
    return _customer_out(ctx.customer)


def _order_view(db: Session, order: CustomerOrder) -> dict:
    items = db.scalars(select(CustomerOrderItem).where(CustomerOrderItem.order_id == order.id)
                       .order_by(CustomerOrderItem.created_at)).all()
    return {
        "id": str(order.id), "order_number": order.order_number, "fulfillment": order.fulfillment,
        "status": order.status, "customer_name": order.customer_name, "customer_email": order.customer_email,
        "customer_phone": order.customer_phone, "delivery_address": order.delivery_address, "note": order.note,
        "subtotal": str(order.subtotal), "tax": str(order.tax_amount), "service_charge": str(order.service_charge),
        "discount": str(order.discount_amount), "total": str(order.total), "created_at": order.created_at.isoformat(),
        "items": [{"id": str(i.id), "name": i.name, "variant_name": i.variant_name, "addons": i.addons or [],
                   "unit_price": str(i.unit_price), "quantity": i.quantity, "line_total": str(i.line_total),
                   "instructions": i.instructions} for i in items],
    }


@router.get("/orders")
def customer_orders(ctx: CustomerCtx = Depends(current_customer), db: Session = Depends(get_db)):
    rows = db.scalars(select(CustomerOrder).where(
        CustomerOrder.customer_id == ctx.customer.id,
        CustomerOrder.restaurant_id == ctx.restaurant_id,
    ).order_by(CustomerOrder.created_at.desc()).limit(100)).all()
    return {"data": [_order_view(db, order) for order in rows]}


@router.post("/orders", status_code=201)
def place_customer_order(body: CustomerOrderIn, ctx: CustomerCtx = Depends(current_customer),
                         idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=100),
                         db: Session = Depends(get_db)):
    if idempotency_key:
        existing = db.scalar(select(CustomerOrder).where(
            CustomerOrder.customer_id == ctx.customer.id,
            CustomerOrder.idempotency_key == idempotency_key,
        ))
        if existing:
            return _order_view(db, existing)
    restaurant = db.get(Restaurant, ctx.restaurant_id)
    order_settings = get_settings_row(db, ctx.restaurant_id)
    status = online_order_status(restaurant, order_settings)
    if not status["is_open"]:
        raise AppError(409, "online_orders_closed", status["message"], {"online_order_status": status})
    if body.fulfillment == "delivery" and not (body.delivery_address or "").strip():
        raise AppError(422, "address_required", "Enter a delivery address.")

    priced = []
    stock_needed: dict[uuid.UUID, int] = {}
    subtotal = Decimal("0")
    for line in body.items:
        db.scalar(select(MenuItem).where(MenuItem.id == line.menu_item_id).with_for_update())
        item, variant, addons, unit, line_total = price_line(
            db, ctx.restaurant_id, line.menu_item_id, line.variant_id, line.addon_ids, line.quantity,
        )
        priced.append((line, item, variant, addons, unit, line_total))
        stock_needed[item.id] = stock_needed.get(item.id, 0) + line.quantity
        subtotal += line_total
    stock_items = {item.id: item for _, item, *_ in priced}
    for item in stock_items.values():
        if item.stock_quantity is not None and item.stock_quantity < stock_needed[item.id]:
            raise AppError(409, "item_unavailable", f"{item.name}: only {item.stock_quantity} left.",
                           {"item_id": str(item.id)})
    for item in stock_items.values():
        if item.stock_quantity is not None:
            item.stock_quantity -= stock_needed[item.id]
            if item.stock_quantity <= 0:
                item.is_available = False

    totals = compute_totals(q(subtotal), get_settings_row(db, ctx.restaurant_id))
    order_id = uuid.uuid4()
    order_number = f"ON-{order_id.hex[:12].upper()}"
    order = CustomerOrder(
        id=order_id, restaurant_id=ctx.restaurant_id, customer_id=ctx.customer.id,
        order_number=order_number, idempotency_key=idempotency_key, fulfillment=body.fulfillment,
        status="new", customer_name=ctx.customer.full_name, customer_email=ctx.customer.email,
        customer_phone=body.phone, delivery_address=body.delivery_address.strip() if body.delivery_address else None,
        note=body.note, subtotal=totals.subtotal, tax_amount=totals.tax,
        service_charge=totals.service_charge, discount_amount=totals.discount, total=totals.total,
    )
    db.add(order)
    db.flush()
    ctx.customer.phone = body.phone
    for line, item, variant, addons, unit, line_total in priced:
        db.add(CustomerOrderItem(
            restaurant_id=ctx.restaurant_id, order_id=order.id, menu_item_id=item.id, name=item.name,
            variant_name=variant.name if variant else None,
            addons=[{"name": addon.name, "price": str(addon.price)} for addon in addons],
            unit_price=unit, quantity=line.quantity, line_total=line_total, instructions=line.instructions,
        ))
    view = _order_view(db, order)
    events.audit(db, "customer_order.placed", restaurant_id=ctx.restaurant_id, actor_type="customer",
                 actor_id=ctx.customer.id, entity="customer_order", entity_id=order.id)
    events.staff(db, ctx.restaurant_id, "customer_order_placed", {"order": view},
                 title=f"New {body.fulfillment} order {order_number}.", body=ctx.customer.full_name)
    db.commit()
    return view


@router.post("/orders/{order_id}/cancel")
def cancel_customer_order(order_id: uuid.UUID, ctx: CustomerCtx = Depends(current_customer), db: Session = Depends(get_db)):
    order = db.scalar(select(CustomerOrder).where(
        CustomerOrder.id == order_id,
        CustomerOrder.customer_id == ctx.customer.id,
        CustomerOrder.restaurant_id == ctx.restaurant_id,
    ).with_for_update())
    if not order:
        raise AppError(404, "order_not_found", "Order not found.")
    if order.status not in ("new", "accepted"):
        raise AppError(409, "too_late", "This order can no longer be cancelled online. Contact the restaurant.")
    order.status = "cancelled"
    for line in db.scalars(select(CustomerOrderItem).where(CustomerOrderItem.order_id == order.id)):
        item = db.get(MenuItem, line.menu_item_id) if line.menu_item_id else None
        if item and item.stock_quantity is not None:
            item.stock_quantity += line.quantity
    events.staff(
        db, order.restaurant_id, "customer_order_cancelled",
        {"order_id": str(order.id), "order_number": order.order_number, "fulfillment": order.fulfillment},
        title=f"Customer cancelled online order {order.order_number}.",
        body=f"{order.customer_name} cancelled the {order.fulfillment} order.",
    )
    db.commit()
    return _order_view(db, order)


def _reservation_view(reservation: RestaurantReservation, table_number: int | None = None) -> dict:
    return {
        "id": str(reservation.id), "customer_name": reservation.customer_name,
        "customer_email": reservation.customer_email, "customer_phone": reservation.customer_phone,
        "party_size": reservation.party_size, "table_number": table_number,
        "starts_at": reservation.starts_at.isoformat(), "ends_at": reservation.ends_at.isoformat(),
        "status": reservation.status, "note": reservation.note,
        "reminder_sent_at": reservation.reminder_sent_at.isoformat() if reservation.reminder_sent_at else None,
        "confirmed_at": reservation.confirmed_at.isoformat() if reservation.confirmed_at else None,
        "created_at": reservation.created_at.isoformat(),
    }


def _reservation_table(db: Session, restaurant_id: uuid.UUID, party_size: int, starts_at, ends_at):
    tables = db.scalars(
        select(RestaurantTable)
        .where(
            RestaurantTable.restaurant_id == restaurant_id,
            RestaurantTable.deleted_at.is_(None),
            RestaurantTable.is_active.is_(True),
            RestaurantTable.capacity >= party_size,
        )
        .order_by(RestaurantTable.capacity, RestaurantTable.number)
        .with_for_update()
    ).all()
    for table in tables:
        overlap = db.scalar(select(RestaurantReservation.id).where(
            RestaurantReservation.restaurant_id == restaurant_id,
            RestaurantReservation.table_id == table.id,
            RestaurantReservation.status.in_(ACTIVE_RESERVATIONS),
            RestaurantReservation.starts_at < ends_at,
            RestaurantReservation.ends_at > starts_at,
        ))
        if overlap:
            continue
        if starts_at < utcnow() + RESERVATION_DURATION and db.scalar(select(TableSession.id).where(
            TableSession.restaurant_id == restaurant_id,
            TableSession.table_id == table.id,
            TableSession.status.in_(OPEN_STATUSES),
        )):
            continue
        return table
    return None


@router.post("/reservations", status_code=201)
def create_reservation(body: ReservationIn, ctx: CustomerCtx = Depends(current_customer), db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from_email:
        raise AppError(503, "email_not_configured", "Reservation reminders are not configured yet. Please contact the restaurant.")
    restaurant = db.get(Restaurant, ctx.restaurant_id)
    starts_at = body.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=ZoneInfo(restaurant.timezone))
    starts_at = starts_at.astimezone(timezone.utc)
    now = utcnow()
    if starts_at < now + timedelta(minutes=30):
        raise AppError(400, "reservation_too_soon", "Reservations must be made at least 30 minutes ahead.")
    if starts_at > now + timedelta(days=60):
        raise AppError(400, "reservation_too_far", "Reservations can be made up to 60 days ahead.")
    ends_at = starts_at + RESERVATION_DURATION
    table = _reservation_table(db, ctx.restaurant_id, body.party_size, starts_at, ends_at)
    if not table:
        raise AppError(409, "no_table_available", "No table fits this party at that time. Choose another time or party size.")
    reservation = RestaurantReservation(
        restaurant_id=ctx.restaurant_id, customer_id=ctx.customer.id, table_id=table.id,
        customer_name=ctx.customer.full_name, customer_email=ctx.customer.email,
        customer_phone=body.phone, party_size=body.party_size, starts_at=starts_at, ends_at=ends_at,
        status="booked", note=body.note,
    )
    db.add(reservation)
    ctx.customer.phone = body.phone
    db.flush()
    events.staff(db, ctx.restaurant_id, "reservation_created", {"reservation": _reservation_view(reservation, table.number)},
                 title=f"New table reservation for {reservation.customer_name}.",
                 body=f"{reservation.party_size} guests · Table {table.number}.")
    db.commit()
    return _reservation_view(reservation, table.number)


@router.get("/reservations")
def customer_reservations(ctx: CustomerCtx = Depends(current_customer), db: Session = Depends(get_db)):
    rows = db.execute(
        select(RestaurantReservation, RestaurantTable.number)
        .join(RestaurantTable, RestaurantTable.id == RestaurantReservation.table_id)
        .where(RestaurantReservation.customer_id == ctx.customer.id,
               RestaurantReservation.restaurant_id == ctx.restaurant_id)
        .order_by(RestaurantReservation.starts_at.desc())
        .limit(100)
    ).all()
    return {"data": [_reservation_view(reservation, number) for reservation, number in rows]}


@router.post("/reservations/respond")
def respond_to_reservation(body: ReservationResponseIn, db: Session = Depends(get_db)):
    reservation = reservation_from_token(db, body.token)
    if not reservation:
        raise AppError(404, "reservation_not_found", "This reservation link is invalid.")
    reservation = db.scalar(select(RestaurantReservation).where(
        RestaurantReservation.id == reservation.id,
    ).with_for_update())
    if reservation.status != "awaiting_confirmation" or reservation.starts_at <= utcnow():
        raise AppError(409, "reservation_response_closed", "This reservation can no longer be confirmed or cancelled online.")
    if body.action == "confirm":
        reservation.status = "confirmed"
        reservation.confirmed_at = utcnow()
    else:
        reservation.status = "cancelled"
    events.staff(db, reservation.restaurant_id, f"reservation_{reservation.status}",
                 {"reservation_id": str(reservation.id)},
                 title=f"Reservation for {reservation.customer_name} was {reservation.status.replace('_', ' ')}.")
    db.commit()
    return {"status": reservation.status}


@router.post("/reservations/{reservation_id}/cancel")
def cancel_customer_reservation(reservation_id: uuid.UUID, ctx: CustomerCtx = Depends(current_customer),
                                db: Session = Depends(get_db)):
    reservation = db.scalar(select(RestaurantReservation).where(
        RestaurantReservation.id == reservation_id,
        RestaurantReservation.customer_id == ctx.customer.id,
        RestaurantReservation.restaurant_id == ctx.restaurant_id,
    ).with_for_update())
    if not reservation:
        raise AppError(404, "reservation_not_found", "Reservation not found.")
    if reservation.status not in ("booked", "restaurant_confirmed", "awaiting_confirmation", "confirmed"):
        raise AppError(409, "reservation_closed", "This reservation can no longer be cancelled online.")
    reservation.status = "cancelled"
    events.staff(db, reservation.restaurant_id, "reservation_cancelled",
                 {"reservation_id": str(reservation.id)},
                 title=f"Reservation for {reservation.customer_name} was cancelled.")
    db.commit()
    return {"status": reservation.status}


@staff_router.get("/customer-orders")
def staff_customer_orders(ctx: StaffCtx = Depends(tenant_staff("owner", "manager")), db: Session = Depends(get_db)):
    rows = db.scalars(select(CustomerOrder).where(
        CustomerOrder.restaurant_id == ctx.restaurant_id,
    ).order_by(CustomerOrder.created_at.desc()).limit(200)).all()
    return {"data": [_order_view(db, order) for order in rows]}


@staff_router.get("/kitchen/online-orders")
def kitchen_online_orders(ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "kitchen")), db: Session = Depends(get_db)):
    rows = db.scalars(select(CustomerOrder).where(
        CustomerOrder.restaurant_id == ctx.restaurant_id,
        CustomerOrder.status.in_(("new", "accepted", "preparing")),
    ).order_by(CustomerOrder.created_at)).all()
    fields = ("id", "order_number", "fulfillment", "status", "customer_name", "note", "created_at", "items")
    return {"data": [{key: value for key, value in _order_view(db, order).items() if key in fields} for order in rows]}


@staff_router.patch("/kitchen/online-orders/{order_id}")
def update_kitchen_online_order(order_id: uuid.UUID, body: CustomerOrderStatusIn,
                                ctx: StaffCtx = Depends(tenant_staff("kitchen")), db: Session = Depends(get_db)):
    order = db.scalar(select(CustomerOrder).where(
        CustomerOrder.id == order_id,
        CustomerOrder.restaurant_id == ctx.restaurant_id,
    ).with_for_update())
    if not order:
        raise AppError(404, "order_not_found", "Online order not found.")
    allowed = {
        "new": {"accepted"},
        "accepted": {"preparing"},
        "preparing": {"ready"} if order.fulfillment == "pickup" else {"out_for_delivery"},
    }
    if body.status not in allowed.get(order.status, set()):
        raise AppError(409, "bad_transition", f"An online order that is {order.status} cannot move to {body.status}.")
    order.status = body.status
    view = _order_view(db, order)
    events.staff(
        db, order.restaurant_id, "customer_order_updated", {"order": view},
        title=f"Online order {order.order_number}: {body.status.replace('_', ' ')}.",
    )
    db.commit()
    return view


@staff_router.patch("/customer-orders/{order_id}")
def update_customer_order(order_id: uuid.UUID, body: CustomerOrderStatusIn,
                          ctx: StaffCtx = Depends(tenant_staff("manager")), db: Session = Depends(get_db)):
    order = db.scalar(select(CustomerOrder).where(
        CustomerOrder.id == order_id, CustomerOrder.restaurant_id == ctx.restaurant_id,
    ).with_for_update())
    if not order:
        raise AppError(404, "order_not_found", "Customer order not found.")
    allowed = {
        "new": {"accepted", "cancelled"},
        "accepted": {"preparing", "cancelled"},
        "preparing": {"ready", "out_for_delivery", "cancelled"},
        "ready": {"completed"},
        "out_for_delivery": {"completed"},
    }
    if body.status not in allowed.get(order.status, set()):
        raise AppError(409, "bad_transition", f"An order that is {order.status} cannot move to {body.status}.")
    if body.status == "ready" and order.fulfillment != "pickup":
        raise AppError(409, "bad_transition", "Only pickup orders can be marked ready.")
    if body.status == "out_for_delivery" and order.fulfillment != "delivery":
        raise AppError(409, "bad_transition", "Only delivery orders can be sent out.")
    if body.status == "cancelled":
        for line in db.scalars(select(CustomerOrderItem).where(CustomerOrderItem.order_id == order.id)):
            item = db.get(MenuItem, line.menu_item_id) if line.menu_item_id else None
            if item and item.stock_quantity is not None:
                item.stock_quantity += line.quantity
    order.status = body.status
    view = _order_view(db, order)
    event = "customer_order_cancelled" if body.status == "cancelled" else "customer_order_updated"
    events.staff(db, order.restaurant_id, event, {"order": view},
                 title=f"Online order {order.order_number}: {body.status.replace('_', ' ')}.")
    db.commit()
    return view


@staff_router.get("/reservations")
def staff_reservations(ctx: StaffCtx = Depends(tenant_staff("owner", "manager")), db: Session = Depends(get_db)):
    rows = db.execute(
        select(RestaurantReservation, RestaurantTable.number)
        .join(RestaurantTable, RestaurantTable.id == RestaurantReservation.table_id)
        .where(RestaurantReservation.restaurant_id == ctx.restaurant_id)
        .order_by(RestaurantReservation.starts_at.desc())
        .limit(300)
    ).all()
    return {"data": [_reservation_view(reservation, number) for reservation, number in rows]}


@staff_router.patch("/reservations/{reservation_id}")
def update_reservation(reservation_id: uuid.UUID, body: ReservationStatusIn,
                       ctx: StaffCtx = Depends(tenant_staff("manager")), db: Session = Depends(get_db)):
    reservation = db.scalar(select(RestaurantReservation).where(
        RestaurantReservation.id == reservation_id,
        RestaurantReservation.restaurant_id == ctx.restaurant_id,
    ).with_for_update())
    if not reservation:
        raise AppError(404, "reservation_not_found", "Reservation not found.")
    allowed = {
        "booked": {"restaurant_confirmed", "cancelled", "no_show"},
        "restaurant_confirmed": {"cancelled", "no_show"},
        "awaiting_confirmation": {"confirmed", "cancelled", "no_show"},
        "confirmed": {"checked_in", "cancelled", "no_show"},
        "checked_in": {"completed", "no_show"},
    }
    if body.status not in allowed.get(reservation.status, set()):
        raise AppError(409, "bad_transition", f"A reservation that is {reservation.status} cannot move to {body.status}.")
    if body.status == "no_show" and reservation.starts_at > utcnow():
        raise AppError(409, "reservation_not_due", "A reservation can only be released as a no-show at its booked time.")
    reservation.status = body.status
    table_number = db.scalar(select(RestaurantTable.number).where(RestaurantTable.id == reservation.table_id))
    events.staff(db, reservation.restaurant_id, f"reservation_{body.status}",
                 {"reservation": _reservation_view(reservation, table_number)},
                 title=f"Reservation for {reservation.customer_name}: {body.status.replace('_', ' ')}.")
    db.commit()
    return _reservation_view(reservation, table_number)
