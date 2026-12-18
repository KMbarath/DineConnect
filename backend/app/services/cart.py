import uuid
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Cart, CartItem, MenuItem, MenuItemAddon, MenuItemImage, MenuItemVariant, SessionGuest, TableSession
from app.models.base import utcnow
from app.services import events
from app.services.pricing import compute_totals, get_settings_row, price_line, q


def get_or_create_cart(db: Session, sess: TableSession, lock: bool = False) -> Cart:
    stmt = select(Cart).where(Cart.session_id == sess.id)
    if lock:
        stmt = stmt.with_for_update()
    cart = db.scalar(stmt)
    if not cart:
        cart = Cart(restaurant_id=sess.restaurant_id, session_id=sess.id)
        db.add(cart)
        try:
            db.flush()
        except Exception:
            db.rollback()
            cart = db.scalar(select(Cart).where(Cart.session_id == sess.id).with_for_update())
        if lock and cart:
            db.refresh(cart)
    return cart


def cart_view(db: Session, cart: Cart) -> dict:
    items = db.scalars(select(CartItem).where(CartItem.cart_id == cart.id).order_by(CartItem.created_at)).all()
    names = {g.id: g.display_name for g in db.scalars(select(SessionGuest).where(SessionGuest.session_id == cart.session_id))}
    lines, subtotal = [], Decimal("0")
    for ci in items:
        try:
            item, variant, addons, unit, total = price_line(db, cart.restaurant_id, ci.menu_item_id, ci.variant_id, ci.addon_ids, ci.quantity)
            available, note = True, None
        except AppError as e:  # item became unavailable: show it, flag it, exclude from total
            item = db.get(MenuItem, ci.menu_item_id)
            variant = db.get(MenuItemVariant, ci.variant_id) if ci.variant_id else None
            addons = [a for a in (db.get(MenuItemAddon, x) for x in (ci.addon_ids or [])) if a]
            unit, total, available, note = Decimal("0"), Decimal("0"), False, e.message
        img = db.scalar(select(MenuItemImage.url).where(MenuItemImage.item_id == ci.menu_item_id).order_by(MenuItemImage.sort_order))
        subtotal += total
        lines.append({
            "id": str(ci.id), "menu_item_id": str(ci.menu_item_id), "name": item.name if item else "Removed dish",
            "image_url": img, "variant_id": str(ci.variant_id) if ci.variant_id else None,
            "variant_name": variant.name if variant else None,
            "addons": [{"id": str(a.id), "name": a.name, "price": str(a.price)} for a in addons],
            "quantity": ci.quantity, "instructions": ci.instructions, "unit_price": str(unit), "line_total": str(total),
            "available": available, "unavailable_reason": note,
            "added_by": names.get(ci.added_by_guest_id, "Guest"), "added_by_guest_id": str(ci.added_by_guest_id) if ci.added_by_guest_id else None,
        })
    t = compute_totals(subtotal, get_settings_row(db, cart.restaurant_id))
    return {"id": str(cart.id), "session_id": str(cart.session_id), "version": cart.version, "items": lines,
            "item_count": sum(l["quantity"] for l in lines),
            "subtotal": str(t.subtotal), "discount": str(t.discount), "service_charge": str(t.service_charge),
            "tax": str(t.tax), "total": str(t.total)}


def _touch(db, sess: TableSession, cart: Cart):
    cart.version += 1
    sess.last_activity_at = utcnow()


def _broadcast(db, sess, cart, event, extra: dict, title=None):
    view = cart_view(db, cart)
    events.session(db, sess.restaurant_id, sess.id, event, {**extra, "cart": view}, title=None)
    events.session(db, sess.restaurant_id, sess.id, "cart_updated", {"cart": view})
    return view


def add_item(db: Session, sess: TableSession, guest: SessionGuest, menu_item_id, variant_id, addon_ids, quantity, instructions):
    cart = get_or_create_cart(db, sess, lock=True)
    item, *_ = price_line(db, sess.restaurant_id, menu_item_id, variant_id, addon_ids, quantity)
    key_addons = sorted(str(a) for a in (addon_ids or []))
    instructions = (instructions or "").strip() or None
    existing = None
    for ci in db.scalars(select(CartItem).where(CartItem.cart_id == cart.id, CartItem.menu_item_id == menu_item_id)):
        if ci.variant_id == variant_id and sorted(str(a) for a in (ci.addon_ids or [])) == key_addons and (ci.instructions or None) == instructions:
            existing = ci
            break
    if existing:
        price_line(db, sess.restaurant_id, menu_item_id, variant_id, addon_ids, existing.quantity + quantity)  # stock check
        existing.quantity += quantity
        ci = existing
    else:
        ci = CartItem(restaurant_id=sess.restaurant_id, cart_id=cart.id, menu_item_id=menu_item_id, variant_id=variant_id,
                      addon_ids=[str(a) for a in (addon_ids or [])], quantity=quantity, instructions=instructions, added_by_guest_id=guest.id)
        db.add(ci)
    db.flush()
    _touch(db, sess, cart)
    view = _broadcast(db, sess, cart, "cart_item_added", {"item_id": str(ci.id), "by": guest.display_name, "by_guest_id": str(guest.id), "name": item.name, "quantity": quantity})
    db.commit()
    return view


def update_item(db: Session, sess: TableSession, guest: SessionGuest, cart_item_id, quantity: int | None, delta: int | None, instructions, has_instructions: bool):
    cart = get_or_create_cart(db, sess, lock=True)
    ci = db.get(CartItem, cart_item_id)
    if not ci or ci.cart_id != cart.id:
        raise AppError(404, "not_found", "That item is no longer in the cart.")
    new_qty = quantity if quantity is not None else ci.quantity + (delta or 0)
    if has_instructions:
        ci.instructions = (instructions or "").strip() or None
    if new_qty <= 0:
        return remove_item(db, sess, guest, cart_item_id)
    if new_qty > 50:
        raise AppError(400, "quantity_too_high", "That's more than we can take in one go. Ask your waiter for large orders.")
    price_line(db, sess.restaurant_id, ci.menu_item_id, ci.variant_id, ci.addon_ids, new_qty)
    ci.quantity = new_qty
    _touch(db, sess, cart)
    view = _broadcast(db, sess, cart, "cart_item_updated", {"item_id": str(ci.id), "by": guest.display_name, "by_guest_id": str(guest.id)})
    db.commit()
    return view


def remove_item(db: Session, sess: TableSession, guest: SessionGuest, cart_item_id):
    cart = get_or_create_cart(db, sess, lock=True)
    ci = db.get(CartItem, cart_item_id)
    if not ci or ci.cart_id != cart.id:
        raise AppError(404, "not_found", "That item is no longer in the cart.")
    mi = db.get(MenuItem, ci.menu_item_id)
    db.delete(ci)
    db.flush()
    _touch(db, sess, cart)
    view = _broadcast(db, sess, cart, "cart_item_removed", {"item_id": str(cart_item_id), "by": guest.display_name, "by_guest_id": str(guest.id), "name": mi.name if mi else ""})
    db.commit()
    return view
