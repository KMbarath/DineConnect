import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TenantMixin, TimeMixin, UTCDateTime, fk

OPEN_STATUSES = ("pending", "active", "bill_requested")


class TableSession(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "table_sessions"
    __table_args__ = (
        # A table can have at most one live session at a time.
        sa.Index(
            "uq_one_open_session_per_table",
            "table_id",
            unique=True,
            postgresql_where=sa.text("status IN ('pending','active','bill_requested')"),
            sqlite_where=sa.text("status IN ('pending','active','bill_requested')"),
        ),
    )
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    # pending | active | bill_requested | closed | rejected | expired
    status: Mapped[str] = mapped_column(sa.String(20), default="pending", index=True)
    host_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    approved_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    activated_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    closed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    close_reason: Mapped[str | None] = mapped_column(sa.String(50))
    last_activity_at: Mapped[datetime] = mapped_column(UTCDateTime)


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
