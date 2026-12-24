from datetime import timedelta
import uuid

from app.core.config import Settings
from app.models import MenuItem, Restaurant, RestaurantReservation, RestaurantSettings, RestaurantTable
from app.models.base import utcnow
from app.services.online_orders import online_order_status
from app.services import reservations as reservation_service

API = "/api/v1"


def register_customer(client, email="customer@example.com"):
    response = client.post(f"{API}/customer/signup", json={
        "email": email, "full_name": "Online Customer", "password": "Customer@123", "phone": "+919876543210",
    })
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def use_test_smtp(monkeypatch):
    settings = Settings(
        _env_file=None,
        customer_restaurant_slug="the-grand-kitchen",
        smtp_host="smtp.example.test",
        smtp_from_email="orders@example.test",
        public_app_url="http://localhost:3000",
    )
    monkeypatch.setattr("app.api.v1.customer.get_settings", lambda: settings)
    monkeypatch.setattr("app.services.reservations.get_settings", lambda: settings)
    return settings


def test_customer_auth_is_separate_from_staff_and_qr_sessions(client, owner, table_ids):
    customer = register_customer(client)
    profile = client.get(f"{API}/customer/me", headers=customer)
    assert profile.status_code == 200 and profile.json()["email"] == "customer@example.com"
    assert client.post(f"{API}/customer/login", json={"email": "customer@example.com", "password": "Customer@123"}).status_code == 200
    assert client.post(f"{API}/customer/signup", json={
        "email": "customer@example.com", "full_name": "Another", "password": "Customer@123",
    }).status_code == 409
    assert client.get(f"{API}/customer/orders", headers=owner).status_code == 401
    session_id = str(uuid.uuid4())
    assert client.get(f"{API}/sessions/{session_id}/cart", headers=customer).status_code == 401


def test_customer_pickup_and_delivery_orders_are_managed_by_manager_only(client, owner, manager, dishes):
    customer = register_customer(client, "online-orders@example.com")
    item = next(iter(dishes.values()))
    pickup = client.post(f"{API}/customer/orders", headers={**customer, "Idempotency-Key": "pickup-once"}, json={
        "fulfillment": "pickup", "phone": "+919876543210",
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
    })
    assert pickup.status_code == 201, pickup.text
    repeat = client.post(f"{API}/customer/orders", headers={**customer, "Idempotency-Key": "pickup-once"}, json={
        "fulfillment": "pickup", "phone": "+919876543210",
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
    })
    assert repeat.status_code == 201 and repeat.json()["id"] == pickup.json()["id"]

    delivery = client.post(f"{API}/customer/orders", headers=customer, json={
        "fulfillment": "delivery", "phone": "+919876543210", "delivery_address": "12 Main Street",
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
    })
    assert delivery.status_code == 201, delivery.text
    assert delivery.json()["delivery_address"] == "12 Main Street"
    assert client.post(f"{API}/customer/orders", headers=customer, json={
        "fulfillment": "delivery", "phone": "+919876543210",
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
    }).status_code == 422

    assert len(client.get(f"{API}/staff/customer-orders", headers=owner).json()["data"]) == 2
    dine_in_orders = client.get(f"{API}/staff/orders", headers=manager).json()["data"]
    assert all(order["id"] not in {pickup.json()["id"], delivery.json()["id"]} for order in dine_in_orders)
    denied = client.patch(f"{API}/staff/customer-orders/{pickup.json()['id']}", headers=owner, json={"status": "accepted"})
    assert denied.status_code == 403
    accepted = client.patch(f"{API}/staff/customer-orders/{pickup.json()['id']}", headers=manager, json={"status": "accepted"})
    assert accepted.status_code == 200 and accepted.json()["status"] == "accepted"
    invalid = client.patch(f"{API}/staff/customer-orders/{pickup.json()['id']}", headers=manager, json={"status": "out_for_delivery"})
    assert invalid.status_code == 409


def test_online_order_status_respects_weekly_hours_and_manual_pause(client, owner, db, dishes):
    customer = register_customer(client, "online-hours@example.com")
    dish = next(iter(dishes.values()))
    closed_hours = {
        day: {"closed": True, "opens_at": None, "closes_at": None}
        for day in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    }
    configured = client.put(f"{API}/manage/online-order-settings", headers=owner, json={
        "enabled": True, "hours": closed_hours,
    })
    assert configured.status_code == 200, configured.text

    public_status = client.get(f"{API}/customer/restaurant").json()["online_order_status"]
    assert public_status["status"] == "closed"
    assert public_status["is_open"] is False
    order = client.post(f"{API}/customer/orders", headers=customer, json={
        "fulfillment": "pickup", "phone": "+919876543210",
        "items": [{"menu_item_id": dish["id"], "quantity": 1}],
    })
    assert order.status_code == 409
    assert order.json()["error"]["code"] == "online_orders_closed"

    paused = client.put(f"{API}/manage/online-order-settings", headers=owner, json={
        "enabled": False, "hours": None,
    })
    assert paused.status_code == 200, paused.text
    assert client.get(f"{API}/customer/restaurant").json()["online_order_status"]["status"] == "paused"

    always_open = client.put(f"{API}/manage/online-order-settings", headers=owner, json={
        "enabled": True, "hours": None,
    })
    assert always_open.status_code == 200
    public_status = client.get(f"{API}/customer/restaurant").json()["online_order_status"]
    assert public_status["is_open"] is True
    assert public_status["hours_configured"] is False
    accepted = client.post(f"{API}/customer/orders", headers=customer, json={
        "fulfillment": "pickup", "phone": "+919876543210",
        "items": [{"menu_item_id": dish["id"], "quantity": 1}],
    })
    assert accepted.status_code == 201, accepted.text


def test_online_order_schedule_handles_local_time_and_overnight_hours():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    restaurant = Restaurant(name="Hours", slug="hours", timezone="Asia/Kolkata")
    hours = {
        day: {"closed": True, "opens_at": None, "closes_at": None}
        for day in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    }
    hours["monday"] = {"closed": False, "opens_at": "20:00:00", "closes_at": "02:00:00"}
    settings = RestaurantSettings(restaurant_id=uuid.uuid4(), online_orders_enabled=True, online_hours=hours)

    monday_night = online_order_status(restaurant, settings, datetime(2026, 1, 5, 21, tzinfo=ZoneInfo("Asia/Kolkata")))
    tuesday_early = online_order_status(restaurant, settings, datetime(2026, 1, 6, 1, tzinfo=ZoneInfo("Asia/Kolkata")))
    tuesday_after_close = online_order_status(restaurant, settings, datetime(2026, 1, 6, 3, tzinfo=ZoneInfo("Asia/Kolkata")))
    assert monday_night["is_open"] is True
    assert tuesday_early["is_open"] is True
    assert tuesday_after_close["is_open"] is False


def test_online_order_hours_require_a_complete_week(client, owner):
    response = client.put(f"{API}/manage/online-order-settings", headers=owner, json={
        "enabled": True, "hours": {"monday": {"closed": True}},
    })
    assert response.status_code == 422


def test_kitchen_sees_online_orders_and_customer_cancellation_closes_at_preparing(client, kitchen, manager, dishes):
    customer = register_customer(client, "online-kitchen@example.com")
    item = next(iter(dishes.values()))

    def place_order(fulfillment="pickup"):
        body = {
            "fulfillment": fulfillment,
            "phone": "+919876543210",
            "items": [{"menu_item_id": item["id"], "quantity": 1}],
        }
        if fulfillment == "delivery":
            body["delivery_address"] = "12 Main Street"
        response = client.post(f"{API}/customer/orders", headers=customer, json=body)
        assert response.status_code == 201, response.text
        return response.json()

    unaccepted = place_order()
    kitchen_queue = client.get(f"{API}/staff/kitchen/online-orders", headers=kitchen)
    assert kitchen_queue.status_code == 200
    assert any(order["id"] == unaccepted["id"] for order in kitchen_queue.json()["data"])

    cancelled_new = client.post(f"{API}/customer/orders/{unaccepted['id']}/cancel", headers=customer)
    assert cancelled_new.status_code == 200 and cancelled_new.json()["status"] == "cancelled"
    notifications = client.get(f"{API}/staff/notifications", headers=kitchen).json()["data"]
    assert any(notification["type"] == "customer_order_cancelled" and unaccepted["order_number"] in notification["title"]
               for notification in notifications)

    accepted = place_order()
    accepted_by_restaurant = client.patch(f"{API}/staff/customer-orders/{accepted['id']}", headers=manager, json={"status": "accepted"})
    assert accepted_by_restaurant.status_code == 200
    cancelled_accepted = client.post(f"{API}/customer/orders/{accepted['id']}/cancel", headers=customer)
    assert cancelled_accepted.status_code == 200 and cancelled_accepted.json()["status"] == "cancelled"

    pickup = place_order()
    started = client.patch(f"{API}/staff/kitchen/online-orders/{pickup['id']}", headers=kitchen, json={"status": "accepted"})
    assert started.status_code == 200 and started.json()["status"] == "accepted"
    started = client.patch(f"{API}/staff/kitchen/online-orders/{pickup['id']}", headers=kitchen, json={"status": "preparing"})
    assert started.status_code == 200 and started.json()["status"] == "preparing"
    too_late = client.post(f"{API}/customer/orders/{pickup['id']}/cancel", headers=customer)
    assert too_late.status_code == 409
    ready = client.patch(f"{API}/staff/kitchen/online-orders/{pickup['id']}", headers=kitchen, json={"status": "ready"})
    assert ready.status_code == 200 and ready.json()["status"] == "ready"

    delivery = place_order("delivery")
    accepted_delivery = client.patch(f"{API}/staff/kitchen/online-orders/{delivery['id']}", headers=kitchen, json={"status": "accepted"})
    assert accepted_delivery.status_code == 200
    preparing_delivery = client.patch(f"{API}/staff/kitchen/online-orders/{delivery['id']}", headers=kitchen, json={"status": "preparing"})
    assert preparing_delivery.status_code == 200
    sent = client.patch(f"{API}/staff/kitchen/online-orders/{delivery['id']}", headers=kitchen, json={"status": "out_for_delivery"})
    assert sent.status_code == 200 and sent.json()["status"] == "out_for_delivery"


def test_reservations_are_capacity_checked_and_owner_is_read_only(client, owner, manager, monkeypatch, db):
    use_test_smtp(monkeypatch)
    restaurant_info = client.get(f"{API}/customer/restaurant")
    assert restaurant_info.status_code == 200 and restaurant_info.json()["reservation_reminders_enabled"] is True
    customer = register_customer(client, "reservation@example.com")
    starts = (utcnow() + timedelta(days=2)).replace(tzinfo=None).isoformat()
    booked = client.post(f"{API}/customer/reservations", headers=customer, json={
        "starts_at": starts, "party_size": 2, "phone": "+919876543210",
    })
    assert booked.status_code == 201, booked.text
    assert booked.json()["status"] == "booked"
    reservation_id = uuid.UUID(booked.json()["id"])
    reservation = db.get(RestaurantReservation, reservation_id)
    assert reservation is not None
    assert reservation.ends_at - reservation.starts_at == timedelta(minutes=90)
    table = db.get(RestaurantTable, reservation.table_id)
    capacity_change = client.put(f"{API}/manage/tables/{table.id}", headers=owner, json={
        "number": table.number, "capacity": 1,
    })
    assert capacity_change.status_code == 409

    too_large = client.post(f"{API}/customer/reservations", headers=customer, json={
        "starts_at": starts, "party_size": 50, "phone": "+919876543210",
    })
    assert too_large.status_code == 409

    listed = client.get(f"{API}/staff/reservations", headers=owner)
    assert any(row["id"] == str(reservation_id) for row in listed.json()["data"])
    denied = client.patch(f"{API}/staff/reservations/{reservation_id}", headers=owner, json={"status": "confirmed"})
    assert denied.status_code == 403
    confirmed = client.patch(f"{API}/staff/reservations/{reservation_id}", headers=manager, json={"status": "restaurant_confirmed"})
    assert confirmed.status_code == 200 and confirmed.json()["status"] == "restaurant_confirmed"
    premature_release = client.patch(f"{API}/staff/reservations/{reservation_id}", headers=manager, json={"status": "no_show"})
    assert premature_release.status_code == 409
    monkeypatch.setattr(reservation_service, "send_email", lambda *_: None)
    reservation.starts_at = utcnow() + timedelta(minutes=14)
    reservation.ends_at = reservation.starts_at + timedelta(minutes=90)
    db.commit()
    assert reservation_service.sweep_reservations(db) == 1
    db.refresh(reservation)
    assert reservation.status == "awaiting_confirmation"


def test_reservations_require_email_reminder_configuration(client, monkeypatch, db):
    settings = Settings(_env_file=None, customer_restaurant_slug="the-grand-kitchen")
    monkeypatch.setattr("app.api.v1.customer.get_settings", lambda: settings)
    restaurant_info = client.get(f"{API}/customer/restaurant")
    assert restaurant_info.status_code == 200 and restaurant_info.json()["reservation_reminders_enabled"] is False
    customer = register_customer(client, "smtp-missing@example.com")
    response = client.post(f"{API}/customer/reservations", headers=customer, json={
        "starts_at": (utcnow() + timedelta(days=2)).replace(tzinfo=None).isoformat(),
        "party_size": 2, "phone": "+919876543210",
    })
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "email_not_configured"
    assert db.query(RestaurantReservation).filter_by(customer_id=uuid.UUID(
        client.get(f"{API}/customer/me", headers=customer).json()["id"]
    )).count() == 0


def test_reservation_reminder_requires_confirmation_and_releases_unconfirmed_booking(client, owner, monkeypatch, db):
    use_test_smtp(monkeypatch)
    sent = []
    monkeypatch.setattr(reservation_service, "send_email", lambda address, subject, body: sent.append((address, subject, body)))
    customer = register_customer(client, "reminder@example.com")
    starts = (utcnow() + timedelta(days=2)).replace(tzinfo=None).isoformat()
    response = client.post(f"{API}/customer/reservations", headers=customer, json={
        "starts_at": starts, "party_size": 2, "phone": "+919876543210",
    })
    assert response.status_code == 201, response.text
    reservation_id = uuid.UUID(response.json()["id"])
    reservation = db.get(RestaurantReservation, reservation_id)
    reservation.starts_at = utcnow() + timedelta(minutes=14)
    reservation.ends_at = reservation.starts_at + timedelta(minutes=90)
    db.commit()

    assert reservation_service.sweep_reservations(db) == 1
    db.refresh(reservation)
    assert reservation.status == "awaiting_confirmation" and len(sent) == 1
    token = reservation_service.attendance_token(reservation.id)
    confirmed = client.post(f"{API}/customer/reservations/respond", json={"token": token, "action": "confirm"})
    assert confirmed.status_code == 200 and confirmed.json()["status"] == "confirmed"

    second = client.post(f"{API}/customer/reservations", headers=customer, json={
        "starts_at": (utcnow() + timedelta(days=3)).replace(tzinfo=None).isoformat(),
        "party_size": 2, "phone": "+919876543210",
    })
    assert second.status_code == 201
    missed = db.get(RestaurantReservation, uuid.UUID(second.json()["id"]))
    missed.starts_at = utcnow() + timedelta(minutes=14)
    missed.ends_at = missed.starts_at + timedelta(minutes=90)
    db.commit()
    assert reservation_service.sweep_reservations(db) == 1
    missed.starts_at = utcnow() - timedelta(seconds=1)
    db.commit()
    assert reservation_service.sweep_reservations(db) == 1
    db.refresh(missed)
    assert missed.status == "no_show"


def test_customer_order_decrements_stock_once_for_repeated_dish_lines(client, dishes, db):
    customer = register_customer(client, "stock@example.com")
    dish = next(iter(dishes.values()))
    item = db.get(MenuItem, uuid.UUID(dish["id"]))
    old_stock, old_available = item.stock_quantity, item.is_available
    item.stock_quantity, item.is_available = 10, True
    db.commit()
    response = client.post(f"{API}/customer/orders", headers=customer, json={
        "fulfillment": "pickup", "phone": "+919876543210",
        "items": [
            {"menu_item_id": dish["id"], "quantity": 1},
            {"menu_item_id": dish["id"], "quantity": 2},
        ],
    })
    assert response.status_code == 201, response.text
    db.refresh(item)
    assert item.stock_quantity == 7
    item.stock_quantity, item.is_available = old_stock, old_available
    db.commit()
