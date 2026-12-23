import hashlib
import hmac
import logging
import smtplib
import uuid
from datetime import timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import CustomerAccount, Restaurant, RestaurantReservation
from app.models.base import utcnow
from app.services.customer_mail import send_email
from app.services.events import staff

log = logging.getLogger(__name__)


def attendance_token(reservation_id: uuid.UUID) -> str:
    secret = get_settings().secret_key.encode()
    signature = hmac.new(secret, f"reservation:{reservation_id}".encode(), hashlib.sha256).hexdigest()
    return f"{reservation_id.hex}.{signature}"


def reservation_from_token(db: Session, token: str) -> RestaurantReservation | None:
    try:
        reservation_hex, signature = token.split(".", 1)
        reservation_id = uuid.UUID(hex=reservation_hex)
    except (ValueError, AttributeError):
        return None
    expected = attendance_token(reservation_id).split(".", 1)[1]
    if not hmac.compare_digest(signature, expected):
        return None
    return db.get(RestaurantReservation, reservation_id)


def _send_reminder(db: Session, reservation: RestaurantReservation) -> bool:
    restaurant = db.get(Restaurant, reservation.restaurant_id)
    customer = db.get(CustomerAccount, reservation.customer_id)
    if not restaurant or not customer:
        log.error("Cannot send reservation reminder for reservation %s: restaurant or customer is missing.", reservation.id)
        return False
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from_email:
        return False

    local_time = reservation.starts_at.astimezone(ZoneInfo(restaurant.timezone)).strftime("%A, %d %B at %I:%M %p")
    confirm_url = f"{settings.public_app_url.rstrip('/')}/customer/attendance?token={attendance_token(reservation.id)}&action=confirm"
    cancel_url = f"{settings.public_app_url.rstrip('/')}/customer/attendance?token={attendance_token(reservation.id)}&action=cancel"
    body = (
        f"Hello {reservation.customer_name},\n\n"
        f"Your table reservation at {restaurant.name} is coming up in 15 minutes.\n"
        f"When: {local_time}\n"
        f"Party size: {reservation.party_size}\n\n"
        f"Please confirm that you're coming: {confirm_url}\n"
        f"Can't make it? Cancel your reservation: {cancel_url}\n\n"
        "If you do not confirm by your reservation time, the table will be released.\n"
    )
    try:
        send_email(customer.email, f"Are you still coming to {restaurant.name}?", body)
    except (OSError, smtplib.SMTPException, RuntimeError):
        log.exception("Failed to send reservation reminder for reservation %s.", reservation.id)
        return False
    return True


def sweep_reservations(db: Session) -> int:
    now = utcnow()
    processed = 0
    due = db.scalars(
        select(RestaurantReservation)
        .where(
            RestaurantReservation.status.in_(("booked", "restaurant_confirmed")),
            RestaurantReservation.reminder_sent_at.is_(None),
            RestaurantReservation.starts_at > now,
            RestaurantReservation.starts_at <= now + timedelta(minutes=15),
        )
        .order_by(RestaurantReservation.starts_at)
        .with_for_update(skip_locked=True)
    ).all()
    for reservation in due:
        if not _send_reminder(db, reservation):
            continue
        reservation.status = "awaiting_confirmation"
        reservation.reminder_sent_at = now
        db.commit()
        processed += 1

    missed = db.scalars(
        select(RestaurantReservation)
        .where(
            RestaurantReservation.status == "awaiting_confirmation",
            RestaurantReservation.starts_at <= now,
        )
        .with_for_update()
    ).all()
    for reservation in missed:
        reservation.status = "no_show"
        staff(
            db,
            reservation.restaurant_id,
            "reservation_no_show",
            {"reservation_id": str(reservation.id)},
            title=f"Reservation for {reservation.customer_name} was released.",
            body="The customer did not confirm by the reservation time.",
        )
        db.commit()
        processed += 1

    finished = db.scalars(
        select(RestaurantReservation)
        .where(
            RestaurantReservation.status.in_(("confirmed", "checked_in")),
            RestaurantReservation.ends_at <= now,
        )
    ).all()
    for reservation in finished:
        reservation.status = "completed"
        db.commit()
        processed += 1
    return processed
