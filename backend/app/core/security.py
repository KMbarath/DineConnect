import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError

from .config import get_settings

_ph = PasswordHasher()
ALGO = "HS256"


def hash_password(p: str) -> str:
    return _ph.hash(p)


def verify_password(p: str, h: str) -> bool:
    try:
        return _ph.verify(h, p)
    except (VerifyMismatchError, InvalidHashError):
        return False


def _encode(payload: dict, ttl: timedelta) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({**payload, "iat": now, "exp": now + ttl, "jti": uuid.uuid4().hex},
                      get_settings().secret_key, algorithm=ALGO)


def decode_token(token: str) -> dict:
    return jwt.decode(token, get_settings().secret_key, algorithms=[ALGO])


def create_staff_tokens(user_id: uuid.UUID) -> tuple[str, str]:
    s = get_settings()
    access = _encode({"typ": "staff", "sub": str(user_id)}, timedelta(minutes=s.access_token_expire_minutes))
    refresh = _encode({"typ": "refresh", "sub": str(user_id)}, timedelta(days=s.refresh_token_expire_days))
    return access, refresh


def create_guest_token(guest_id, session_id, restaurant_id, table_id) -> str:
    return _encode(
        {"typ": "guest", "sub": str(guest_id), "sid": str(session_id),
         "rid": str(restaurant_id), "tid": str(table_id)},
        timedelta(hours=get_settings().guest_token_expire_hours),
    )


def create_customer_token(customer_id, restaurant_id) -> str:
    return _encode(
        {"typ": "customer", "sub": str(customer_id), "rid": str(restaurant_id)},
        timedelta(days=7),
    )


def generate_code(length: int) -> str:
    """Cryptographically secure numeric one-time code."""
    return "".join(secrets.choice("0123456789") for _ in range(length))


def hash_code(code: str, session_id: uuid.UUID) -> str:
    """HMAC with a server-side pepper: a leaked DB alone cannot be brute-forced."""
    key = get_settings().secret_key.encode()
    return hmac.new(key, f"{session_id}:{code}".encode(), hashlib.sha256).hexdigest()


def new_qr_token() -> str:
    return secrets.token_urlsafe(18)
