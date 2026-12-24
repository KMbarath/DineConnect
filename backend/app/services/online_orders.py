from datetime import datetime
from zoneinfo import ZoneInfo

from app.models import Restaurant, RestaurantSettings

WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def online_order_status(
    restaurant: Restaurant,
    settings: RestaurantSettings,
    now: datetime | None = None,
) -> dict:
    enabled = settings.online_orders_enabled
    hours = settings.online_hours
    local_now = (now or datetime.now(ZoneInfo(restaurant.timezone))).astimezone(ZoneInfo(restaurant.timezone))
    current_minutes = local_now.hour * 60 + local_now.minute
    today_index = local_now.weekday()
    scheduled_open = True

    if hours is not None:
        scheduled_open = False
        today = hours[WEEKDAYS[today_index]]
        if not today["closed"]:
            opens = _minutes(today["opens_at"])
            closes = _minutes(today["closes_at"])
            if opens < closes:
                scheduled_open = opens <= current_minutes < closes
            else:
                scheduled_open = current_minutes >= opens

        if not scheduled_open:
            yesterday = hours[WEEKDAYS[(today_index - 1) % len(WEEKDAYS)]]
            if not yesterday["closed"]:
                yesterday_opens = _minutes(yesterday["opens_at"])
                yesterday_closes = _minutes(yesterday["closes_at"])
                scheduled_open = yesterday_opens >= yesterday_closes and current_minutes < yesterday_closes

    is_open = enabled and scheduled_open
    status = "open" if is_open else "paused" if not enabled else "closed"
    message = (
        "Accepting online orders"
        if is_open
        else "Online ordering is temporarily paused"
        if not enabled
        else "Closed now. Check back during opening hours."
    )
    return {
        "status": status,
        "is_open": is_open,
        "hours_configured": hours is not None,
        "timezone": restaurant.timezone,
        "message": message,
    }


def _minutes(value: str) -> int:
    hour, minute = map(int, value.split(":")[:2])
    return hour * 60 + minute
