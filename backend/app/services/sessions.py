import uuid
from datetime import timedelta

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.ephemeral import store
from app.core.errors import AppError
from app.core.security import create_guest_token, generate_code, hash_code
from app.models import (OPEN_STATUSES, Restaurant, RestaurantTable, ServiceRequest, SessionAccessCode,
                        SessionGuest, SessionTableAllocation, TableSession)
from app.models.base import utcnow
from app.services import events
from app.services.pricing import get_settings_row


def open_sessions_for_table(db: Session, table_id) -> list[TableSession]:
    return list(db.scalars(
        select(TableSession)
        .where(
            TableSession.status.in_(OPEN_STATUSES),
            or_(
                TableSession.table_id == table_id,
                TableSession.id.in_(
                    select(SessionTableAllocation.session_id).where(SessionTableAllocation.table_id == table_id)
                ),
            ),
        )
        .order_by(TableSession.created_at.desc())
    ).all())


def assigned_tables(db: Session, sess: TableSession) -> list[dict]:
    rows = db.execute(
        select(RestaurantTable, SessionTableAllocation.seats_allocated)
        .join(SessionTableAllocation, SessionTableAllocation.table_id == RestaurantTable.id)
        .where(SessionTableAllocation.session_id == sess.id)
        .order_by(RestaurantTable.number)
    ).all()
    return [
        {"id": str(table.id), "number": table.number, "seats_allocated": seats}
        for table, seats in rows
    ]


def _lock_table(db: Session, table: RestaurantTable) -> RestaurantTable:
    locked = db.scalar(select(RestaurantTable).where(RestaurantTable.id == table.id).with_for_update())
    if not locked or locked.deleted_at or not locked.is_active:
        raise AppError(404, "table_not_found", "This table code isn't valid. Please ask your waiter.")
    return locked


def _available_seats(db: Session, table: RestaurantTable, exclude_session_id=None) -> int:
    stmt = (
        select(func.coalesce(func.sum(SessionTableAllocation.seats_allocated), 0))
        .join(TableSession, TableSession.id == SessionTableAllocation.session_id)
        .where(TableSession.status.in_(OPEN_STATUSES), SessionTableAllocation.table_id == table.id)
    )
    if exclude_session_id:
        stmt = stmt.where(TableSession.id != exclude_session_id)
    occupied = db.scalar(stmt) or 0
    return max(0, table.capacity - occupied)


def _ensure_seat_available(db: Session, table: RestaurantTable, needed: int = 1) -> int:
    available = _available_seats(db, table)
    if available < needed:
        raise AppError(
            409,
            "table_full",
            "This table is at capacity. A seat will be available when a party has paid and its session has ended.",
            {"capacity": table.capacity, "available": available},
        )
    return available


def request_activation(db: Session, table: RestaurantTable, display_name: str, ip: str, party_size: int | None = None):
    cfg = get_settings()
    # Throttle spammy activation requests per device-IP + table.
    if store.incr(f"act:{table.id}:{ip}", 600) > 5:
        raise AppError(429, "too_many_requests", "Too many requests. Please ask your waiter for help.")
    table = _lock_table(db, table)
    available = _ensure_seat_available(db, table)
    if party_size is not None:
        total_capacity = db.scalar(
            select(func.coalesce(func.sum(RestaurantTable.capacity), 0)).where(
                RestaurantTable.restaurant_id == table.restaurant_id,
                RestaurantTable.deleted_at.is_(None),
                RestaurantTable.is_active.is_(True),
            )
        ) or 0
        if party_size > total_capacity:
            raise AppError(409, "party_too_large", "This party is larger than the restaurant's total seating capacity.")
    now = utcnow()
    sess = TableSession(
        restaurant_id=table.restaurant_id, table_id=table.id, party_size=party_size,
        status="pending", last_activity_at=now,
    )
    db.add(sess)
    db.flush()
    db.add(SessionTableAllocation(
        restaurant_id=table.restaurant_id, session_id=sess.id, table_id=table.id,
        seats_allocated=min(party_size or 1, available),
    ))
    db.flush()
    host = SessionGuest(restaurant_id=table.restaurant_id, session_id=sess.id, display_name=display_name or "Host", role="host")
    db.add(host)
    db.flush()
    sess.host_guest_id = host.id
    events.audit(db, "session.activation_requested", restaurant_id=table.restaurant_id, actor_type="guest", actor_id=host.id, entity="table_session", entity_id=sess.id, ip=ip)
    events.staff(db, table.restaurant_id, "activation_requested",
                 {"session_id": str(sess.id), "table_id": str(table.id), "table_number": table.number,
                  "host_name": host.display_name, "party_size": party_size,
                  "requested_at": now.isoformat()},
                 title=f"Table {table.number:02d} · {host.display_name}'s party is requesting access.")
    db.commit()
    token = create_guest_token(host.id, sess.id, table.restaurant_id, table.id)
    return sess, host, token


def _issue_code(db: Session, sess: TableSession) -> tuple[str, SessionAccessCode]:
    rs = get_settings_row(db, sess.restaurant_id)
    length = max(4, min(10, rs.session_code_length))
    # revoke every previous code for this session
    db.execute(update(SessionAccessCode).where(SessionAccessCode.session_id == sess.id, SessionAccessCode.revoked_at.is_(None)).values(revoked_at=utcnow()))
    session_table_ids = db.scalars(
        select(SessionTableAllocation.table_id).where(SessionTableAllocation.session_id == sess.id)
    ).all()
    if not session_table_ids:
        session_table_ids = [sess.table_id]
    other_session_ids = db.scalars(
        select(SessionTableAllocation.session_id)
        .join(TableSession, TableSession.id == SessionTableAllocation.session_id)
        .where(
            SessionTableAllocation.table_id.in_(session_table_ids),
            SessionTableAllocation.session_id != sess.id,
            TableSession.id != sess.id,
            TableSession.status.in_(("active", "bill_requested")),
        )
        .distinct()
    ).all()
    existing_codes = db.scalars(
        select(SessionAccessCode).where(
            SessionAccessCode.session_id.in_(other_session_ids),
            SessionAccessCode.revoked_at.is_(None),
            SessionAccessCode.expires_at > utcnow(),
        )
    ).all() if other_session_ids else []
    for _ in range(10):
        code = generate_code(length)
        if all(hash_code(code, row.session_id) != row.code_hash for row in existing_codes):
            break
    else:
        raise AppError(503, "code_generation_failed", "Couldn't create a unique party code. Please try again.")
    row = SessionAccessCode(restaurant_id=sess.restaurant_id, session_id=sess.id, code_hash=hash_code(code, sess.id),
                            expires_at=utcnow() + timedelta(minutes=rs.session_code_ttl_minutes))
    db.add(row)
    return code, row


def approve(
    db: Session,
    sess: TableSession,
    table: RestaurantTable,
    staff_user_id,
    table_ids: list[uuid.UUID] | None = None,
) -> tuple[str, int]:
    locked_session = db.scalar(
        select(TableSession).where(TableSession.id == sess.id).with_for_update()
    )
    if not locked_session or locked_session.restaurant_id != sess.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    sess = locked_session
    if sess.status != "pending":
        raise AppError(409, "not_pending", "This request was already handled.")
    if table.id != sess.table_id or table.restaurant_id != sess.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    requested_ids = table_ids or [sess.table_id]
    if len(set(requested_ids)) != len(requested_ids) or sess.table_id not in requested_ids:
        raise AppError(422, "invalid_table_allocation", "Include the party's original table once in the table selection.")
    ordered_ids = [sess.table_id] + [table_id for table_id in requested_ids if table_id != sess.table_id]
    locked_tables = db.scalars(
        select(RestaurantTable)
        .where(RestaurantTable.id.in_(ordered_ids))
        .order_by(RestaurantTable.id)
        .with_for_update()
    ).all()
    tables_by_id = {row.id: row for row in locked_tables}
    if len(tables_by_id) != len(ordered_ids) or any(
        row.restaurant_id != sess.restaurant_id or row.deleted_at or not row.is_active
        for row in locked_tables
    ):
        raise AppError(404, "table_not_found", "One or more selected tables are unavailable.")
    locked_session = db.scalar(
        select(TableSession).where(TableSession.id == sess.id).with_for_update()
    )
    if not locked_session or locked_session.restaurant_id != sess.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    sess = locked_session
    if sess.status != "pending":
        raise AppError(409, "not_pending", "This request was already handled.")
    occupied_rows = db.execute(
        select(SessionTableAllocation.table_id, func.sum(SessionTableAllocation.seats_allocated))
        .join(TableSession, TableSession.id == SessionTableAllocation.session_id)
        .where(
            SessionTableAllocation.table_id.in_(ordered_ids),
            TableSession.status.in_(OPEN_STATUSES),
            TableSession.id != sess.id,
        )
        .group_by(SessionTableAllocation.table_id)
    ).all()
    occupied = {table_id: seats for table_id, seats in occupied_rows}
    available = {
        table_id: max(0, tables_by_id[table_id].capacity - occupied.get(table_id, 0))
        for table_id in ordered_ids
    }
    if sess.party_size is not None:
        required_seats = sess.party_size
    else:
        required_seats = db.scalar(
            select(func.count(SessionGuest.id)).where(
                SessionGuest.session_id == sess.id, SessionGuest.removed_at.is_(None)
            )
        ) or 1
    if sum(available.values()) < required_seats:
        raise AppError(
            409,
            "insufficient_seats",
            f"The selected tables have {sum(available.values())} available seats, but this party needs {required_seats}.",
            {"party_size": required_seats, "available_seats": sum(available.values())},
        )
    db.execute(delete(SessionTableAllocation).where(SessionTableAllocation.session_id == sess.id))
    remaining = required_seats
    for table_id in ordered_ids:
        seats = min(available[table_id], remaining)
        if seats:
            db.add(SessionTableAllocation(
                restaurant_id=sess.restaurant_id, session_id=sess.id,
                table_id=table_id, seats_allocated=seats,
            ))
            remaining -= seats
        if remaining == 0:
            break
    db.flush()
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
    events.staff(db, sess.restaurant_id, "session_activated", {
        "session_id": str(sess.id), "table_id": str(table.id), "table_number": table.number,
        "party_size": sess.party_size, "tables": assigned_tables(db, sess),
    })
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
    table = _lock_table(db, table)
    ipkey, tablekey = f"fail:{table.id}:{ip}", f"failtable:{table.id}"
    lock_s = cfg.session_code_lockout_minutes * 60
    for key, limit in ((ipkey, cfg.session_code_max_attempts), (tablekey, cfg.session_code_max_attempts * 4)):
        v = store.get(key)
        if v and int(v) >= limit:
            raise AppError(429, "locked_out", "Too many incorrect codes. Try again in a few minutes or ask your waiter.", {"retry_after_seconds": store.ttl(key) or lock_s})
    import hmac as _h

    active_sessions = open_sessions_for_table(db, table.id)
    active_sessions = [row for row in active_sessions if row.status in ("active", "bill_requested")]
    session_by_id = {sess.id: sess for sess in active_sessions}
    rows = db.scalars(
        select(SessionAccessCode).where(
            SessionAccessCode.session_id.in_(session_by_id),
            SessionAccessCode.revoked_at.is_(None),
            SessionAccessCode.expires_at > utcnow(),
        )
    ).all() if session_by_id else []
    matches = [
        session_by_id[row.session_id]
        for row in rows
        if _h.compare_digest(row.code_hash, hash_code(code, row.session_id))
    ]
    if len(matches) > 1:
        raise AppError(409, "ambiguous_code", "This code matches more than one party. Ask your host to get a new code.")
    if not matches:
        n = store.incr(ipkey, lock_s)
        store.incr(tablekey, lock_s)
        events.audit(db, "session.join_failed", restaurant_id=table.restaurant_id, actor_type="guest", entity="restaurant_table", entity_id=table.id, ip=ip)
        db.commit()
        left = max(0, cfg.session_code_max_attempts - n)
        msg = "That code isn't right or has expired." + (f" {left} attempt{'s' if left != 1 else ''} left." if left else " Joining is paused for a few minutes.")
        raise AppError(401, "invalid_code", msg, {"attempts_left": left})
    sess = matches[0]
    locked_session = db.scalar(
        select(TableSession).where(TableSession.id == sess.id).with_for_update()
    )
    if not locked_session or locked_session.status not in ("active", "bill_requested"):
        raise AppError(409, "not_active", "This party is no longer accepting guests.")
    sess = locked_session
    guest_count = db.scalar(
        select(func.count(SessionGuest.id)).where(
            SessionGuest.session_id == sess.id, SessionGuest.removed_at.is_(None)
        )
    ) or 0
    if sess.party_size is not None and guest_count >= sess.party_size:
        raise AppError(409, "party_full", "This party has reached its declared guest count.")
    if sess.party_size is None:
        _ensure_seat_available(db, table)
        allocation = db.scalar(
            select(SessionTableAllocation).where(
                SessionTableAllocation.session_id == sess.id,
                SessionTableAllocation.table_id == table.id,
            )
        )
        if allocation is None:
            raise AppError(409, "table_not_assigned", "This table is not assigned to that party.")
        allocation.seats_allocated += 1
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
