import hashlib
import hmac
import uuid
from decimal import Decimal

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import (Bill, BillItem, Order, OrderItem, Payment, PaymentWebhookEvent, Refund,
                        RestaurantTable, TableSession)
from app.models.base import utcnow
from app.services import events, sessions as sess_svc
from app.services.orders import ACTIVE
from app.services.pricing import q


def rzp_client():  # separated so tests can patch it
    import razorpay

    s = get_settings()
    return razorpay.Client(auth=(s.razorpay_key_id, s.razorpay_key_secret))


def refresh_bill(db: Session, sess: TableSession) -> Bill:
    bill = db.scalar(select(Bill).where(Bill.session_id == sess.id).with_for_update())
    if bill and bill.status == "paid":
        return bill
    orders = db.scalars(select(Order).where(Order.session_id == sess.id, Order.status != "cancelled").order_by(Order.created_at)).all()
    if not orders:
        raise AppError(400, "no_orders", "There's nothing to bill yet. Place an order first.")
    if not bill:
        bill = Bill(restaurant_id=sess.restaurant_id, session_id=sess.id, table_id=sess.table_id)
        db.add(bill)
        db.flush()
    db.execute(delete(BillItem).where(BillItem.bill_id == bill.id))
    for o in orders:
        for oi in db.scalars(select(OrderItem).where(OrderItem.order_id == o.id)):
            label = oi.name + (f" ({oi.variant_name})" if oi.variant_name else "")
            if oi.addons:
                label += " + " + ", ".join(a["name"] for a in oi.addons)
            db.add(BillItem(restaurant_id=sess.restaurant_id, bill_id=bill.id, order_id=o.id, order_number=o.order_number,
                            name=label, quantity=oi.quantity, unit_price=oi.unit_price, line_total=oi.line_total))
    bill.subtotal = q(sum((o.subtotal for o in orders), Decimal("0")))
    bill.discount_amount = q(sum((o.discount_amount for o in orders), Decimal("0")))
    bill.service_charge = q(sum((o.service_charge for o in orders), Decimal("0")))
    bill.tax_amount = q(sum((o.tax_amount for o in orders), Decimal("0")))
    bill.total = q(sum((o.total for o in orders), Decimal("0")))
    db.flush()
    return bill


def bill_view(db: Session, bill: Bill) -> dict:
    items = db.scalars(select(BillItem).where(BillItem.bill_id == bill.id).order_by(BillItem.order_number)).all()
    table = db.get(RestaurantTable, bill.table_id)
    sess = db.get(TableSession, bill.session_id)
    table_numbers = [row["number"] for row in sess_svc.assigned_tables(db, sess)] if sess else []
    if not table_numbers and table:
        table_numbers = [table.number]
    from app.models import Restaurant

    r = db.get(Restaurant, bill.restaurant_id)
    return {"id": str(bill.id), "session_id": str(bill.session_id), "status": bill.status, "restaurant_name": r.name, "currency": r.currency,
            "table_number": table.number, "table_numbers": table_numbers,
            "subtotal": str(bill.subtotal), "discount": str(bill.discount_amount), "service_charge": str(bill.service_charge),
            "tax": str(bill.tax_amount), "total": str(bill.total), "amount_paid": str(bill.amount_paid), "amount_due": str(q(bill.total - bill.amount_paid)),
            "receipt_number": bill.receipt_number,
            "orders": sorted({i.order_number for i in items}),
            "items": [{"order_number": i.order_number, "name": i.name, "quantity": i.quantity, "unit_price": str(i.unit_price), "line_total": str(i.line_total)} for i in items]}


def request_bill(db: Session, sess: TableSession, actor_guest_id=None) -> Bill:
    sess = db.scalar(select(TableSession).where(TableSession.id == sess.id).with_for_update())
    if sess.status not in ("active", "bill_requested"):
        raise AppError(409, "session_not_active", "This table isn't open for billing.")
    bill = refresh_bill(db, sess)
    first = sess.status != "bill_requested"
    if bill.status != "paid":
        sess.status = "bill_requested"
    sess.last_activity_at = utcnow()
    table = db.get(RestaurantTable, sess.table_id)
    if first:
        events.staff(db, sess.restaurant_id, "bill_requested", {"session_id": str(sess.id), "table_id": str(sess.table_id), "table_number": table.number, "total": str(bill.total)},
                     title=f"Table {table.number:02d} requested the bill.", body=f"Total {bill.total}")
    events.session(db, sess.restaurant_id, sess.id, "bill_requested", {"bill": bill_view(db, bill)})
    db.commit()
    return bill


# ---------------- payments ----------------
def create_online_payment(db: Session, sess: TableSession) -> tuple[Payment, dict]:
    cfg = get_settings()
    if not cfg.razorpay_enabled:
        raise AppError(503, "payments_unavailable", "Online payments aren't set up yet. Please pay your waiter or manager.")
    sess = db.scalar(select(TableSession).where(TableSession.id == sess.id).with_for_update())
    bill = refresh_bill(db, sess)
    due = q(bill.total - bill.amount_paid)
    if bill.status == "paid" or due <= 0:
        raise AppError(409, "already_paid", "This bill is already paid.")
    pay = db.scalar(select(Payment).where(Payment.bill_id == bill.id, Payment.status == "created", Payment.amount == due, Payment.provider == "razorpay", Payment.razorpay_order_id.is_not(None)))
    if not pay:
        pay = Payment(restaurant_id=sess.restaurant_id, bill_id=bill.id, session_id=sess.id, provider="razorpay", amount=due, currency="INR", status="created")
        db.add(pay)
        db.flush()
        try:
            order = rzp_client().order.create({"amount": int(due * 100), "currency": pay.currency, "receipt": str(pay.id)[:40],
                                               "notes": {"payment_id": str(pay.id), "session_id": str(sess.id), "restaurant_id": str(sess.restaurant_id)}})
        except Exception as e:
            db.rollback()
            events.audit(db, "payment.provider_error", restaurant_id=sess.restaurant_id, actor_type="system", meta={"error": str(e)[:200]})
            db.commit()
            raise AppError(502, "provider_error", "We couldn't start the payment. Please try again in a moment.")
        pay.razorpay_order_id = order["id"]
    if sess.status == "active":
        sess.status = "bill_requested"
    db.commit()
    return pay, {"key_id": cfg.razorpay_key_id, "razorpay_order_id": pay.razorpay_order_id, "amount": int(pay.amount * 100), "currency": pay.currency, "payment_id": str(pay.id)}


def verify_signature(order_id: str, payment_id: str, signature: str) -> bool:
    secret = get_settings().razorpay_key_secret.encode()
    expected = hmac.new(secret, f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def settle(db: Session, payment_id: uuid.UUID, rzp_payment_id: str | None, method: str | None = None, recorded_by=None) -> Payment:
    """Idempotent: safe to call from verify, webhook, or staff cash entry, in any order, any number of times."""
    pay = db.scalar(select(Payment).where(Payment.id == payment_id).with_for_update())
    if pay.status == "captured":
        return pay
    bill = db.scalar(select(Bill).where(Bill.id == pay.bill_id).with_for_update())
    pay.status = "captured"
    pay.captured_at = utcnow()
    pay.failure_reason = None
    if rzp_payment_id:
        pay.razorpay_payment_id = rzp_payment_id
    if method:
        pay.method = method
    pay.recorded_by_user_id = recorded_by
    bill.amount_paid = q(bill.amount_paid + pay.amount)
    sess = db.get(TableSession, pay.session_id)
    table = db.get(RestaurantTable, sess.table_id)
    fully = bill.amount_paid >= bill.total
    if fully:
        bill.status = "paid"
        bill.receipt_number = f"RCT-{utcnow():%Y%m%d}-T{table.number:02d}-{str(bill.id)[:6].upper()}"
    events.audit(db, "payment.captured", restaurant_id=pay.restaurant_id, entity="payment", entity_id=pay.id, meta={"amount": str(pay.amount), "method": pay.method})
    data = {"payment_id": str(pay.id), "amount": str(pay.amount), "fully_paid": fully, "receipt_number": bill.receipt_number, "table_number": table.number}
    events.staff(db, pay.restaurant_id, "payment_completed", data, title=f"Payment received · Table {table.number:02d}", body=f"{pay.amount} via {pay.method or pay.provider}")
    events.session(db, pay.restaurant_id, pay.session_id, "payment_completed", data, title="Payment successful. Thank you!")
    db.commit()
    maybe_close_after_payment(db, pay.session_id)
    return pay


def maybe_close_after_payment(db: Session, session_id):
    """Closing rule: bill fully paid AND no order still in the kitchen/floor pipeline."""
    sess = db.scalar(select(TableSession).where(TableSession.id == session_id).with_for_update())
    if not sess or sess.status in ("closed", "expired", "rejected"):
        return
    bill = db.scalar(select(Bill).where(Bill.session_id == sess.id))
    if not bill or bill.status != "paid":
        return
    pending = db.scalar(select(func.count()).select_from(Order).where(Order.session_id == sess.id, Order.status.in_(ACTIVE)))
    if pending:
        table = db.get(RestaurantTable, sess.table_id)
        events.staff(db, sess.restaurant_id, "service_requested", {"table_number": table.number, "type": "paid_with_open_orders"},
                     title=f"Table {table.number:02d} paid but has {pending} order(s) still in progress.")
        db.commit()
        return
    sess_svc.close_session(db, sess, "paid")
    db.commit()


def handle_failure(db: Session, razorpay_order_id: str, reason: str | None):
    pay = db.scalar(select(Payment).where(Payment.razorpay_order_id == razorpay_order_id).with_for_update())
    if pay and pay.status != "captured":
        pay.status = "failed"
        pay.failure_reason = (reason or "Payment failed")[:300]
        events.session(db, pay.restaurant_id, pay.session_id, "payment_failed", {"payment_id": str(pay.id), "reason": pay.failure_reason}, title="Payment didn't go through. You can try again.")
        db.commit()
    return pay


def process_webhook(db: Session, raw: bytes, signature: str | None, event_id: str | None) -> str:
    secret = get_settings().razorpay_webhook_secret
    if not secret:
        raise AppError(503, "webhook_not_configured", "Webhook secret is not configured.")
    expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    if not signature or not hmac.compare_digest(expected, signature):
        raise AppError(400, "bad_signature", "Invalid webhook signature.")
    import json

    payload = json.loads(raw)
    event_id = event_id or hashlib.sha256(raw).hexdigest()
    ev = PaymentWebhookEvent(event_id=event_id, event_type=payload.get("event", "unknown"), payload=payload)
    db.add(ev)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return "duplicate"
    try:
        etype = payload.get("event")
        ent = payload.get("payload", {})
        if etype in ("payment.captured", "order.paid"):
            p = ent.get("payment", {}).get("entity", {})
            order_id = p.get("order_id") or ent.get("order", {}).get("entity", {}).get("id")
            pay = db.scalar(select(Payment).where(Payment.razorpay_order_id == order_id))
            if pay:
                if int(p.get("amount", 0)) != int(pay.amount * 100):
                    raise AppError(400, "amount_mismatch", "Webhook amount differs from the expected amount.")
                settle(db, pay.id, p.get("id"), p.get("method"))
        elif etype == "payment.failed":
            p = ent.get("payment", {}).get("entity", {})
            handle_failure(db, p.get("order_id"), p.get("error_description"))
        elif etype in ("refund.processed", "refund.created"):
            r = ent.get("refund", {}).get("entity", {})
            pay = db.scalar(select(Payment).where(Payment.razorpay_payment_id == r.get("payment_id")))
            if pay:
                row = db.scalar(select(Refund).where(Refund.razorpay_refund_id == r.get("id")))
                if not row:
                    row = Refund(restaurant_id=pay.restaurant_id, payment_id=pay.id, razorpay_refund_id=r.get("id"), amount=Decimal(r.get("amount", 0)) / 100)
                    db.add(row)
                row.status = "processed" if etype == "refund.processed" else "pending"
                if row.status == "processed":
                    pay.status = "refunded" if row.amount >= pay.amount else "partially_refunded"
        ev.status, ev.processed_at = "processed", utcnow()
        db.commit()
        return "processed"
    except Exception as e:
        db.rollback()
        ev = db.scalar(select(PaymentWebhookEvent).where(PaymentWebhookEvent.event_id == event_id))
        if ev:
            ev.status, ev.error = "error", str(e)[:480]
            db.commit()
        raise
