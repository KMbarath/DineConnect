"""Owner-managed restaurant configuration: menu, tables, staff, settings and Wi-Fi."""
import base64
import binascii
import re
import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import StaffCtx, require_roles, tenant_staff
from app.core.errors import AppError
from app.core.security import hash_password, new_qr_token
from app.database.session import get_db
from app.models import (MenuCategory, MenuItem, MenuItemAddon, MenuItemImage, MenuItemVariant, Restaurant, RestaurantSettings,
                        RestaurantLogo, RestaurantReservation, RestaurantStaff, RestaurantTable, RestaurantWifiSettings, Role, TableQRCode, User, UserRole, OPEN_STATUSES, TableSession)
from app.models.base import utcnow
from app.schemas.api import (CategoryIn, ItemIn, OnlineOrderSettingsIn, RestaurantIn, RestaurantLogoUploadIn, RestaurantPatchIn, SettingsIn, StaffIn, StaffPatchIn, TableIn, WifiIn)
from app.services import events
from app.services.pricing import get_settings_row

router = APIRouter(prefix="/manage", tags=["management"])
MGR = ("owner", "manager")
OWNER = ("owner",)


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "item"


# ---------- categories ----------
def _cat_out(c): return {"id": str(c.id), "name": c.name, "slug": c.slug, "sort_order": c.sort_order, "is_active": c.is_active}


@router.get("/categories")
def categories(ctx: StaffCtx = Depends(tenant_staff(*MGR, "waiter", "kitchen")), db: Session = Depends(get_db)):
    rows = db.scalars(select(MenuCategory).where(MenuCategory.restaurant_id == ctx.restaurant_id, MenuCategory.deleted_at.is_(None)).order_by(MenuCategory.sort_order)).all()
    return {"data": [_cat_out(c) for c in rows]}


@router.post("/categories", status_code=201)
def create_category(body: CategoryIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    slug, n = slugify(body.name), 1
    while db.scalar(select(MenuCategory.id).where(MenuCategory.restaurant_id == ctx.restaurant_id, MenuCategory.slug == slug)):
        n += 1
        slug = f"{slugify(body.name)}-{n}"
    c = MenuCategory(restaurant_id=ctx.restaurant_id, name=body.name, slug=slug, sort_order=body.sort_order, is_active=body.is_active)
    db.add(c)
    db.commit()
    return _cat_out(c)


def _own(db, model, id_, ctx):
    o = db.get(model, id_)
    if not o or o.restaurant_id != ctx.restaurant_id or getattr(o, "deleted_at", None):
        raise AppError(404, "not_found", "Not found.")
    return o


@router.put("/categories/{cid}")
def update_category(cid: uuid.UUID, body: CategoryIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    c = _own(db, MenuCategory, cid, ctx)
    c.name, c.sort_order, c.is_active = body.name, body.sort_order, body.is_active
    db.commit()
    return _cat_out(c)


@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    c = _own(db, MenuCategory, cid, ctx)
    if db.scalar(select(func.count()).select_from(MenuItem).where(MenuItem.category_id == c.id, MenuItem.deleted_at.is_(None))):
        raise AppError(409, "category_in_use", "Move or delete this category's dishes first.")
    c.deleted_at = utcnow()
    db.commit()


# ---------- items ----------
def _item_row(db, i: MenuItem) -> dict:
    img = db.scalar(select(MenuItemImage.url).where(MenuItemImage.item_id == i.id).order_by(MenuItemImage.sort_order))
    return {"id": str(i.id), "category_id": str(i.category_id), "name": i.name, "description": i.description, "price": str(i.price), "image_url": img,
            "ingredients": i.ingredients or [], "allergens": i.allergens or [], "is_veg": i.is_veg, "spice_level": i.spice_level, "prep_time_minutes": i.prep_time_minutes,
            "is_popular": i.is_popular, "is_bestseller": i.is_bestseller, "is_featured": i.is_featured, "is_available": i.is_available, "stock_quantity": i.stock_quantity,
            "sort_order": i.sort_order, "pairs_with": i.pairs_with or [],
            "variants": [{"id": str(v.id), "name": v.name, "price_delta": str(v.price_delta), "is_default": v.is_default} for v in db.scalars(select(MenuItemVariant).where(MenuItemVariant.item_id == i.id))],
            "addons": [{"id": str(a.id), "name": a.name, "price": str(a.price)} for a in db.scalars(select(MenuItemAddon).where(MenuItemAddon.item_id == i.id))]}


@router.get("/items")
def items(ctx: StaffCtx = Depends(tenant_staff(*MGR, "waiter", "kitchen")), db: Session = Depends(get_db)):
    rows = db.scalars(select(MenuItem).where(MenuItem.restaurant_id == ctx.restaurant_id, MenuItem.deleted_at.is_(None)).order_by(MenuItem.name)).all()
    return {"data": [_item_row(db, i) for i in rows]}


def _apply_item(db, i: MenuItem, body: ItemIn, ctx):
    cat = db.get(MenuCategory, body.category_id)
    if not cat or cat.restaurant_id != ctx.restaurant_id:
        raise AppError(400, "bad_category", "Choose a category from your menu.")
    data = body.model_dump(exclude={"image_url", "variants", "addons", "pairs_with"})
    for k, v in data.items():
        setattr(i, k, v)
    i.pairs_with = [str(x) for x in body.pairs_with]
    db.flush()
    if body.image_url is not None:
        db.query(MenuItemImage).filter(MenuItemImage.item_id == i.id).delete()
        if body.image_url:
            db.add(MenuItemImage(restaurant_id=i.restaurant_id, item_id=i.id, url=body.image_url, alt=i.name))
    if body.variants is not None:
        db.query(MenuItemVariant).filter(MenuItemVariant.item_id == i.id).delete()
        for v in body.variants:
            db.add(MenuItemVariant(restaurant_id=i.restaurant_id, item_id=i.id, **v.model_dump()))
    if body.addons is not None:
        db.query(MenuItemAddon).filter(MenuItemAddon.item_id == i.id).delete()
        for a in body.addons:
            db.add(MenuItemAddon(restaurant_id=i.restaurant_id, item_id=i.id, **a.model_dump()))


@router.post("/items", status_code=201)
def create_item(body: ItemIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    i = MenuItem(restaurant_id=ctx.restaurant_id, category_id=body.category_id, name=body.name, price=body.price)
    db.add(i)
    _apply_item(db, i, body, ctx)
    events.audit(db, "menu.item_created", restaurant_id=ctx.restaurant_id, actor_type="staff", actor_id=ctx.user.id, entity="menu_item", entity_id=i.id)
    db.commit()
    return _item_row(db, i)


@router.put("/items/{iid}")
def update_item(iid: uuid.UUID, body: ItemIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    i = _own(db, MenuItem, iid, ctx)
    _apply_item(db, i, body, ctx)
    db.commit()
    return _item_row(db, i)


@router.patch("/items/{iid}/availability")
def set_availability(iid: uuid.UUID, body: dict, ctx: StaffCtx = Depends(tenant_staff(*MGR, "kitchen")), db: Session = Depends(get_db)):
    i = _own(db, MenuItem, iid, ctx)
    if "is_available" in body:
        i.is_available = bool(body["is_available"])
    if "stock_quantity" in body:
        v = body["stock_quantity"]
        if v is not None and (not isinstance(v, int) or v < 0):
            raise AppError(400, "bad_stock", "Stock must be a whole number, 0 or more.")
        i.stock_quantity = v
    db.commit()
    return _item_row(db, i)


@router.delete("/items/{iid}", status_code=204)
def delete_item(iid: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    _own(db, MenuItem, iid, ctx).deleted_at = utcnow()
    db.commit()


# ---------- tables ----------
def _tbl(t): return {"id": str(t.id), "number": t.number, "label": t.label, "capacity": t.capacity, "is_active": t.is_active}


@router.get("/tables")
def tables(ctx: StaffCtx = Depends(tenant_staff(*MGR, "waiter")), db: Session = Depends(get_db)):
    return {"data": [_tbl(t) for t in db.scalars(select(RestaurantTable).where(RestaurantTable.restaurant_id == ctx.restaurant_id, RestaurantTable.deleted_at.is_(None)).order_by(RestaurantTable.number))]}


@router.post("/tables", status_code=201)
def create_table(body: TableIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    existing = db.scalar(select(RestaurantTable).where(
        RestaurantTable.restaurant_id == ctx.restaurant_id,
        RestaurantTable.number == body.number,
    ).with_for_update())
    if existing and existing.deleted_at is None:
        raise AppError(409, "table_exists", f"Table {body.number} already exists.")
    if existing:
        existing.deleted_at = None
        existing.is_active = True
        existing.label = body.label
        existing.capacity = body.capacity
        for old_qr in db.scalars(select(TableQRCode).where(TableQRCode.table_id == existing.id, TableQRCode.is_active.is_(True))):
            old_qr.is_active, old_qr.revoked_at = False, utcnow()
        db.add(TableQRCode(restaurant_id=ctx.restaurant_id, table_id=existing.id, token=new_qr_token()))
        db.commit()
        return _tbl(existing)
    t = RestaurantTable(restaurant_id=ctx.restaurant_id, **body.model_dump())
    db.add(t)
    db.flush()
    db.add(TableQRCode(restaurant_id=ctx.restaurant_id, table_id=t.id, token=new_qr_token()))
    db.commit()
    return _tbl(t)


@router.put("/tables/{tid}")
def update_table(tid: uuid.UUID, body: TableIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    t = _own(db, RestaurantTable, tid, ctx)
    largest_reservation = db.scalar(select(func.max(RestaurantReservation.party_size)).where(
        RestaurantReservation.table_id == t.id,
        RestaurantReservation.status.in_(("booked", "restaurant_confirmed", "awaiting_confirmation", "confirmed", "checked_in")),
        RestaurantReservation.ends_at > utcnow(),
    ))
    if largest_reservation and body.capacity < largest_reservation:
        raise AppError(409, "table_reserved", "This table's capacity can't be reduced below its upcoming reservation size.")
    t.label, t.capacity = body.label, body.capacity
    db.commit()
    return _tbl(t)


@router.delete("/tables/{tid}", status_code=204)
def delete_table(tid: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    t = _own(db, RestaurantTable, tid, ctx)
    if db.scalar(select(TableSession.id).where(TableSession.table_id == t.id, TableSession.status.in_(OPEN_STATUSES))):
        raise AppError(409, "table_in_use", "This table has a live session. Close it first.")
    if db.scalar(select(RestaurantReservation.id).where(
        RestaurantReservation.table_id == t.id,
        RestaurantReservation.status.in_(("booked", "restaurant_confirmed", "awaiting_confirmation", "confirmed", "checked_in")),
        RestaurantReservation.ends_at > utcnow(),
    )):
        raise AppError(409, "table_reserved", "This table has an upcoming reservation. Complete or cancel it first.")
    t.deleted_at, t.is_active = utcnow(), False
    for qr in db.scalars(select(TableQRCode).where(TableQRCode.table_id == t.id, TableQRCode.is_active.is_(True))):
        qr.is_active, qr.revoked_at = False, utcnow()
    db.commit()


# ---------- staff ----------
def _role(db, name) -> Role:
    return db.scalar(select(Role).where(Role.name == name))


@router.get("/staff")
def list_staff(ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    rows = db.execute(select(RestaurantStaff, User, Role.name).join(User, User.id == RestaurantStaff.user_id).join(Role, Role.id == RestaurantStaff.role_id).where(RestaurantStaff.restaurant_id == ctx.restaurant_id)).all()
    return {"data": [{"id": str(s.id), "user_id": str(u.id), "email": u.email, "full_name": u.full_name, "role": r, "is_active": s.is_active} for s, u, r in rows]}


@router.post("/staff", status_code=201)
def create_staff(body: StaffIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    if body.role == "owner":
        raise AppError(403, "forbidden", "The restaurant owner account is created during setup.")
    email = body.email.lower()
    user = db.scalar(select(User).where(User.email == email))
    if user and db.scalar(select(RestaurantStaff.id).where(RestaurantStaff.user_id == user.id, RestaurantStaff.restaurant_id == ctx.restaurant_id)):
        raise AppError(409, "staff_exists", "That person is already on your team.")
    if not user:
        user = User(email=email, full_name=body.full_name, password_hash=hash_password(body.password))
        db.add(user)
        db.flush()
    elif user.deleted_at:
        user.deleted_at = None
        user.is_active = True
        user.full_name = body.full_name
        user.password_hash = hash_password(body.password)
    db.add(RestaurantStaff(restaurant_id=ctx.restaurant_id, user_id=user.id, role_id=_role(db, body.role).id))
    events.audit(db, "staff.created", restaurant_id=ctx.restaurant_id, actor_type="staff", actor_id=ctx.user.id, entity="user", entity_id=user.id, meta={"role": body.role})
    db.commit()
    return {"id": str(user.id), "email": email, "role": body.role}


@router.patch("/staff/{staff_id}")
def patch_staff(staff_id: uuid.UUID, body: StaffPatchIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    s = _own(db, RestaurantStaff, staff_id, ctx)
    current_role = db.scalar(select(Role.name).where(Role.id == s.role_id))
    if current_role == "owner" and (body.role not in (None, "owner") or body.is_active is False):
        raise AppError(403, "forbidden", "The restaurant owner role and account cannot be changed here.")
    if s.user_id == ctx.user.id and (body.is_active is False or (body.role and body.role != ctx.role)):
        raise AppError(400, "self_change", "You can't change your own role or deactivate yourself.")
    if body.role:
        if body.role == "owner" and current_role != "owner":
            raise AppError(403, "forbidden", "The restaurant owner role is assigned during setup.")
        s.role_id = _role(db, body.role).id
    if body.is_active is not None:
        s.is_active = body.is_active
    if body.password:
        db.get(User, s.user_id).password_hash = hash_password(body.password)
    events.audit(db, "staff.updated", restaurant_id=ctx.restaurant_id, actor_type="staff", actor_id=ctx.user.id, entity="restaurant_staff", entity_id=s.id)
    db.commit()
    return {"status": "updated"}


@router.delete("/staff/{staff_id}", status_code=204)
def delete_staff(staff_id: uuid.UUID, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    staff = _own(db, RestaurantStaff, staff_id, ctx)
    role = db.scalar(select(Role.name).where(Role.id == staff.role_id))
    if role == "owner":
        raise AppError(403, "owner_protected", "The restaurant owner account cannot be deleted here.")
    if staff.user_id == ctx.user.id:
        raise AppError(400, "self_delete", "You can't delete your own account.")

    user = db.get(User, staff.user_id)
    other_membership = db.scalar(
        select(RestaurantStaff.id).where(
            RestaurantStaff.user_id == staff.user_id,
            RestaurantStaff.id != staff.id,
            RestaurantStaff.is_active.is_(True),
        )
    )
    platform_role = db.scalar(
        select(Role.name).join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == staff.user_id, Role.name == "super_admin")
    )
    events.audit(
        db, "staff.deleted", restaurant_id=ctx.restaurant_id, actor_type="staff",
        actor_id=ctx.user.id, entity="restaurant_staff", entity_id=staff.id,
        meta={"role": role},
    )
    db.delete(staff)
    if not other_membership and not platform_role:
        user.is_active = False
        user.deleted_at = utcnow()
    db.commit()


# ---------- settings & wifi ----------
def _settings_out(s: RestaurantSettings): return {"tax_percent": str(s.tax_percent), "service_charge_percent": str(s.service_charge_percent), "discount_percent": str(s.discount_percent), "session_code_length": s.session_code_length, "session_code_ttl_minutes": s.session_code_ttl_minutes, "session_idle_expiry_hours": s.session_idle_expiry_hours, "online_orders_enabled": s.online_orders_enabled, "online_hours": s.online_hours}


@router.get("/settings")
def get_settings_(ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    r = db.get(Restaurant, ctx.restaurant_id)
    w = db.scalar(select(RestaurantWifiSettings).where(RestaurantWifiSettings.restaurant_id == ctx.restaurant_id))
    return {"restaurant": {"id": str(r.id), "name": r.name, "slug": r.slug, "tagline": r.tagline, "logo_url": r.logo_url, "cover_url": r.cover_url, "address": r.address,
                           "fssai_number": r.fssai_number, "gstin": r.gstin},
            "settings": _settings_out(get_settings_row(db, ctx.restaurant_id)),
            "wifi": {"ssid": w.ssid, "password": w.password, "security": w.security, "instructions": w.instructions, "is_enabled": w.is_enabled} if w else None}


@router.put("/settings")
def put_settings(body: SettingsIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    s = get_settings_row(db, ctx.restaurant_id)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(s, k, v)
    events.audit(db, "settings.updated", restaurant_id=ctx.restaurant_id, actor_type="staff", actor_id=ctx.user.id, meta=body.model_dump(exclude_none=True, mode="json"))
    db.commit()
    return _settings_out(s)


@router.put("/online-order-settings")
def put_online_order_settings(body: OnlineOrderSettingsIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    s = get_settings_row(db, ctx.restaurant_id)
    s.online_orders_enabled = body.enabled
    s.online_hours = body.model_dump(mode="json")["hours"]
    events.audit(db, "online_order_settings.updated", restaurant_id=ctx.restaurant_id, actor_type="staff",
                 actor_id=ctx.user.id, meta=body.model_dump(mode="json"))
    db.commit()
    return {"enabled": s.online_orders_enabled, "hours": s.online_hours}


@router.put("/restaurant")
def put_restaurant(body: RestaurantPatchIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    r = db.get(Restaurant, ctx.restaurant_id)
    for k, v in body.model_dump(exclude_unset=True, exclude={"is_active"}).items():
        if v is None and k not in {"fssai_number", "gstin"}:
            continue
        setattr(r, k, v)
    db.commit()
    return {"status": "updated"}


@router.post("/restaurant/logo")
def upload_restaurant_logo(
    body: RestaurantLogoUploadIn,
    request: Request,
    ctx: StaffCtx = Depends(tenant_staff(*OWNER)),
    db: Session = Depends(get_db),
):
    try:
        header, encoded = body.image_data_url.split(",", 1)
        content_type = header.removeprefix("data:").removesuffix(";base64")
        if header != f"data:{content_type};base64" or content_type not in {
            "image/png", "image/jpeg", "image/webp"
        }:
            raise ValueError
        image_data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise AppError(400, "invalid_logo", "Choose a PNG, JPEG, or WebP image.") from None

    if len(image_data) > 2 * 1024 * 1024:
        raise AppError(413, "logo_too_large", "The logo must be 2 MB or smaller.")
    valid_signature = (
        (content_type == "image/png" and image_data.startswith(b"\x89PNG\r\n\x1a\n"))
        or (content_type == "image/jpeg" and image_data.startswith(b"\xff\xd8\xff"))
        or (content_type == "image/webp" and image_data.startswith(b"RIFF") and image_data[8:12] == b"WEBP")
    )
    if not valid_signature:
        raise AppError(400, "invalid_logo", "The selected file is not a valid PNG, JPEG, or WebP image.")

    logo = db.scalar(select(RestaurantLogo).where(RestaurantLogo.restaurant_id == ctx.restaurant_id))
    if logo is None:
        logo = RestaurantLogo(
            restaurant_id=ctx.restaurant_id,
            content_type=content_type,
            image_data=image_data,
        )
        db.add(logo)
    else:
        logo.content_type = content_type
        logo.image_data = image_data
        logo.updated_at = utcnow()

    restaurant = db.get(Restaurant, ctx.restaurant_id)
    db.flush()
    logo_url = (
        f"{str(request.base_url).rstrip('/')}/api/v1/media/{logo.id}"
        f"?v={int(logo.updated_at.timestamp() * 1_000_000)}"
    )
    restaurant.logo_url = logo_url
    db.commit()
    return {"logo_url": logo_url}


@router.put("/wifi")
def put_wifi(body: WifiIn, ctx: StaffCtx = Depends(tenant_staff(*OWNER)), db: Session = Depends(get_db)):
    w = db.scalar(select(RestaurantWifiSettings).where(RestaurantWifiSettings.restaurant_id == ctx.restaurant_id))
    if not w:
        w = RestaurantWifiSettings(restaurant_id=ctx.restaurant_id, ssid=body.ssid)
        db.add(w)
    for k, v in body.model_dump().items():
        setattr(w, k, v)
    db.commit()
    return {"status": "updated"}


# ---------- platform (super admin) ----------
platform = APIRouter(prefix="/platform", tags=["platform"])


@platform.get("/restaurants")
def all_restaurants(ctx: StaffCtx = Depends(require_roles()), db: Session = Depends(get_db)):
    return {"data": [{"id": str(r.id), "name": r.name, "slug": r.slug, "is_active": r.is_active, "created_at": r.created_at.isoformat()} for r in db.scalars(select(Restaurant).where(Restaurant.deleted_at.is_(None)).order_by(Restaurant.name))]}


@platform.post("/restaurants", status_code=201)
def onboard_restaurant(body: RestaurantIn, ctx: StaffCtx = Depends(require_roles()), db: Session = Depends(get_db)):
    """Onboard a new tenant with its owner account, default settings and categories."""
    if db.scalar(select(Restaurant.id).where(Restaurant.slug == body.slug)):
        raise AppError(409, "slug_taken", "That restaurant URL is already taken.")
    r = Restaurant(
        name=body.name,
        slug=body.slug,
        tagline=body.tagline,
        address=body.address,
        fssai_number=body.fssai_number,
        gstin=body.gstin,
    )
    db.add(r)
    db.flush()
    db.add(RestaurantSettings(restaurant_id=r.id))
    user = db.scalar(select(User).where(User.email == body.owner_email.lower()))
    if not user:
        user = User(email=body.owner_email.lower(), full_name=body.owner_name, password_hash=hash_password(body.owner_password))
        db.add(user)
        db.flush()
    db.add(RestaurantStaff(restaurant_id=r.id, user_id=user.id, role_id=_role(db, "owner").id))
    events.audit(db, "restaurant.onboarded", restaurant_id=r.id, actor_type="staff", actor_id=ctx.user.id, entity="restaurant", entity_id=r.id)
    db.commit()
    return {"id": str(r.id), "slug": r.slug}


@platform.patch("/restaurants/{rid}")
def toggle_restaurant(rid: uuid.UUID, body: RestaurantPatchIn, ctx: StaffCtx = Depends(require_roles()), db: Session = Depends(get_db)):
    r = db.get(Restaurant, rid)
    if not r:
        raise AppError(404, "not_found", "Restaurant not found.")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(r, k, v)
    db.commit()
    return {"status": "updated"}
