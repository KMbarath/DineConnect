"""All numbers are computed from real rows. Aggregation is done in Python for DB portability; fine for pilot volumes,
move to SQL date_trunc / materialized views when order volume grows."""
import csv
import io
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import StaffCtx, tenant_staff
from app.database.session import get_db
from app.models import MenuItem, Order, OrderItem, Payment, Restaurant, RestaurantTable, TableSession

router = APIRouter(prefix="/analytics", tags=["analytics"])
DEP = tenant_staff("owner", "manager")


def _range(db, ctx, start: date | None, end: date | None):
    tz = ZoneInfo(db.get(Restaurant, ctx.restaurant_id).timezone)
    end = end or datetime.now(tz).date()
    start = start or end - timedelta(days=29)
    return tz, start, end, datetime.combine(start, time.min, tz).astimezone(timezone.utc), datetime.combine(end + timedelta(days=1), time.min, tz).astimezone(timezone.utc)


def _orders(db, ctx, lo, hi):
    return db.scalars(select(Order).where(Order.restaurant_id == ctx.restaurant_id, Order.created_at >= lo, Order.created_at < hi)).all()


def _payments(db, ctx, lo, hi):
    return db.scalars(select(Payment).where(Payment.restaurant_id == ctx.restaurant_id, Payment.status.in_(("captured", "partially_refunded")), Payment.captured_at >= lo, Payment.captured_at < hi)).all()


@router.get("/overview")
def overview(start: date | None = None, end: date | None = None, ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    orders = _orders(db, ctx, lo, hi)
    valid = [o for o in orders if o.status != "cancelled"]
    pays = _payments(db, ctx, lo, hi)
    revenue = sum((p.amount for p in pays), Decimal("0"))
    by_method = defaultdict(lambda: Decimal("0"))
    for p in pays:
        by_method[p.method or p.provider] += p.amount
    prep = [(o.ready_at - o.accepted_at).total_seconds() / 60 for o in valid if o.ready_at and o.accepted_at]
    sessions = db.scalars(select(TableSession).where(TableSession.restaurant_id == ctx.restaurant_id, TableSession.created_at >= lo, TableSession.created_at < hi, TableSession.status.in_(("closed", "expired")), TableSession.activated_at.is_not(None))).all()
    return {"range": {"start": s.isoformat(), "end": e.isoformat()}, "revenue": str(revenue), "total_orders": len(valid), "cancelled_orders": len(orders) - len(valid),
            "average_order_value": str((sum((o.total for o in valid), Decimal("0")) / len(valid)).quantize(Decimal("0.01"))) if valid else "0.00",
            "avg_prep_minutes": round(sum(prep) / len(prep), 1) if prep else None, "sessions": len(sessions),
            "avg_session_minutes": round(sum((x.closed_at - x.activated_at).total_seconds() for x in sessions if x.closed_at) / 60 / len(sessions), 1) if sessions else None,
            "payment_methods": [{"method": k, "amount": str(v)} for k, v in sorted(by_method.items(), key=lambda kv: -kv[1])]}


@router.get("/sales")
def sales(start: date | None = None, end: date | None = None, interval: str = Query("day", pattern="^(day|week|month)$"), ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    buckets = defaultdict(lambda: [Decimal("0"), 0])
    for p in _payments(db, ctx, lo, hi):
        d = p.captured_at.astimezone(tz).date()
        key = d if interval == "day" else (d - timedelta(days=d.weekday()) if interval == "week" else d.replace(day=1))
        buckets[key][0] += p.amount
        buckets[key][1] += 1
    return {"interval": interval, "data": [{"period": k.isoformat(), "revenue": str(v[0]), "payments": v[1]} for k, v in sorted(buckets.items())]}


@router.get("/orders")
def order_stats(start: date | None = None, end: date | None = None, ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    orders = _orders(db, ctx, lo, hi)
    by_status, by_hour = defaultdict(int), defaultdict(int)
    for o in orders:
        by_status[o.status] += 1
        if o.status != "cancelled":
            by_hour[o.created_at.astimezone(tz).hour] += 1
    return {"by_status": dict(by_status), "peak_hours": [{"hour": h, "orders": by_hour.get(h, 0)} for h in range(24)]}


@router.get("/popular-items")
def popular(start: date | None = None, end: date | None = None, limit: int = Query(10, le=50), ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    rows = db.execute(select(OrderItem.menu_item_id, OrderItem.name, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total)).join(Order, Order.id == OrderItem.order_id)
                      .where(Order.restaurant_id == ctx.restaurant_id, Order.status != "cancelled", Order.created_at >= lo, Order.created_at < hi).group_by(OrderItem.menu_item_id, OrderItem.name)).all()
    sold = {r[0]: (r[1], int(r[2]), r[3]) for r in rows}
    ranked = sorted(sold.values(), key=lambda x: -x[1])
    zero = [(i.name, 0, Decimal("0")) for i in db.scalars(select(MenuItem).where(MenuItem.restaurant_id == ctx.restaurant_id, MenuItem.deleted_at.is_(None))) if i.id not in sold]
    least = sorted(ranked, key=lambda x: x[1])[:limit]
    least = (zero + least)[:limit]
    fmt = lambda t: [{"name": n, "quantity": q, "revenue": str(r)} for n, q, r in t]  # noqa: E731
    return {"most": fmt(ranked[:limit]), "least": fmt(least)}


@router.get("/table-performance")
def table_perf(start: date | None = None, end: date | None = None, ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    tables = db.scalars(select(RestaurantTable).where(RestaurantTable.restaurant_id == ctx.restaurant_id, RestaurantTable.deleted_at.is_(None)).order_by(RestaurantTable.number)).all()
    out = []
    days = max(1, (e - s).days + 1)
    for t in tables:
        sess = db.scalars(select(TableSession).where(TableSession.table_id == t.id, TableSession.created_at >= lo, TableSession.created_at < hi, TableSession.activated_at.is_not(None))).all()
        occupied = sum(((x.closed_at or datetime.now(timezone.utc)) - x.activated_at).total_seconds() for x in sess) / 3600
        rev = db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)).join(TableSession, TableSession.id == Payment.session_id).where(TableSession.table_id == t.id, Payment.status.in_(("captured", "partially_refunded")), Payment.captured_at >= lo, Payment.captured_at < hi))
        out.append({"table_number": t.number, "sessions": len(sess), "occupied_hours": round(occupied, 1), "revenue": str(rev or 0), "utilization_pct": round(min(100, occupied / (days * 12) * 100), 1)})  # vs a 12h service day
    return {"data": out}


@router.get("/export")
def export(kind: str = Query("sales", pattern="^(sales|orders)$"), start: date | None = None, end: date | None = None, ctx: StaffCtx = Depends(DEP), db: Session = Depends(get_db)):
    tz, s, e, lo, hi = _range(db, ctx, start, end)
    buf = io.StringIO()
    w = csv.writer(buf)
    if kind == "sales":
        w.writerow(["captured_at", "method", "amount", "currency", "status"])
        for p in _payments(db, ctx, lo, hi):
            w.writerow([p.captured_at.astimezone(tz).isoformat(), p.method or p.provider, p.amount, p.currency, p.status])
    else:
        w.writerow(["placed_at", "order_number", "status", "subtotal", "tax", "service_charge", "discount", "total"])
        for o in _orders(db, ctx, lo, hi):
            w.writerow([o.created_at.astimezone(tz).isoformat(), o.order_number, o.status, o.subtotal, o.tax_amount, o.service_charge, o.discount_amount, o.total])
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{kind}-{s}-{e}.csv"'})
