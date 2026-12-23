"""Customer-facing, unauthenticated reads + the table/session entry flow."""
import uuid
from io import BytesIO

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import GuestCtx, StaffCtx, client_ip, current_guest, current_guest_any, tenant_staff
from app.core.errors import AppError
from app.core.security import new_qr_token
from app.database.session import get_db
from app.models import (MenuCategory, MenuItem, MenuItemAddon, MenuItemImage, MenuItemVariant, Restaurant,
                        RestaurantLogo, RestaurantTable, RestaurantWifiSettings, SessionGuest, TableQRCode, TableSession)
from app.schemas.api import ActivationIn, ApproveIn, JoinIn
from app.services import events, sessions as svc
from app.services.pricing import get_settings_row, item_available

router = APIRouter(tags=["customer"])


def restaurant_by_slug(db: Session, slug: str) -> Restaurant:
    r = db.scalar(select(Restaurant).where(Restaurant.slug == slug, Restaurant.deleted_at.is_(None), Restaurant.is_active.is_(True)))
    if not r:
        raise AppError(404, "restaurant_not_found", "We couldn't find that restaurant.")
    return r


def restaurant_out(r: Restaurant) -> dict:
    return {"id": str(r.id), "name": r.name, "slug": r.slug, "tagline": r.tagline, "logo_url": r.logo_url, "cover_url": r.cover_url, "address": r.address, "currency": r.currency}


@router.get("/restaurants/{slug}")
def get_restaurant(slug: str, db: Session = Depends(get_db)):
    return restaurant_out(restaurant_by_slug(db, slug))


@router.get("/media/{asset_id}")
def get_restaurant_logo(asset_id: uuid.UUID, db: Session = Depends(get_db)):
    logo = db.get(RestaurantLogo, asset_id)
    if logo is None:
        raise AppError(404, "image_not_found", "This image could not be found.")
    return Response(
        content=logo.image_data,
        media_type=logo.content_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/restaurants/{slug}/settings")
def public_settings(slug: str, db: Session = Depends(get_db)):
    r = restaurant_by_slug(db, slug)
    s = get_settings_row(db, r.id)
    return {"tax_percent": str(s.tax_percent), "service_charge_percent": str(s.service_charge_percent), "discount_percent": str(s.discount_percent),
            "session_code_length": s.session_code_length, "currency": r.currency}


# ---------------- tables & sessions ----------------
def _table_or_404(db: Session, table_id: uuid.UUID) -> RestaurantTable:
    t = db.get(RestaurantTable, table_id)
    if not t or t.deleted_at or not t.is_active:
        raise AppError(404, "table_not_found", "This table code isn't valid. Please ask your waiter.")
    return t


@router.get("/tables/{table_id}")
def get_table(table_id: uuid.UUID, q: str | None = Query(default=None, description="QR token"), db: Session = Depends(get_db)):
    t = _table_or_404(db, table_id)
    active_qr = db.scalar(select(TableQRCode).where(TableQRCode.table_id == t.id, TableQRCode.is_active.is_(True)))
    if active_qr and q != active_qr.token:  # rotated/old printed codes stop working
        raise AppError(404, "table_not_found", "This QR code is out of date. Please ask your waiter.")
    r = db.get(Restaurant, t.restaurant_id)
    sessions = svc.open_sessions_for_table(db, t.id)
    state = "none"
    if sessions:
        statuses = {session.status for session in sessions}
        state = "pending" if "pending" in statuses else "bill_requested" if statuses == {"bill_requested"} else "active"
    return {"table": {"id": str(t.id), "number": t.number, "label": t.label}, "restaurant": restaurant_out(r),
            # only a coarse state is public — never ids, codes or guests
            "session_state": state}


@router.post("/tables/{table_id}/activation-request", status_code=201)
def activation_request(table_id: uuid.UUID, body: ActivationIn, request: Request, db: Session = Depends(get_db)):
    t = _table_or_404(db, table_id)
    sess, host, token = svc.request_activation(db, t, body.display_name, client_ip(request), body.party_size)
    return {"session_id": str(sess.id), "guest_id": str(host.id), "token": token, "status": sess.status}


@router.post("/sessions/join")
def join_session(body: JoinIn, request: Request, db: Session = Depends(get_db)):
    t = _table_or_404(db, body.table_id)
    sess, guest, token = svc.join(db, t, body.code, body.display_name, client_ip(request))
    return {"session_id": str(sess.id), "guest_id": str(guest.id), "token": token, "status": sess.status}


@router.get("/sessions/{session_id}")
def get_session(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest_any), db: Session = Depends(get_db)):
    if ctx.session.id != session_id:
        raise AppError(403, "forbidden", "You cannot access another table's session.")
    s = ctx.session
    t = db.get(RestaurantTable, s.table_id)
    r = db.get(Restaurant, s.restaurant_id)
    guests = db.scalars(select(SessionGuest).where(SessionGuest.session_id == s.id, SessionGuest.removed_at.is_(None))).all()
    return {"id": str(s.id), "status": s.status, "party_size": s.party_size,
            "tables": svc.assigned_tables(db, s),
            "table": {"id": str(t.id), "number": t.number}, "restaurant": restaurant_out(r),
            "me": {"id": str(ctx.guest.id), "name": ctx.guest.display_name, "role": ctx.guest.role},
            "guests": [{"id": str(g.id), "name": g.display_name, "role": g.role} for g in guests],
            "activated_at": s.activated_at.isoformat() if s.activated_at else None}


@router.post("/sessions/{session_id}/claim-code")
def claim_code(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    """Host reads the one-time code exactly once. Plaintext is not stored in the database."""
    if ctx.session.id != session_id or ctx.guest.role != "host":
        raise AppError(403, "forbidden", "Only the host can view the table code.")
    code = svc.claim_code(ctx.session)
    if not code:
        raise AppError(404, "code_unavailable", "The code was already shown. Use “New code” to generate another.")
    return {"code": code}


@router.post("/sessions/{session_id}/code")
def new_code(session_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    if ctx.session.id != session_id:
        raise AppError(403, "forbidden", "You cannot access another table's session.")
    code, ttl = svc.rotate_code(db, ctx.session, "guest", ctx.guest.id)
    return {"code": code, "expires_in_seconds": ttl}


# ---------------- staff side of the activation flow ----------------
@router.post("/tables/{table_id}/approve-session")
def approve_session(table_id: uuid.UUID, body: ApproveIn, ctx: StaffCtx = Depends(tenant_staff("manager", "waiter")), db: Session = Depends(get_db)):
    t = _table_or_404(db, table_id)
    if t.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "table_not_found", "Table not found.")
    if body.session_id:
        sess = db.get(TableSession, body.session_id)
        if not sess or sess.table_id != t.id or sess.restaurant_id != ctx.restaurant_id:
            raise AppError(404, "not_found", "Session not found.")
    else:
        pending = db.scalars(
            select(TableSession).where(TableSession.table_id == t.id, TableSession.status == "pending")
        ).all()
        if len(pending) > 1:
            raise AppError(409, "session_id_required", "Choose which party's request to handle.")
        sess = pending[0] if pending else None
    if not sess or sess.status != "pending":
        raise AppError(409, "not_pending", "There's no pending request for this table.")
    if not body.approve:
        svc.reject(db, sess, ctx.user.id)
        return {"status": "rejected"}
    code, ttl = svc.approve(db, sess, t, ctx.user.id, body.table_ids)
    return {"status": "active", "session_id": str(sess.id), "code": code, "expires_in_seconds": ttl}


@router.post("/sessions/{session_id}/close")
def close_session(session_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff("manager", "waiter")), db: Session = Depends(get_db)):
    from app.models import Bill, Order
    from app.services.orders import ACTIVE

    sess = db.get(TableSession, session_id)
    if not sess or sess.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    bill = db.scalar(select(Bill).where(Bill.session_id == sess.id))
    active_orders = db.scalar(select(func.count()).select_from(Order).where(Order.session_id == sess.id, Order.status.in_(ACTIVE)))
    paid = bool(bill and bill.status == "paid")
    has_orders = bool(db.scalar(select(func.count()).select_from(Order).where(Order.session_id == sess.id, Order.status != "cancelled")))
    if sess.status == "pending":
        reason = "rejected"
    elif not paid and has_orders and ctx.role != "manager":
        raise AppError(409, "unpaid", "The bill isn't paid yet. A manager can close an unpaid table.")
    elif active_orders:
        raise AppError(409, "orders_in_progress", f"{active_orders} order(s) are still in progress. Serve or cancel them first.")
    svc.close_session(db, sess, "paid" if paid else "closed_by_staff", "staff", ctx.user.id)
    db.commit()
    return {"status": "closed"}


@router.post("/sessions/{session_id}/staff-code")
def staff_new_code(session_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff("manager", "waiter")), db: Session = Depends(get_db)):
    sess = db.get(TableSession, session_id)
    if not sess or sess.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "not_found", "Session not found.")
    code, ttl = svc.rotate_code(db, sess, "staff", ctx.user.id)
    return {"code": code, "expires_in_seconds": ttl}


@router.get("/tables/{table_id}/qr")
def table_qr(table_id: uuid.UUID, request: Request, base_url: str | None = None, ctx: StaffCtx = Depends(tenant_staff("owner", "manager", "waiter")), db: Session = Depends(get_db)):
    import qrcode

    t = _table_or_404(db, table_id)
    if t.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "table_not_found", "Table not found.")
    r = db.get(Restaurant, t.restaurant_id)
    row = db.scalar(select(TableQRCode).where(TableQRCode.table_id == t.id, TableQRCode.is_active.is_(True)))
    if not row:
        row = TableQRCode(restaurant_id=t.restaurant_id, table_id=t.id, token=new_qr_token())
        db.add(row)
        db.commit()
    base = (base_url or request.headers.get("origin") or "http://localhost:3000").rstrip("/")
    url = f"{base}/r/{r.slug}/table/{t.id}?q={row.token}"
    img = qrcode.make(url)
    buf = BytesIO()
    img.save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png", headers={"X-Table-Url": url, "Access-Control-Expose-Headers": "X-Table-Url"})


@router.get("/tables/{table_id}/nfc-url")
def table_nfc(table_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff("owner")), db: Session = Depends(get_db), base_url: str = "http://localhost:3000"):
    t = _table_or_404(db, table_id)
    if t.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "table_not_found", "Table not found.")
    r = db.get(Restaurant, t.restaurant_id)
    row = db.scalar(select(TableQRCode).where(TableQRCode.table_id == t.id, TableQRCode.is_active.is_(True)))
    if not row:
        row = TableQRCode(restaurant_id=t.restaurant_id, table_id=t.id, token=new_qr_token())
        db.add(row)
        db.commit()
    return {"url": f"{base_url.rstrip('/')}/r/{r.slug}/table/{t.id}?q={row.token}"}


@router.post("/tables/{table_id}/qr/rotate")
def rotate_qr(table_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff("owner")), db: Session = Depends(get_db)):
    from app.models.base import utcnow

    t = _table_or_404(db, table_id)
    if t.restaurant_id != ctx.restaurant_id:
        raise AppError(404, "table_not_found", "Table not found.")
    for old in db.scalars(select(TableQRCode).where(TableQRCode.table_id == t.id, TableQRCode.is_active.is_(True))):
        old.is_active, old.revoked_at = False, utcnow()
    db.add(TableQRCode(restaurant_id=t.restaurant_id, table_id=t.id, token=new_qr_token()))
    events.audit(db, "table.qr_rotated", restaurant_id=t.restaurant_id, actor_type="staff", actor_id=ctx.user.id, entity="restaurant_table", entity_id=t.id)
    db.commit()
    return {"status": "rotated"}


# ---------------- menu (public read) ----------------
def _item_out(db: Session, it: MenuItem, detail: bool = False) -> dict:
    ok, why = item_available(db, it)
    imgs = [i.url for i in db.scalars(select(MenuItemImage).where(MenuItemImage.item_id == it.id).order_by(MenuItemImage.sort_order))]
    out = {"id": str(it.id), "category_id": str(it.category_id), "name": it.name, "description": it.description, "price": str(it.price),
           "image_url": imgs[0] if imgs else None, "images": imgs, "is_veg": it.is_veg, "spice_level": it.spice_level, "prep_time_minutes": it.prep_time_minutes,
           "is_popular": it.is_popular, "is_bestseller": it.is_bestseller, "is_featured": it.is_featured, "available": ok, "unavailable_reason": why,
           "ingredients": it.ingredients or [], "allergens": it.allergens or []}
    out["variants"] = [{"id": str(v.id), "name": v.name, "price_delta": str(v.price_delta), "is_default": v.is_default} for v in db.scalars(select(MenuItemVariant).where(MenuItemVariant.item_id == it.id))]
    out["addons"] = [{"id": str(a.id), "name": a.name, "price": str(a.price)} for a in db.scalars(select(MenuItemAddon).where(MenuItemAddon.item_id == it.id, MenuItemAddon.is_available.is_(True)))]
    if detail and it.pairs_with:
        recs = [db.get(MenuItem, uuid.UUID(str(x))) for x in it.pairs_with]
        out["recommended"] = [_item_out(db, r) for r in recs if r and not r.deleted_at and r.restaurant_id == it.restaurant_id]
    return out


@router.get("/menu/categories")
def menu_categories(restaurant: str, db: Session = Depends(get_db)):
    r = restaurant_by_slug(db, restaurant)
    rows = db.scalars(select(MenuCategory).where(MenuCategory.restaurant_id == r.id, MenuCategory.is_active.is_(True), MenuCategory.deleted_at.is_(None)).order_by(MenuCategory.sort_order, MenuCategory.name)).all()
    return {"data": [{"id": str(c.id), "name": c.name, "slug": c.slug} for c in rows]}


@router.get("/menu/items")
def menu_items(restaurant: str, category: str | None = None, q: str | None = Query(default=None, max_length=80), veg: bool | None = None,
               spice_max: int | None = Query(default=None, ge=0, le=3), featured: bool | None = None, popular: bool | None = None,
               sort: str = "recommended", page: int = Query(default=1, ge=1), page_size: int = Query(default=100, ge=1, le=200), db: Session = Depends(get_db)):
    r = restaurant_by_slug(db, restaurant)
    stmt = select(MenuItem).join(MenuCategory, MenuCategory.id == MenuItem.category_id).where(
        MenuItem.restaurant_id == r.id, MenuItem.deleted_at.is_(None), MenuCategory.is_active.is_(True), MenuCategory.deleted_at.is_(None))
    if category:
        stmt = stmt.where(or_(MenuCategory.slug == category, MenuCategory.id == _maybe_uuid(category)))
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(MenuItem.name).like(like), func.lower(MenuItem.description).like(like)))
    if veg is not None:
        stmt = stmt.where(MenuItem.is_veg.is_(veg))
    if spice_max is not None:
        stmt = stmt.where(MenuItem.spice_level <= spice_max)
    if featured:
        stmt = stmt.where(MenuItem.is_featured.is_(True))
    if popular:
        stmt = stmt.where(or_(MenuItem.is_popular.is_(True), MenuItem.is_bestseller.is_(True)))
    order = {"price_asc": [MenuItem.price], "price_desc": [MenuItem.price.desc()], "name": [MenuItem.name], "prep_time": [MenuItem.prep_time_minutes]}.get(sort, [MenuCategory.sort_order, MenuItem.sort_order, MenuItem.name])
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    items = db.scalars(stmt.order_by(*order).offset((page - 1) * page_size).limit(page_size)).all()
    return {"data": [_item_out(db, i) for i in items], "page": page, "page_size": page_size, "total": total}


def _maybe_uuid(v: str):
    try:
        return uuid.UUID(v)
    except ValueError:
        return None


@router.get("/menu/items/{item_id}")
def menu_item(item_id: uuid.UUID, restaurant: str, db: Session = Depends(get_db)):
    r = restaurant_by_slug(db, restaurant)
    it = db.get(MenuItem, item_id)
    if not it or it.restaurant_id != r.id or it.deleted_at:
        raise AppError(404, "item_not_found", "That dish isn't on the menu.")
    return _item_out(db, it, detail=True)


@router.get("/menu")
def full_menu(restaurant: str, db: Session = Depends(get_db)):
    cats = menu_categories(restaurant, db)["data"]
    items = menu_items(restaurant=restaurant, category=None, q=None, veg=None, spice_max=None, featured=None, popular=None, sort="recommended", page=1, page_size=200, db=db)["data"]
    return {"categories": cats, "items": items, "featured": [i for i in items if i["is_featured"]]}


# ---------------- wifi ----------------
@router.get("/restaurants/{restaurant_id}/wifi")
def wifi(restaurant_id: uuid.UUID, ctx: GuestCtx = Depends(current_guest), db: Session = Depends(get_db)):
    if ctx.restaurant_id != restaurant_id:  # a guest can only see their own restaurant's Wi-Fi
        raise AppError(403, "forbidden", "You can only view Wi-Fi details for the restaurant you're dining in.")
    w = db.scalar(select(RestaurantWifiSettings).where(RestaurantWifiSettings.restaurant_id == restaurant_id))
    if not w or not w.is_enabled:
        raise AppError(404, "wifi_unavailable", "This restaurant hasn't shared Wi-Fi details.")
    return {"ssid": w.ssid, "password": w.password, "security": w.security, "instructions": w.instructions}
