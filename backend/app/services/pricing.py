"""All money math lives here. Frontend numbers are never trusted."""
from dataclasses import dataclass
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (MenuItem, MenuItemAddon, MenuItemAvailability, MenuItemVariant,
                        Restaurant, RestaurantSettings)

TWO = Decimal("0.01")


def q(x: Decimal) -> Decimal:
    return Decimal(x).quantize(TWO, rounding=ROUND_HALF_UP)


@dataclass
class Totals:
    subtotal: Decimal
    discount: Decimal
    service_charge: Decimal
    tax: Decimal
    total: Decimal


def get_settings_row(db: Session, restaurant_id) -> RestaurantSettings:
    s = db.scalar(select(RestaurantSettings).where(RestaurantSettings.restaurant_id == restaurant_id))
    if not s:
        s = RestaurantSettings(restaurant_id=restaurant_id)
        db.add(s)
        db.flush()
    return s


def compute_totals(subtotal: Decimal, s: RestaurantSettings) -> Totals:
    """discount -> service charge on discounted base -> tax on (discounted base + service charge)."""
    subtotal = q(subtotal)
    discount = q(subtotal * s.discount_percent / 100)
    base = subtotal - discount
    service = q(base * s.service_charge_percent / 100)
    tax = q((base + service) * s.tax_percent / 100)
    return Totals(subtotal, discount, service, tax, q(base + service + tax))


def item_available(db: Session, item: MenuItem, qty: int = 1) -> tuple[bool, str | None]:
    if item.deleted_at or not item.is_available:
        return False, "Currently unavailable"
    if item.stock_quantity is not None and item.stock_quantity < qty:
        return False, "Sold out" if item.stock_quantity <= 0 else f"Only {item.stock_quantity} left"
    windows = db.scalars(select(MenuItemAvailability).where(MenuItemAvailability.item_id == item.id)).all()
    if windows:
        r = db.get(Restaurant, item.restaurant_id)
        now = datetime.now(ZoneInfo(r.timezone if r else "UTC"))
        ok = any(w.day_of_week == now.weekday() and w.start_time <= now.time() <= w.end_time for w in windows)
        if not ok:
            return False, "Not served right now"
    return True, None


def price_line(db: Session, restaurant_id, menu_item_id, variant_id, addon_ids, quantity: int):
    """Returns (item, variant, addons, unit_price, line_total). Validates tenant + availability."""
    item = db.get(MenuItem, menu_item_id)
    if not item or item.restaurant_id != restaurant_id or item.deleted_at:
        raise AppError(404, "item_not_found", "That dish isn't on this restaurant's menu.")
    ok, why = item_available(db, item, quantity)
    if not ok:
        raise AppError(409, "item_unavailable", f"{item.name}: {why}.", {"item_id": str(item.id)})
    variant = None
    unit = item.price
    if variant_id:
        variant = db.get(MenuItemVariant, variant_id)
        if not variant or variant.item_id != item.id:
            raise AppError(400, "bad_variant", f"Invalid option for {item.name}.")
        unit += variant.price_delta
    addons = []
    for aid in addon_ids or []:
        a = db.get(MenuItemAddon, aid)
        if not a or a.item_id != item.id or not a.is_available:
            raise AppError(400, "bad_addon", f"Invalid add-on for {item.name}.")
        addons.append(a)
        unit += a.price
    unit = q(unit)
    return item, variant, addons, unit, q(unit * quantity)
