import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_token
from app.database.session import get_db
from app.models import (CustomerAccount, Role, RestaurantStaff, SessionGuest, TableSession, User, UserRole)

STAFF_ROLES = {"owner", "manager", "waiter", "kitchen"}
ALL_ROLES = STAFF_ROLES | {"super_admin"}


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError(401, "unauthenticated", "Sign in to continue.")
    return authorization[7:]


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@dataclass
class StaffCtx:
    user: User
    restaurant_id: uuid.UUID | None
    role: str  # effective role


def resolve_staff(db: Session, token: str, restaurant_hint: uuid.UUID | None = None) -> StaffCtx:
    try:
        claims = decode_token(token)
    except jwt.PyJWTError:
        raise AppError(401, "invalid_token", "Your sign-in expired. Please sign in again.")
    if claims.get("typ") != "staff":
        raise AppError(401, "invalid_token", "Wrong token type.")
    user = db.get(User, uuid.UUID(claims["sub"]))
    if not user or not user.is_active or user.deleted_at:
        raise AppError(401, "invalid_token", "Account is disabled.")
    is_super = db.scalar(
        select(Role.name).join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user.id, Role.name == "super_admin")
    )
    if is_super:
        raise AppError(403, "owner_account_required", "Use the restaurant Owner account.")
    memberships = db.execute(
        select(RestaurantStaff.restaurant_id, Role.name)
        .join(Role, Role.id == RestaurantStaff.role_id)
        .where(RestaurantStaff.user_id == user.id, RestaurantStaff.is_active.is_(True))
    ).all()
    # Tenant comes from the DB membership, never from a client-supplied id alone.
    if not memberships:
        raise AppError(403, "no_restaurant", "Your account is not linked to a restaurant.")
    if restaurant_hint:
        for rid, role in memberships:
            if rid == restaurant_hint:
                return StaffCtx(user, rid, role)
        raise AppError(403, "forbidden", "You do not have access to that restaurant.")
    rid, role = memberships[0]
    return StaffCtx(user, rid, role)


def current_staff(
    authorization: str | None = Header(default=None),
    x_restaurant_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> StaffCtx:
    hint = None
    if x_restaurant_id:
        try:
            hint = uuid.UUID(x_restaurant_id)
        except ValueError:
            raise AppError(400, "bad_request", "Invalid restaurant id.")
    ctx = resolve_staff(db, _bearer(authorization), hint)
    if ctx.restaurant_id is None and ctx.role == "super_admin":
        pass  # platform-level endpoints only
    return ctx


def require_roles(*roles: str):
    allowed = set(roles) | {"super_admin"}

    def dep(ctx: StaffCtx = Depends(current_staff)) -> StaffCtx:
        if ctx.role not in allowed:
            raise AppError(403, "forbidden", "Your role cannot do this.")
        return ctx

    return dep


def tenant_staff(*roles: str):
    """Role check + guarantees a concrete restaurant_id."""
    inner = require_roles(*roles)

    def dep(ctx: StaffCtx = Depends(inner)) -> StaffCtx:
        if ctx.restaurant_id is None:
            raise AppError(400, "restaurant_required", "Select a restaurant (X-Restaurant-Id header).")
        return ctx

    return dep


@dataclass
class GuestCtx:
    guest: SessionGuest
    session: TableSession

    @property
    def restaurant_id(self):
        return self.session.restaurant_id


def resolve_guest(db: Session, token: str, *, require_active: bool = True) -> GuestCtx:
    try:
        claims = decode_token(token)
    except jwt.PyJWTError:
        raise AppError(401, "invalid_token", "Your table session expired. Scan the QR code again.")
    if claims.get("typ") != "guest":
        raise AppError(401, "invalid_token", "Wrong token type.")
    guest = db.get(SessionGuest, uuid.UUID(claims["sub"]))
    sess = db.get(TableSession, uuid.UUID(claims["sid"]))
    if not guest or not sess or guest.session_id != sess.id or guest.removed_at:
        raise AppError(401, "invalid_token", "This table session is no longer valid.")
    if sess.status in ("closed", "rejected", "expired"):
        raise AppError(410, "session_closed", "This table session has ended. Scan the QR code to start a new one.")
    if require_active and sess.status == "pending":
        raise AppError(403, "session_pending", "Waiting for the waiter to approve ordering access.")
    return GuestCtx(guest, sess)


def current_guest(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> GuestCtx:
    return resolve_guest(db, _bearer(authorization))


def current_guest_any(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> GuestCtx:
    """Also allows a pending (not yet approved) host to poll their own status."""
    return resolve_guest(db, _bearer(authorization), require_active=False)


@dataclass
class CustomerCtx:
    customer: CustomerAccount
    restaurant_id: uuid.UUID


def current_customer(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> CustomerCtx:
    try:
        claims = decode_token(_bearer(authorization))
    except jwt.PyJWTError:
        raise AppError(401, "invalid_token", "Your customer sign-in expired. Please sign in again.")
    if claims.get("typ") != "customer":
        raise AppError(401, "invalid_token", "Wrong token type.")
    customer = db.get(CustomerAccount, uuid.UUID(claims["sub"]))
    if not customer or not customer.is_active or str(customer.restaurant_id) != claims.get("rid"):
        raise AppError(401, "invalid_token", "This customer account is no longer active.")
    return CustomerCtx(customer, customer.restaurant_id)


def session_guest_for(session_id: uuid.UUID):
    """Guest can only touch their own session id (blocks cross-table access)."""

    def dep(ctx: GuestCtx = Depends(current_guest)) -> GuestCtx:
        if ctx.session.id != session_id:
            raise AppError(403, "forbidden", "You cannot access another table's session.")
        return ctx

    return dep
