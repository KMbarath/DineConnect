import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, JSONType, TenantMixin, TimeMixin, UTCDateTime, fk


class CustomerAccount(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "customer_accounts"
    __table_args__ = (
        sa.UniqueConstraint("restaurant_id", "email", name="uq_customer_restaurant_email"),
    )

    email: Mapped[str] = mapped_column(sa.String(320))
    password_hash: Mapped[str] = mapped_column(sa.String(255))
    full_name: Mapped[str] = mapped_column(sa.String(200))
    phone: Mapped[str | None] = mapped_column(sa.String(30))
    is_active: Mapped[bool] = mapped_column(default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class CustomerOrder(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "customer_orders"
    __table_args__ = (
        sa.UniqueConstraint("restaurant_id", "order_number", name="uq_customer_order_number"),
        sa.UniqueConstraint("customer_id", "idempotency_key", name="uq_customer_order_idempotency"),
        sa.Index("ix_customer_order_customer_status", "customer_id", "status"),
    )

    customer_id: Mapped[uuid.UUID] = fk("customer_accounts.id", ondelete="RESTRICT")
    order_number: Mapped[str] = mapped_column(sa.String(30))
    idempotency_key: Mapped[str | None] = mapped_column(sa.String(100))
    fulfillment: Mapped[str] = mapped_column(sa.String(12))  # pickup | delivery
    status: Mapped[str] = mapped_column(sa.String(24), default="new", index=True)
    customer_name: Mapped[str] = mapped_column(sa.String(200))
    customer_email: Mapped[str] = mapped_column(sa.String(320))
    customer_phone: Mapped[str] = mapped_column(sa.String(30))
    delivery_address: Mapped[str | None] = mapped_column(sa.Text)
    note: Mapped[str | None] = mapped_column(sa.String(500))
    subtotal: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))
    tax_amount: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))
    service_charge: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2), default=Decimal("0"))
    discount_amount: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2), default=Decimal("0"))
    total: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))


class CustomerOrderItem(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "customer_order_items"

    order_id: Mapped[uuid.UUID] = fk("customer_orders.id", ondelete="CASCADE")
    menu_item_id: Mapped[uuid.UUID | None] = fk("menu_items.id", nullable=True, ondelete="SET NULL")
    name: Mapped[str] = mapped_column(sa.String(200))
    variant_name: Mapped[str | None] = mapped_column(sa.String(100))
    addons: Mapped[list | None] = mapped_column(JSONType)
    unit_price: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))
    quantity: Mapped[int] = mapped_column()
    line_total: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))
    instructions: Mapped[str | None] = mapped_column(sa.String(300))


class RestaurantReservation(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "restaurant_reservations"
    __table_args__ = (
        sa.Index("ix_reservation_table_time", "table_id", "starts_at", "ends_at"),
        sa.Index("ix_reservation_status_time", "status", "starts_at"),
    )

    customer_id: Mapped[uuid.UUID] = fk("customer_accounts.id", ondelete="RESTRICT")
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id", ondelete="RESTRICT")
    customer_name: Mapped[str] = mapped_column(sa.String(200))
    customer_email: Mapped[str] = mapped_column(sa.String(320))
    customer_phone: Mapped[str] = mapped_column(sa.String(30))
    party_size: Mapped[int] = mapped_column()
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime)
    status: Mapped[str] = mapped_column(sa.String(30), default="booked", index=True)
    note: Mapped[str | None] = mapped_column(sa.String(500))
    reminder_sent_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    confirmed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
