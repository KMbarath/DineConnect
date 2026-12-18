import uuid
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.ephemeral import store
from app.core.errors import AppError
from app.core.security import create_guest_token, generate_code, hash_code
from app.models import (OPEN_STATUSES, Restaurant, RestaurantTable, ServiceRequest, SessionAccessCode,
                        SessionGuest, TableSession)
from app.models.base import utcnow
from app.services import events
from app.services.pricing import get_settings_row


def open_session_for_table(db: Session, table_id) -> TableSession | None:
    return db.scalar(select(TableSession).where(TableSession.table_id == table_id, TableSession.status.in_(OPEN_STATUSES)))


def request_activation(db: Session, table: RestaurantTable, display_name: str, ip: str):
    cfg = get_settings()
    # Throttle spammy activation requests per device-IP + table.
    if store.incr(f"act:{table.id}:{ip}", 600) > 5:
        raise AppError(429, "too_many_requests", "Too many requests. Please ask your waiter for help.")
    existing = open_session_for_table(db, table.id)
    if existing:
        if existing.status == "pending":
            raise AppError(409, "activation_pending", "A request for this table is already waiting for approval.")
        raise AppError(409, "session_active", "This table already has an active session. Join it with the table code.")
    now = utcnow()
    sess = TableSession(restaurant_id=table.restaurant_id, table_id=table.id, status="pending", last_activity_at=now)
    db.add(sess)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "activation_pending", "Another guest just requested access for this table.")
    host = SessionGuest(restaurant_id=table.restaurant_id, session_id=sess.id, display_name=display_name or "Host", role="host")
    db.add(host)
    db.flush()
    sess.host_guest_id = host.id
    events.audit(db, "session.activation_requested", restaurant_id=table.restaurant_id, actor_type="guest", actor_id=host.id, entity="table_session", entity_id=sess.id, ip=ip)
    events.staff(db, table.restaurant_id, "activation_requested",
                 {"session_id": str(sess.id), "table_id": str(table.id), "table_number": table.number, "requested_at": now.isoformat()},
                 title=f"Table {table.number:02d} is requesting ordering access.")
    db.commit()
    token = create_guest_token(host.id, sess.id, table.restaurant_id, table.id)
    return sess, host, token


def _issue_code(db: Session, sess: TableSession) -> tuple[str, SessionAccessCode]:
    rs = get_settings_row(db, sess.restaurant_id)
    length = max(4, min(10, rs.session_code_length))
    # revoke every previous code for this session
    db.execute(update(SessionAccessCode).where(SessionAccessCode.session_id == sess.id, SessionAccessCode.revoked_at.is_(None)).values(revoked_at=utcnow()))
    code = generate_code(length)
    row = SessionAccessCode(restaurant_id=sess.restaurant_id, session_id=sess.id, code_hash=hash_code(code, sess.id),
                            expires_at=utcnow() + timedelta(minutes=rs.session_code_ttl_minutes))
    db.add(row)
    return code, row


def approve(db: Session, sess: TableSession, table: RestaurantTable, staff_user_id) -> tuple[str, int]:
    if sess.status != "pending":
        raise AppError(409, "not_pending", "This request was already handled.")
    sess.status = "active"
    sess.activated_at = utcnow()
    sess.last_activity_at = utcnow()
    sess.approved_by_user_id = staff_user_id
    code, row = _issue_code(db, sess)
    ttl = int((row.expires_at - utcnow()).total_seconds())
    # Plaintext exists only briefly so the host's phone can claim it exactly once.
    store.set(f"claim:{sess.id}", code, ttl)
    events.audit(db, "session.approved", restaurant_id=sess.restaurant_id, actor_type="staff", actor_id=staff_user_id, entity="table_session", entity_id=sess.id)
    events.session(db, sess.restaurant_id, sess.id, "activation_approved", {"session_id": str(sess.id)}, title="Ordering is open for your table.")
    events.staff(db, sess.restaurant_id, "session_activated", {"session_id": str(sess.id), "table_id": str(table.id), "table_number": table.number})
    db.commit()
    return code, ttl


def reject(db: Session, sess: TableSession, staff_user_id):
    if sess.status != "pending":
        raise AppError(409, "not_pending", "This request was already handled.")
    sess.status = "rejected"
    sess.closed_at = utcnow()
    sess.close_reason = "rejected"
    events.audit(db, "session.rejected", restaurant_id=sess.restaurant_id, actor_type="staff", actor_id=staff_user_id, entity="table_session", entity_id=sess.id)
    events.session(db, sess.restaurant_id, sess.id, "activation_rejected", {"session_id": str(sess.id)}, title="Ordering access wasn't approved. Please ask your waiter.")
    db.commit()


def claim_code(sess: TableSession) -> str | None:
    return store.pop(f"claim:{sess.id}")


def rotate_code(db: Session, sess: TableSession, actor_type: str, actor_id) -> tuple[str, int]:
    if sess.status not in ("active", "bill_requested"):
        raise AppError(409, "not_active", "This session is not active.")
    code, row = _issue_code(db, sess)
    events.audit(db, "session.code_rotated", restaurant_id=sess.restaurant_id, actor_type=actor_type, actor_id=actor_id, entity="table_session", entity_id=sess.id)
    db.commit()
    return code, int((row.expires_at - utcnow()).total_seconds())


def join(db: Session, table: RestaurantTable, code: str, display_name: str, ip: str):
    cfg = get_settings()
    ipkey, tablekey = f"fail:{table.id}:{ip}", f"failtable:{table.id}"
    lock_s = cfg.session_code_lockout_minutes * 60
    for key, limit in ((ipkey, cfg.session_code_max_attempts), (tablekey, cfg.session_code_max_attempts * 4)):
        v = store.get(key)
        if v and int(v) >= limit:
            raise AppError(429, "locked_out", "Too many incorrect codes. Try again in a few minutes or ask your waiter.", {"retry_after_seconds": store.ttl(key) or lock_s})
    sess = open_session_for_table(db, table.id)
    row = None
    if sess and sess.status in ("active", "bill_requested"):
        row = db.scalar(select(SessionAccessCode).where(SessionAccessCode.session_id == sess.id, SessionAccessCode.revoked_at.is_(None), SessionAccessCode.expires_at > utcnow()))
    import hmac as _h

    ok = bool(row) and _h.compare_digest(row.code_hash, hash_code(code, sess.id))
    if not ok:
        n = store.incr(ipkey, lock_s)
        store.incr(tablekey, lock_s)
        events.audit(db, "session.join_failed", restaurant_id=table.restaurant_id, actor_type="guest", entity="restaurant_table", entity_id=table.id, ip=ip)
        db.commit()
        left = max(0, cfg.session_code_max_attempts - n)
        msg = "That code isn't right or has expired." + (f" {left} attempt{'s' if left != 1 else ''} left." if left else " Joining is paused for a few minutes.")
        raise AppError(401, "invalid_code", msg, {"attempts_left": left})
    store.delete(ipkey)
    guest = SessionGuest(restaurant_id=sess.restaurant_id, session_id=sess.id, display_name=display_name or "Guest", role="guest")
    db.add(guest)
    db.flush()
    sess.last_activity_at = utcnow()
    events.session(db, sess.restaurant_id, sess.id, "guest_joined", {"guest_id": str(guest.id), "name": guest.display_name}, title=f"{guest.display_name} joined the table.")
    events.staff(db, sess.restaurant_id, "guest_joined", {"session_id": str(sess.id), "table_id": str(table.id), "table_number": table.number, "name": guest.display_name})
    db.commit()
    return sess, guest, create_guest_token(guest.id, sess.id, sess.restaurant_id, table.id)


def close_session(db: Session, sess: TableSession, reason: str, actor_type="system", actor_id=None):
    if sess.status in ("closed", "rejected", "expired"):
        return
    sess.status = "closed" if reason != "expired" else "expired"
    sess.closed_at = utcnow()
    sess.close_reason = reason
    db.execute(update(SessionAccessCode).where(SessionAccessCode.session_id == sess.id, SessionAccessCode.revoked_at.is_(None)).values(revoked_at=utcnow()))
    db.execute(update(ServiceRequest).where(ServiceRequest.session_id == sess.id, ServiceRequest.status != "resolved").values(status="resolved", resolved_at=utcnow()))
    store.delete(f"claim:{sess.id}")
    events.audit(db, "session.closed", restaurant_id=sess.restaurant_id, actor_type=actor_type, actor_id=actor_id, entity="table_session", entity_id=sess.id, meta={"reason": reason})
    events.session(db, sess.restaurant_id, sess.id, "session_closed", {"session_id": str(sess.id), "reason": reason}, title="This table session has ended. Thanks for dining with us!")
    events.staff(db, sess.restaurant_id, "session_closed", {"session_id": str(sess.id), "table_id": str(sess.table_id)})


def expire_idle_sessions(db: Session) -> int:
    """Background task: close sessions with no activity (never those with unpaid orders in flight)."""
    n = 0
    for sess in db.scalars(select(TableSession).where(TableSession.status.in_(OPEN_STATUSES))).all():
        hours = get_settings_row(db, sess.restaurant_id).session_idle_expiry_hours
        if sess.status == "pending":
            limit = timedelta(minutes=30)
        else:
            limit = timedelta(hours=hours)
        if utcnow() - sess.last_activity_at > limit:
            close_session(db, sess, "expired")
            n += 1
    db.commit()
    return n
