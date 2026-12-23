import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TenantMixin, TimeMixin, UTCDateTime, fk

OPEN_STATUSES = ("pending", "active", "bill_requested")


class TableSession(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "table_sessions"
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    party_size: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    # pending | active | bill_requested | closed | rejected | expired
    status: Mapped[str] = mapped_column(sa.String(20), default="pending", index=True)
    host_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    approved_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    activated_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    closed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    close_reason: Mapped[str | None] = mapped_column(sa.String(50))
    last_activity_at: Mapped[datetime] = mapped_column(UTCDateTime)


class SessionTableAllocation(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "session_table_allocations"
    __table_args__ = (
        sa.UniqueConstraint("session_id", "table_id", name="uq_session_table_allocation"),
        sa.CheckConstraint("seats_allocated > 0", name="ck_session_table_allocation_seats"),
    )
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id", index=False)
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    seats_allocated: Mapped[int] = mapped_column(sa.Integer)


class SessionAccessCode(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "session_access_codes"
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id")
    code_hash: Mapped[str] = mapped_column(sa.String(128))  # HMAC only; plaintext is never stored
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class SessionGuest(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "session_guests"
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id")
    display_name: Mapped[str] = mapped_column(sa.String(60))
    role: Mapped[str] = mapped_column(sa.String(10), default="guest")  # host | guest
    removed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
