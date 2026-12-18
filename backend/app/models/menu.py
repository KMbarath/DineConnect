import uuid
from datetime import time
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimeMixin, fk, JSONType


class MenuCategory(Base, IdMixin, TimeMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "menu_categories"
    __table_args__ = (sa.UniqueConstraint("restaurant_id", "slug", name="uq_category_slug"),)
    name: Mapped[str] = mapped_column(sa.String(100))
    slug: Mapped[str] = mapped_column(sa.String(100))
    sort_order: Mapped[int] = mapped_column(default=0)
    is_active: Mapped[bool] = mapped_column(default=True)


class MenuItem(Base, IdMixin, TimeMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "menu_items"
    category_id: Mapped[uuid.UUID] = fk("menu_categories.id", ondelete="RESTRICT")
    name: Mapped[str] = mapped_column(sa.String(200))
    description: Mapped[str | None] = mapped_column(sa.Text)
    price: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2))
    ingredients: Mapped[list | None] = mapped_column(JSONType)
    allergens: Mapped[list | None] = mapped_column(JSONType)
    is_veg: Mapped[bool] = mapped_column(default=True)
    spice_level: Mapped[int] = mapped_column(default=0)  # 0-3
    prep_time_minutes: Mapped[int] = mapped_column(default=15)
    is_popular: Mapped[bool] = mapped_column(default=False)
    is_bestseller: Mapped[bool] = mapped_column(default=False)
    is_featured: Mapped[bool] = mapped_column(default=False)
    is_available: Mapped[bool] = mapped_column(default=True)
    stock_quantity: Mapped[int | None] = mapped_column()  # NULL = untracked
    low_stock_threshold: Mapped[int | None] = mapped_column()
    sort_order: Mapped[int] = mapped_column(default=0)
    pairs_with: Mapped[list | None] = mapped_column(JSONType)  # recommended item ids


class MenuItemImage(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "menu_item_images"
    item_id: Mapped[uuid.UUID] = fk("menu_items.id")
    url: Mapped[str] = mapped_column(sa.String(500))
    alt: Mapped[str | None] = mapped_column(sa.String(200))
    sort_order: Mapped[int] = mapped_column(default=0)


class MenuItemVariant(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "menu_item_variants"
    item_id: Mapped[uuid.UUID] = fk("menu_items.id")
    name: Mapped[str] = mapped_column(sa.String(100))
    price_delta: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2), default=Decimal("0"))
    is_default: Mapped[bool] = mapped_column(default=False)


class MenuItemAddon(Base, IdMixin, TimeMixin, TenantMixin):
    __tablename__ = "menu_item_addons"
    item_id: Mapped[uuid.UUID] = fk("menu_items.id")
    name: Mapped[str] = mapped_column(sa.String(100))
    price: Mapped[Decimal] = mapped_column(sa.Numeric(10, 2), default=Decimal("0"))
    is_available: Mapped[bool] = mapped_column(default=True)


class MenuItemAvailability(Base, IdMixin, TimeMixin, TenantMixin):
    """Optional time windows (e.g. breakfast only). No rows = always on."""

    __tablename__ = "menu_item_availability"
    item_id: Mapped[uuid.UUID] = fk("menu_items.id")
    day_of_week: Mapped[int] = mapped_column()  # 0=Mon
    start_time: Mapped[time] = mapped_column(sa.Time)
    end_time: Mapped[time] = mapped_column(sa.Time)
