import re
import uuid
from datetime import datetime, timezone

import jwt
from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import StaffCtx, client_ip, current_staff
from app.core.ephemeral import store
from app.core.errors import AppError
from app.core.security import create_staff_tokens, decode_token, hash_password, verify_password
from app.database.session import get_db
from app.models import Restaurant, RestaurantSettings, RestaurantStaff, Role, User, UserRole
from app.schemas.api import LoginIn, OwnerSignupIn, RefreshIn
from app.services import events

router = APIRouter(prefix="/auth", tags=["auth"])


def _me(db: Session, user: User) -> dict:
    is_super = bool(db.scalar(select(Role.name).join(UserRole, UserRole.role_id == Role.id).where(UserRole.user_id == user.id, Role.name == "super_admin")))
    rows = db.execute(select(Restaurant, Role.name).join(RestaurantStaff, RestaurantStaff.restaurant_id == Restaurant.id)
                      .join(Role, Role.id == RestaurantStaff.role_id)
                      .where(RestaurantStaff.user_id == user.id, RestaurantStaff.is_active.is_(True), Restaurant.deleted_at.is_(None))).all()
    return {"id": str(user.id), "email": user.email, "full_name": user.full_name, "is_super_admin": is_super,
            "memberships": [{"restaurant_id": str(r.id), "restaurant_name": r.name, "slug": r.slug, "role": role} for r, role in rows]}


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    if store.incr(f"login:{ip}:{body.email.lower()}", 900) > 10:
        raise AppError(429, "too_many_requests", "Too many sign-in attempts. Try again in 15 minutes.")
    user = db.scalar(select(User).where(User.email == body.email.lower(), User.deleted_at.is_(None)))
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        events.audit(db, "auth.login_failed", actor_type="staff", meta={"email": body.email.lower()}, ip=ip)
        db.commit()
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    is_super_admin = db.scalar(
        select(Role.name).join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user.id, Role.name == "super_admin")
    )
    if is_super_admin:
        raise AppError(403, "owner_account_required", "Sign in with the restaurant Owner account.")
    user.last_login_at = datetime.now(timezone.utc)
    events.audit(db, "auth.login", actor_type="staff", actor_id=user.id, ip=ip)
    db.commit()
    access, refresh = create_staff_tokens(user.id)
    return {"access_token": access, "refresh_token": refresh, "token_type": "bearer", "user": _me(db, user)}


@router.post("/owner-signup", status_code=201)
def owner_signup(body: OwnerSignupIn, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    if store.incr(f"owner-signup:{ip}", 3600) > 5:
        raise AppError(429, "too_many_requests", "Too many registration attempts. Try again in an hour.")

    email = str(body.email).lower()
    slug = re.sub(r"[^a-z0-9]+", "-", body.slug.lower()).strip("-")
    if db.scalar(select(User.id).where(User.email == email)):
        raise AppError(409, "email_taken", "An account with that email already exists.")
    if db.scalar(select(Restaurant.id).where(Restaurant.slug == slug)):
        raise AppError(409, "slug_taken", "That restaurant URL is already taken. Choose another URL name.")

    owner_role = db.scalar(select(Role).where(Role.name == "owner"))
    if owner_role is None:
        raise AppError(503, "registration_unavailable", "Restaurant registration is temporarily unavailable.")

    restaurant = Restaurant(
        name=body.restaurant_name,
        slug=slug,
        fssai_number=body.fssai_number,
        gstin=body.gstin,
    )
    owner = User(email=email, full_name=body.owner_name, password_hash=hash_password(body.password))
    db.add_all([restaurant, owner])
    try:
        db.flush()
        db.add(RestaurantSettings(restaurant_id=restaurant.id))
        db.add(RestaurantStaff(restaurant_id=restaurant.id, user_id=owner.id, role_id=owner_role.id))
        owner.last_login_at = datetime.now(timezone.utc)
        events.audit(
            db,
            "restaurant.owner_signup",
            restaurant_id=restaurant.id,
            actor_type="staff",
            actor_id=owner.id,
            entity="restaurant",
            entity_id=restaurant.id,
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "registration_conflict", "That email or restaurant URL was just registered. Check the details and try again.")

    access, refresh = create_staff_tokens(owner.id)
    user = _me(db, owner)
    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "user": user,
        "restaurant": {"id": str(restaurant.id), "slug": restaurant.slug},
    }


@router.post("/refresh")
def refresh(body: RefreshIn, db: Session = Depends(get_db)):
    try:
        c = decode_token(body.refresh_token)
    except jwt.PyJWTError:
        raise AppError(401, "invalid_token", "Please sign in again.")
    if c.get("typ") != "refresh" or store.get(f"revoked:{c['jti']}"):
        raise AppError(401, "invalid_token", "Please sign in again.")
    user = db.get(User, uuid.UUID(c["sub"]))
    if not user or not user.is_active:
        raise AppError(401, "invalid_token", "Account is disabled.")
    if db.scalar(
        select(Role.name).join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user.id, Role.name == "super_admin")
    ):
        raise AppError(401, "owner_account_required", "Sign in with the restaurant Owner account.")
    store.set(f"revoked:{c['jti']}", "1", 7 * 86400)  # rotate: old refresh token is single-use
    access, new_refresh = create_staff_tokens(user.id)
    return {"access_token": access, "refresh_token": new_refresh, "token_type": "bearer"}


@router.post("/logout", status_code=204)
def logout(body: RefreshIn):
    try:
        c = decode_token(body.refresh_token)
        store.set(f"revoked:{c['jti']}", "1", 7 * 86400)
    except jwt.PyJWTError:
        pass


@router.get("/me")
def me(ctx: StaffCtx = Depends(current_staff), db: Session = Depends(get_db)):
    data = _me(db, ctx.user)
    data["active_restaurant_id"] = str(ctx.restaurant_id) if ctx.restaurant_id else None
    data["role"] = ctx.role
    return data
