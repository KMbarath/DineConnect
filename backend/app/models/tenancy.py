import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimeMixin, UTCDateTime, fk, JSONType


class Restaurant(Base, IdMixin, TimeMixin, SoftDeleteMixin):
    __tablename__ = "restaurants"
    name: Mapped[str] = mapped_column(sa.String(200))
    slug: Mapped[str] = mapped_column(sa.String(100), unique=True, index=True)
    tagline: Mapped[str | None] = mapped_column(sa.String(300))
    logo_url: Mapped[str | None] = mapped_column(sa.String(500))
    cover_url: Mapped[str | None] = mapped_column(sa.String(500))
    address: Mapped[str | None] = mapped_column(sa.String(500))
    fssai_number: Mapped[str | None] = mapped_column(sa.String(14))
    gstin: Mapped[str | None] = mapped_column(sa.String(15))
    currency: Mapped[str] = mapped_column(sa.String(3), default="INR")
    timezone: Mapped[str] = mapped_column(sa.String(64), default="Asia/Kolkata")
    is_active: Mapped[bool] = mapped_column(default=True)


class RestaurantLogo(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "restaurant_logos"
    __table_args__ = (
        sa.UniqueConstraint("restaurant_id", name="uq_restaurant_logo_restaurant"),
    )

    content_type: Mapped[str] = mapped_column(sa.String(32))
    image_data: Mapped[bytes] = mapped_column(sa.LargeBinary)


class User(Base, IdMixin, TimeMixin, SoftDeleteMixin):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(sa.String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(sa.String(255))
    full_name: Mapped[str] = mapped_column(sa.String(200))
    is_active: Mapped[bool] = mapped_column(default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Role(Base, IdMixin, TimeMixin):
    __tablename__ = "roles"
    name: Mapped[str] = mapped_column(sa.String(50), unique=True)
    description: Mapped[str | None] = mapped_column(sa.String(200))


class UserRole(Base):
    """Platform-wide roles (e.g. super_admin)."""

    __tablename__ = "user_roles"
    user_id: Mapped[uuid.UUID] = mapped_column(
        sa.Uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[uuid.UUID] = mapped_column(
        sa.Uuid, sa.ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True
    )


class RestaurantStaff(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "restaurant_staff"
    __table_args__ = (sa.UniqueConstraint("user_id", "restaurant_id", name="uq_staff_user_restaurant"),)
    user_id: Mapped[uuid.UUID] = fk("users.id")
    role_id: Mapped[uuid.UUID] = fk("roles.id", ondelete="RESTRICT")
    is_active: Mapped[bool] = mapped_column(default=True)


class RestaurantTable(Base, IdMixin, TimeMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "restaurant_tables"
    __table_args__ = (sa.UniqueConstraint("restaurant_id", "number", name="uq_table_number"),)
    number: Mapped[int] = mapped_column(sa.Integer)
    label: Mapped[str | None] = mapped_column(sa.String(100))
    capacity: Mapped[int] = mapped_column(default=4)
    is_active: Mapped[bool] = mapped_column(default=True)
    order_counter: Mapped[int] = mapped_column(default=0)


class TableQRCode(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "table_qr_codes"
    table_id: Mapped[uuid.UUID] = fk("restaurant_tables.id")
    token: Mapped[str] = mapped_column(sa.String(64), unique=True, index=True)
    is_active: Mapped[bool] = mapped_column(default=True)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class RestaurantSettings(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "restaurant_settings"
    __table_args__ = (sa.UniqueConstraint("restaurant_id", name="uq_settings_restaurant"),)
    tax_percent: Mapped[Decimal] = mapped_column(sa.Numeric(5, 2), default=Decimal("5.00"))
    service_charge_percent: Mapped[Decimal] = mapped_column(sa.Numeric(5, 2), default=Decimal("0"))
    discount_percent: Mapped[Decimal] = mapped_column(sa.Numeric(5, 2), default=Decimal("0"))
    session_code_length: Mapped[int] = mapped_column(default=6)
    session_code_ttl_minutes: Mapped[int] = mapped_column(default=15)
    session_idle_expiry_hours: Mapped[int] = mapped_column(default=6)
    sound_enabled: Mapped[bool] = mapped_column(default=True)
    online_orders_enabled: Mapped[bool] = mapped_column(default=True, server_default=sa.true())
    online_hours: Mapped[dict | None] = mapped_column(JSONType)
    extra: Mapped[dict | None] = mapped_column(JSONType)


class RestaurantWifiSettings(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "restaurant_wifi_settings"
    __table_args__ = (sa.UniqueConstraint("restaurant_id", name="uq_wifi_restaurant"),)
    ssid: Mapped[str] = mapped_column(sa.String(100))
    password: Mapped[str | None] = mapped_column(sa.String(200))
    security: Mapped[str] = mapped_column(sa.String(20), default="WPA2")
    instructions: Mapped[str | None] = mapped_column(sa.Text)
    is_enabled: Mapped[bool] = mapped_column(default=True)
