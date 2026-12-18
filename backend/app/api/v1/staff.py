import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import StaffCtx, tenant_staff
from app.core.errors import AppError
from app.database.session import get_db
from app.models import (Bill, MenuItem, Notification, Order, OrderItem, RestaurantTable, ServiceRequest, SessionGuest, TableSession, OPEN_STATUSES, Payment)
from app.services import billing, orders as order_svc
from app.services.cart import cart_view, get_or_create_cart

router = APIRouter(prefix="/staff", tags=["staff"])
ANY = ("owner", "manager", "waiter", "kitchen")


def floor_status(db: Session, sess: TableSession | None) -> str:
    if not sess:
        return "available"
    if sess.status == "pending":
        return "activation_requested"
    if db.scalar(select(func.count()).select_from(ServiceRequest).where(ServiceRequest.session_id == sess.id, ServiceRequest.status != "resolved")):
        return "service_requested"
    bill = db.scalar(select(Bill).where(Bill.session_id == sess.id))
    if sess.status == "bill_requested":
        pending_pay = db.scalar(select(func.count()).select_from(Payment).where(Payment.session_id == sess.id, Payment.status == "created"))
        return "payment_pending" if pending_pay else "bill_requested"
    statuses = set(db.scalars(select(Order.status).where(Order.session_id == sess.id, Order.status.in_(order_svc.ACTIVE))))
    for st, label in (("ready", "food_ready"), ("new", "new_order"), ("preparing", "food_preparing"), ("accepted", "food_preparing")):
        if st in statuses:
            return label
    has_orders = db.scalar(select(func.count()).select_from(Order).where(Order.session_id == sess.id))
    return "occupied" if has_orders else "active_session"


@router.get("/floor")
def floor(ctx: StaffCtx = Depends(tenant_staff(*ANY)), db: Session = Depends(get_db)):
    tables = db.scalars(select(RestaurantTable).where(RestaurantTable.restaurant_id == ctx.restaurant_id, RestaurantTable.deleted_at.is_(None), RestaurantTable.is_active.is_(True)).order_by(RestaurantTable.number)).all()
    sessions = {s.table_id: s for s in db.scalars(select(TableSession).where(TableSession.restaurant_id == ctx.restaurant_id, TableSession.status.in_(OPEN_STATUSES)))}
    out = []
    for t in tables:
        s = sessions.get(t.id)
        bill = db.scalar(select(Bill).where(Bill.session_id == s.id)) if s else None
        out.append({"id": str(t.id), "number": t.number, "label": t.label, "capacity": t.capacity, "status": floor_status(db, s), "session_id": str(s.id) if s else None,
                    "session_status": s.status if s else None, "since": (s.activated_at or s.created_at).isoformat() if s else None,
                    "guests": db.scalar(select(func.count()).select_from(SessionGuest).where(SessionGuest.session_id == s.id, SessionGuest.removed_at.is_(None))) if s else 0,
                    "total": str(bill.total) if bill else None})
    return {"data": out}


@router.get("/tables/{table_id}")
def table_detail(table_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff(*ANY)), db: Session = Depends(get_db)):
    t = db.get(RestaurantTable, table_id)
    if not t or t.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Table not found.")
    s = db.scalar(select(TableSession).where(TableSession.table_id == t.id, TableSession.status.in_(OPEN_STATUSES)))
    base = {"table": {"id": str(t.id), "number": t.number, "label": t.label, "capacity": t.capacity}, "status": floor_status(db, s), "session": None}
    if not s:
        return base
    guests = db.scalars(select(SessionGuest).where(SessionGuest.session_id == s.id, SessionGuest.removed_at.is_(None))).all()
    orders = db.scalars(select(Order).where(Order.session_id == s.id).order_by(Order.created_at.desc())).all()
    bill = db.scalar(select(Bill).where(Bill.session_id == s.id))
    reqs = db.scalars(select(ServiceRequest).where(ServiceRequest.session_id == s.id, ServiceRequest.status != "resolved")).all()
    started = s.activated_at or s.created_at
    base["session"] = {"id": str(s.id), "status": s.status, "started_at": started.isoformat(), "duration_minutes": int((datetime.now(timezone.utc) - started).total_seconds() // 60),
                       "guests": [{"id": str(g.id), "name": g.display_name, "role": g.role} for g in guests],
                       "cart": cart_view(db, get_or_create_cart(db, s)), "orders": [order_svc.order_view(db, o) for o in orders],
                       "bill": billing.bill_view(db, bill) if bill else None,
                       "service_requests": [{"id": str(r.id), "type": r.type, "note": r.note, "status": r.status, "created_at": r.created_at.isoformat()} for r in reqs]}
    return base


@router.get("/sessions")
def list_sessions(ctx: StaffCtx = Depends(tenant_staff(*ANY)), db: Session = Depends(get_db), status: str | None = None):
    stmt = select(TableSession, RestaurantTable.number).join(RestaurantTable, RestaurantTable.id == TableSession.table_id).where(TableSession.restaurant_id == ctx.restaurant_id)
    stmt = stmt.where(TableSession.status == status) if status else stmt.where(TableSession.status.in_(OPEN_STATUSES))
    return {"data": [{"id": str(s.id), "table_id": str(s.table_id), "table_number": n, "status": s.status, "created_at": s.created_at.isoformat(), "activated_at": s.activated_at.isoformat() if s.activated_at else None}
                     for s, n in db.execute(stmt.order_by(TableSession.created_at.desc()).limit(200))]}


@router.get("/orders")
def list_orders(ctx: StaffCtx = Depends(tenant_staff(*ANY)), db: Session = Depends(get_db), status: str | None = None, active_only: bool = False,
                q: str | None = None, date_from: datetime | None = None, date_to: datetime | None = None, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200)):
    stmt = select(Order).where(Order.restaurant_id == ctx.restaurant_id)
    if status:
        stmt = stmt.where(Order.status == status)
    if active_only:
        stmt = stmt.where(Order.status.in_(order_svc.ACTIVE))
    if q:
        stmt = stmt.where(Order.order_number.ilike(f"%{q}%"))
    if date_from:
        stmt = stmt.where(Order.created_at >= date_from)
    if date_to:
        stmt = stmt.where(Order.created_at <= date_to)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(Order.created_at.desc() if not active_only else Order.created_at).offset((page - 1) * page_size).limit(page_size)).all()
    return {"data": [order_svc.order_view(db, o) for o in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/billing")
def billing_list(ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "waiter")), db: Session = Depends(get_db)):
    rows = db.execute(select(Bill, RestaurantTable.number).join(RestaurantTable, RestaurantTable.id == Bill.table_id).join(TableSession, TableSession.id == Bill.session_id)
                      .where(Bill.restaurant_id == ctx.restaurant_id, TableSession.status.in_(("bill_requested", "active"))).order_by(Bill.updated_at.desc())).all()
    return {"data": [billing.bill_view(db, b) for b, _ in rows]}


@router.get("/notifications")
def notifications(ctx: StaffCtx = Depends(tenant_staff(*ANY)), db: Session = Depends(get_db), limit: int = Query(30, le=100)):
    rows = db.scalars(select(Notification).where(Notification.restaurant_id == ctx.restaurant_id, Notification.audience == "staff").order_by(Notification.created_at.desc()).limit(limit)).all()
    return {"data": [{"id": str(n.id), "type": n.type, "title": n.title, "body": n.body, "payload": n.payload, "created_at": n.created_at.isoformat()} for n in rows]}


@router.get("/inventory")
def inventory(ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "kitchen")), db: Session = Depends(get_db)):
    rows = db.scalars(select(MenuItem).where(MenuItem.restaurant_id == ctx.restaurant_id, MenuItem.deleted_at.is_(None)).order_by(MenuItem.name)).all()
    return {"data": [{"id": str(i.id), "name": i.name, "stock_quantity": i.stock_quantity, "is_available": i.is_available,
                      "low": i.stock_quantity is not None and i.low_stock_threshold is not None and i.stock_quantity <= i.low_stock_threshold} for i in rows]}


@router.get("/payments")
def payments_list(ctx: StaffCtx = Depends(tenant_staff("owner", "manager")), db: Session = Depends(get_db), status: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200)):
    from app.models import Refund

    stmt = select(Payment, RestaurantTable.number).join(TableSession, TableSession.id == Payment.session_id).join(RestaurantTable, RestaurantTable.id == TableSession.table_id).where(Payment.restaurant_id == ctx.restaurant_id)
    if status:
        stmt = stmt.where(Payment.status == status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(stmt.order_by(Payment.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    out = []
    for p, n in rows:
        refunded = sum((r.amount for r in db.scalars(select(Refund).where(Refund.payment_id == p.id, Refund.status != "failed"))), 0)
        out.append({"id": str(p.id), "table_number": n, "provider": p.provider, "method": p.method, "amount": str(p.amount), "refunded": str(refunded), "status": p.status,
                    "razorpay_payment_id": p.razorpay_payment_id, "created_at": p.created_at.isoformat(), "captured_at": p.captured_at.isoformat() if p.captured_at else None, "failure_reason": p.failure_reason})
    return {"data": out, "total": total, "page": page, "page_size": page_size}
