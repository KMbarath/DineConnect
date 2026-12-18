import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TenantMixin, TimeMixin, UTCDateTime, fk, JSONType

M = lambda: sa.Numeric(10, 2)  # noqa: E731


class Cart(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "carts"
    __table_args__ = (sa.UniqueConstraint("session_id", name="uq_cart_session"),)
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id")
    version: Mapped[int] = mapped_column(default=0)


class CartItem(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "cart_items"
    cart_id: Mapped[uuid.UUID] = fk("carts.id")
    menu_item_id: Mapped[uuid.UUID] = fk("menu_items.id", ondelete="CASCADE")
    variant_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid, nullable=True)
    addon_ids: Mapped[list | None] = mapped_column(JSONType)
    quantity: Mapped[int] = mapped_column(default=1)
    instructions: Mapped[str | None] = mapped_column(sa.String(300))
    added_by_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)


class Order(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "orders"
    __table_args__ = (
        sa.UniqueConstraint("restaurant_id", "order_number", name="uq_order_number"),
        sa.UniqueConstraint("session_id", "idempotency_key", name="uq_order_idempotency"),
    )
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id", ondelete="RESTRICT")
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id", ondelete="RESTRICT")
    order_number: Mapped[str] = mapped_column(sa.String(30))
    # new | accepted | preparing | ready | served | cancelled
    status: Mapped[str] = mapped_column(sa.String(20), default="new", index=True)
    subtotal: Mapped[Decimal] = mapped_column(M())
    tax_amount: Mapped[Decimal] = mapped_column(M())
    service_charge: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    discount_amount: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    total: Mapped[Decimal] = mapped_column(M())
    idempotency_key: Mapped[str | None] = mapped_column(sa.String(100))
    placed_by_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    assigned_to_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    estimated_ready_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    accepted_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    ready_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    cancel_reason: Mapped[str | None] = mapped_column(sa.String(200))


class OrderItem(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "order_items"
    order_id: Mapped[uuid.UUID] = fk("orders.id")
    menu_item_id: Mapped[uuid.UUID | None] = fk("menu_items.id", nullable=True, ondelete="SET NULL")
    name: Mapped[str] = mapped_column(sa.String(200))  # snapshot
    variant_name: Mapped[str | None] = mapped_column(sa.String(100))
    addons: Mapped[list | None] = mapped_column(JSONType)  # [{name, price}]
    unit_price: Mapped[Decimal] = mapped_column(M())
    quantity: Mapped[int] = mapped_column()
    line_total: Mapped[Decimal] = mapped_column(M())
    instructions: Mapped[str | None] = mapped_column(sa.String(300))
    prep_time_minutes: Mapped[int] = mapped_column(default=15)


class OrderStatusHistory(Base, IdMixin, TenantMixin):
    __tablename__ = "order_status_history"
    order_id: Mapped[uuid.UUID] = fk("orders.id")
    from_status: Mapped[str | None] = mapped_column(sa.String(20))
    to_status: Mapped[str] = mapped_column(sa.String(20))
    changed_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, server_default=sa.func.now())


class ServiceRequest(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "service_requests"
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id")
    type: Mapped[str] = mapped_column(sa.String(30))
    note: Mapped[str | None] = mapped_column(sa.String(300))
    status: Mapped[str] = mapped_column(sa.String(20), default="open", index=True)
    requested_by_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    acknowledged_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Bill(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "bills"
    __table_args__ = (sa.UniqueConstraint("session_id", name="uq_bill_session"),)
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id")
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    status: Mapped[str] = mapped_column(sa.String(20), default="open")  # open | paid | void
    subtotal: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    tax_amount: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    service_charge: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    discount_amount: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    total: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    amount_paid: Mapped[Decimal] = mapped_column(M(), default=Decimal("0"))
    receipt_number: Mapped[str | None] = mapped_column(sa.String(40))


class BillItem(Base, IdMixin, TenantMixin):
    __tablename__ = "bill_items"
    bill_id: Mapped[uuid.UUID] = fk("bills.id")
    order_id: Mapped[uuid.UUID | None] = fk("orders.id", nullable=True, ondelete="SET NULL")
    order_number: Mapped[str] = mapped_column(sa.String(30))
    name: Mapped[str] = mapped_column(sa.String(300))
    quantity: Mapped[int] = mapped_column()
    unit_price: Mapped[Decimal] = mapped_column(M())
    line_total: Mapped[Decimal] = mapped_column(M())


class Payment(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "payments"
    bill_id: Mapped[uuid.UUID] = fk("bills.id", ondelete="RESTRICT")
    session_id: Mapped[uuid.UUID] = fk("table_sessions.id", ondelete="RESTRICT")
    provider: Mapped[str] = mapped_column(sa.String(20), default="razorpay")  # razorpay | cash | card_pos
    method: Mapped[str | None] = mapped_column(sa.String(30))
    razorpay_order_id: Mapped[str | None] = mapped_column(sa.String(64), unique=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(sa.String(64), unique=True)
    amount: Mapped[Decimal] = mapped_column(M())
    currency: Mapped[str] = mapped_column(sa.String(3), default="INR")
    # created | captured | failed | refunded | partially_refunded
    status: Mapped[str] = mapped_column(sa.String(25), default="created", index=True)
    failure_reason: Mapped[str | None] = mapped_column(sa.String(300))
    captured_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    recorded_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class PaymentWebhookEvent(Base, IdMixin, TimeMixin):
    __tablename__ = "payment_webhook_events"
    event_id: Mapped[str] = mapped_column(sa.String(100), unique=True)  # duplicate-webhook guard
    event_type: Mapped[str] = mapped_column(sa.String(60))
    payload: Mapped[dict] = mapped_column(JSONType)
    status: Mapped[str] = mapped_column(sa.String(20), default="received")
    processed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    error: Mapped[str | None] = mapped_column(sa.String(500))


class Refund(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "refunds"
    payment_id: Mapped[uuid.UUID] = fk("payments.id", ondelete="RESTRICT")
    razorpay_refund_id: Mapped[str | None] = mapped_column(sa.String(64), unique=True)
    amount: Mapped[Decimal] = mapped_column(M())
    status: Mapped[str] = mapped_column(sa.String(20), default="pending")
    reason: Mapped[str | None] = mapped_column(sa.String(300))
    created_by_user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class Notification(Base, IdMixin, TenantMixin):
    __tablename__ = "notifications"
    audience: Mapped[str] = mapped_column(sa.String(10))  # staff | session
    session_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid, index=True)
    type: Mapped[str] = mapped_column(sa.String(40))
    title: Mapped[str] = mapped_column(sa.String(200))
    body: Mapped[str | None] = mapped_column(sa.String(500))
    payload: Mapped[dict | None] = mapped_column(JSONType)
    read_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, server_default=sa.func.now(), index=True)


class AuditLog(Base, IdMixin):
    __tablename__ = "audit_logs"
    restaurant_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid, index=True)
    actor_type: Mapped[str] = mapped_column(sa.String(10))  # staff | guest | system
    actor_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    action: Mapped[str] = mapped_column(sa.String(80), index=True)
    entity: Mapped[str | None] = mapped_column(sa.String(40))
    entity_id: Mapped[str | None] = mapped_column(sa.String(64))
    meta: Mapped[dict | None] = mapped_column(JSONType)
    ip: Mapped[str | None] = mapped_column(sa.String(64))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, server_default=sa.func.now(), index=True)


class Game(Base, IdMixin, TimeMixin):
    __tablename__ = "games"
    slug: Mapped[str] = mapped_column(sa.String(40), unique=True)
    name: Mapped[str] = mapped_column(sa.String(80))
    description: Mapped[str | None] = mapped_column(sa.String(300))
    min_players: Mapped[int] = mapped_column(default=1)
    max_players: Mapped[int] = mapped_column(default=1)
    is_active: Mapped[bool] = mapped_column(default=True)


class GameRoom(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "game_rooms"
    game_id: Mapped[uuid.UUID] = fk("games.id")
    table_id: Mapped[uuid.UUID | None] = fk("restaurant_tables.id", nullable=True)
    scope: Mapped[str] = mapped_column(sa.String(12))  # single | table | restaurant
    status: Mapped[str] = mapped_column(sa.String(12), default="waiting")  # waiting|playing|finished
    state: Mapped[dict | None] = mapped_column(JSONType)
    created_by_guest_id: Mapped[uuid.UUID | None] = mapped_column(sa.Uuid)
    version: Mapped[int] = mapped_column(default=0)


class GamePlayer(Base, IdMixin, TenantMixin):
    __tablename__ = "game_players"
    __table_args__ = (sa.UniqueConstraint("room_id", "guest_id", name="uq_room_guest"),)
    room_id: Mapped[uuid.UUID] = fk("game_rooms.id")
    guest_id: Mapped[uuid.UUID] = mapped_column(sa.Uuid)
    display_name: Mapped[str] = mapped_column(sa.String(60))
    seat: Mapped[int] = mapped_column(default=0)
    joined_at: Mapped[datetime] = mapped_column(UTCDateTime, server_default=sa.func.now())


class GameScore(Base, IdMixin, TenantMixin):
    __tablename__ = "game_scores"
    game_id: Mapped[uuid.UUID] = fk("games.id")
    room_id: Mapped[uuid.UUID | None] = fk("game_rooms.id", nullable=True, ondelete="SET NULL")
    guest_id: Mapped[uuid.UUID] = mapped_column(sa.Uuid)
    player_name: Mapped[str] = mapped_column(sa.String(60))
    score: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, server_default=sa.func.now(), index=True)
