import base64
import hashlib
import hmac
import json
import threading
import uuid
from decimal import Decimal

from sqlalchemy import select

from app.core.security import create_staff_tokens, hash_password
from app.models import Restaurant, RestaurantStaff, RestaurantTable, Role, User
from app.models import SessionAccessCode, TableQRCode, TableSession
from tests.conftest import SLUG, join, login, open_table

API = "/api/v1"


def add(client, h, sid, item, qty=1, **kw):
    return client.post(f"{API}/sessions/{sid}/cart/items", json={"menu_item_id": item["id"], "quantity": qty, **kw}, headers=h)


# ---------- auth & roles ----------
def test_login_and_me(client, waiter):
    me = client.get(f"{API}/auth/me", headers=waiter).json()
    assert me["role"] == "waiter" and me["memberships"][0]["slug"] == SLUG


def test_bad_login_rejected(client):
    assert client.post(f"{API}/auth/login", json={"email": "waiter@grandkitchen.demo", "password": "nope"}).status_code == 401


def test_super_admin_cannot_sign_in_or_use_existing_tokens(client, db):
    response = client.post(f"{API}/auth/login", json={
        "email": "admin@platform.demo",
        "password": "Admin@12345",
    })
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "owner_account_required"

    admin = db.scalar(select(User).where(User.email == "admin@platform.demo"))
    access, refresh = create_staff_tokens(admin.id)
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {access}"}).status_code == 403
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_role_permissions(client, kitchen, waiter, manager, owner, table_ids):
    # kitchen cannot approve sessions or edit menu; waiter cannot edit menu or access analytics
    t = table_ids[1]
    assert client.post(f"{API}/tables/{t}/approve-session", json={}, headers=kitchen).status_code == 403
    assert client.post(f"{API}/manage/categories", json={"name": "X"}, headers=waiter).status_code == 403
    assert client.get(f"{API}/analytics/overview", headers=waiter).status_code == 403
    assert client.get(f"{API}/staff/billing", headers=manager).status_code == 200
    assert client.post(f"{API}/manage/categories", json={"name": "Manager edit"}, headers=manager).status_code == 403
    assert client.get(f"{API}/analytics/overview", headers=manager).status_code == 403
    assert client.get(f"{API}/staff/payments", headers=manager).status_code == 403
    assert client.post(f"{API}/manage/staff", json={
        "email": "cashier-role@example.test", "full_name": "Invalid Role",
        "password": "Temporary@123", "role": "cashier",
    }, headers=owner).status_code == 422
    assert client.post(f"{API}/manage/staff", json={
        "email": "second-owner@example.com", "full_name": "Second Owner",
        "password": "Temporary@123", "role": "owner",
    }, headers=owner).status_code == 403
    assert client.get(f"{API}/staff/floor").status_code == 401


def test_manager_cannot_create_or_modify_owner_accounts(client, manager, owner):
    assert client.post(f"{API}/manage/staff", json={
        "email": "new-owner@example.com", "full_name": "New Owner",
        "password": "Temporary@123", "role": "owner",
    }, headers=manager).status_code == 403

    assert client.get(f"{API}/manage/staff", headers=manager).status_code == 403
    staff = client.get(f"{API}/manage/staff", headers=owner).json()["data"]
    owner_membership = next(row for row in staff if row["role"] == "owner")
    assert client.delete(f"{API}/manage/staff/{owner_membership['id']}", headers=manager).status_code == 403
    for update in (
        {"role": "manager"},
        {"is_active": False},
        {"password": "Changed@12345"},
    ):
        response = client.patch(
            f"{API}/manage/staff/{owner_membership['id']}",
            json=update,
            headers=manager,
        )
        assert response.status_code == 403

    assert client.get(f"{API}/auth/me", headers=owner).status_code == 200


def test_owner_can_upload_and_serve_restaurant_logo(client, owner, manager):
    image = b"\x89PNG\r\n\x1a\nlogo"
    response = client.post(
        f"{API}/manage/restaurant/logo",
        headers=owner,
        json={"image_data_url": "data:image/png;base64," + base64.b64encode(image).decode()},
    )
    assert response.status_code == 200, response.text
    logo_url = response.json()["logo_url"]
    assert logo_url.startswith("http://testserver/api/v1/media/")

    served = client.get(logo_url)
    assert served.status_code == 200
    assert served.content == image
    assert served.headers["content-type"] == "image/png"
    assert served.headers["x-content-type-options"] == "nosniff"

    settings = client.get(f"{API}/manage/settings", headers=owner).json()
    assert settings["restaurant"]["logo_url"] == logo_url
    assert client.post(
        f"{API}/manage/restaurant/logo",
        headers=manager,
        json={"image_data_url": "data:image/png;base64," + base64.b64encode(image).decode()},
    ).status_code == 403


def test_restaurant_logo_upload_rejects_mismatched_image_data(client, owner):
    response = client.post(
        f"{API}/manage/restaurant/logo",
        headers=owner,
        json={"image_data_url": "data:image/png;base64," + base64.b64encode(b"not an image").decode()},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_logo"


def test_restaurant_logo_upload_rejects_images_over_two_megabytes(client, owner):
    image = b"\x89PNG\r\n\x1a\n" + b"x" * (2 * 1024 * 1024)
    response = client.post(
        f"{API}/manage/restaurant/logo",
        headers=owner,
        json={"image_data_url": "data:image/png;base64," + base64.b64encode(image).decode()},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "logo_too_large"


def test_staff_request_counts_and_persistent_notifications(client, owner, table_ids):
    response = client.post(
        f"{API}/tables/{table_ids[6]}/activation-request",
        json={"display_name": "Notification Guest"},
    )
    assert response.status_code == 201, response.text

    counts = client.get(f"{API}/staff/request-counts", headers=owner)
    assert counts.status_code == 200
    assert counts.json()["pending_sessions"] >= 1

    notifications = client.get(f"{API}/staff/notifications", headers=owner)
    assert notifications.status_code == 200
    notification = next(
        item for item in notifications.json()["data"]
        if item["type"] == "activation_requested"
        and "Notification Guest" in item["title"]
    )
    assert notification["read_at"] is None

    marked = client.post(f"{API}/staff/notifications/read", headers=owner)
    assert marked.status_code == 200
    refreshed = client.get(f"{API}/staff/notifications", headers=owner).json()["data"]
    read_notification = next(item for item in refreshed if item["id"] == notification["id"])
    assert read_notification["read_at"] is not None


def test_owner_deletion_revokes_staff_access_and_allows_account_recreation(client, owner, db):
    email = "delete-test-waiter@example.com"
    created = client.post(f"{API}/manage/staff", headers=owner, json={
        "email": email,
        "full_name": "Deletion Test Waiter",
        "password": "Temporary@123",
        "role": "waiter",
    })
    assert created.status_code == 201
    waiter = login(client, email, "Temporary@123")

    staff = client.get(f"{API}/manage/staff", headers=owner).json()["data"]
    waiter_membership = next(row for row in staff if row["email"] == email)
    owner_membership = next(row for row in staff if row["role"] == "owner")

    assert client.delete(f"{API}/manage/staff/{owner_membership['id']}", headers=owner).status_code == 403
    assert client.delete(f"{API}/manage/staff/{waiter_membership['id']}", headers=owner).status_code == 204
    assert client.get(f"{API}/auth/me", headers=waiter).status_code == 401
    assert client.post(f"{API}/auth/login", json={
        "email": email,
        "password": "Temporary@123",
    }).status_code == 401

    deleted_user = db.scalar(select(User).where(User.email == email))
    assert deleted_user is not None and not deleted_user.is_active and deleted_user.deleted_at is not None
    assert all(row["email"] != email for row in client.get(f"{API}/manage/staff", headers=owner).json()["data"])

    recreated = client.post(f"{API}/manage/staff", headers=owner, json={
        "email": email,
        "full_name": "Wendy Waiter",
        "password": "Temporary@123",
        "role": "waiter",
    })
    assert recreated.status_code == 201
    assert client.post(f"{API}/auth/login", json={
        "email": email,
        "password": "Temporary@123",
    }).status_code == 200


def test_refresh_token_single_use(client):
    d = client.post(f"{API}/auth/login", json={"email": "owner@grandkitchen.demo", "password": "Demo@12345"}).json()
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 200
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": d["refresh_token"]}).status_code == 401


# ---------- tenant isolation ----------
def test_tenant_isolation(client, owner, table_ids, db):
    restaurant = Restaurant(name="Other Cafe", slug="other-cafe")
    user = User(email="o@othercafe.demo", full_name="O", password_hash=hash_password("Other@12345"))
    owner_role = db.scalar(select(Role).where(Role.name == "owner"))
    db.add_all([restaurant, user])
    db.flush()
    db.add(RestaurantStaff(restaurant_id=restaurant.id, user_id=user.id, role_id=owner_role.id))
    db.commit()
    other = login(client, "o@othercafe.demo", "Other@12345")
    assert client.get(f"{API}/manage/tables", headers=other).json()["data"] == []
    # other tenant's owner can't touch our table or approve for it
    assert client.post(f"{API}/tables/{table_ids[1]}/approve-session", json={}, headers=other).status_code in (403, 404, 409)
    assert client.get(f"{API}/staff/tables/{table_ids[1]}", headers=other).status_code == 404
    # nor spoof our restaurant via header
    assert client.get(f"{API}/manage/tables", headers={**other, "X-Restaurant-Id": client.get(f"{API}/restaurants/{SLUG}").json()["id"]}).status_code == 403


# ---------- QR / session ----------
def test_qr_identifies_table_but_does_not_authorize(client, table_ids):
    r = client.get(f"{API}/tables/{table_ids[5]}")
    assert r.status_code in (200, 404)  # QR token required once a code exists
    # cart without a session token is refused
    assert client.get(f"{API}/sessions/{table_ids[5]}/cart").status_code == 401


def test_qr_token_required_and_rotation(client, owner, waiter, table_ids):
    t = table_ids[6]
    q = client.get(f"{API}/tables/{t}/qr", headers=waiter)
    url = q.headers["x-table-url"]
    token = url.split("q=")[1]
    assert client.get(f"{API}/tables/{t}", params={"q": token}).status_code == 200
    assert client.get(f"{API}/tables/{t}", params={"q": "wrong"}).status_code == 404
    assert client.post(f"{API}/tables/{t}/qr/rotate", headers=owner).status_code == 200
    assert client.get(f"{API}/tables/{t}", params={"q": token}).status_code == 404


def test_activation_approval_and_join(client, waiter, table_ids, db):
    t = table_ids[2]
    sid, host, code = open_table(client, waiter, t)
    assert len(code) == 6 and code.isdigit()
    # plaintext never stored
    rows = db.scalars(select(SessionAccessCode).where(SessionAccessCode.session_id == __import__('uuid').UUID(sid))).all()
    assert rows and all(code not in r.code_hash and len(r.code_hash) == 64 for r in rows)
    # host can claim exactly once
    assert client.post(f"{API}/sessions/{sid}/claim-code", headers=host).json()["code"] == code
    assert client.post(f"{API}/sessions/{sid}/claim-code", headers=host).status_code == 404
    g = join(client, t, code, "Guest B")
    assert client.get(f"{API}/sessions/{sid}", headers=g).json()["guests"].__len__() == 2


def test_party_can_share_one_order_across_multiple_tables(client, waiter, table_ids, dishes, db):
    first_table = table_ids[5]
    second_table = table_ids[6]
    request = client.post(
        f"{API}/tables/{first_table}/activation-request",
        json={"display_name": "Asha", "party_size": 6},
    )
    assert request.status_code == 201, request.text
    session_id = request.json()["session_id"]
    host = {"Authorization": f"Bearer {request.json()['token']}"}

    insufficient = client.post(
        f"{API}/tables/{first_table}/approve-session",
        json={"approve": True, "session_id": session_id, "table_ids": [first_table]},
        headers=waiter,
    )
    assert insufficient.status_code == 409
    assert insufficient.json()["error"]["code"] == "insufficient_seats"

    approved = client.post(
        f"{API}/tables/{first_table}/approve-session",
        json={"approve": True, "session_id": session_id, "table_ids": [first_table, second_table]},
        headers=waiter,
    )
    assert approved.status_code == 200, approved.text

    qr = db.scalar(select(TableQRCode).where(
        TableQRCode.table_id == uuid.UUID(second_table),
        TableQRCode.is_active.is_(True),
    ))
    table_response = client.get(f"{API}/tables/{second_table}", params={"q": qr.token})
    assert table_response.status_code == 200, table_response.text
    assert table_response.json()["session_state"] == "active"
    guest = join(client, second_table, approved.json()["code"], "Asha's guest")
    session = client.get(f"{API}/sessions/{session_id}", headers=guest).json()
    assert session["id"] == session_id
    assert session["party_size"] == 6
    assert [table["seats_allocated"] for table in session["tables"]] == [4, 2]

    for guest_number in range(2, 6):
        join(client, second_table, approved.json()["code"], f"Guest {guest_number}")
    full_party = client.post(f"{API}/sessions/join", json={
        "table_id": second_table,
        "code": approved.json()["code"],
        "display_name": "Guest 6",
    })
    assert full_party.status_code == 409
    assert full_party.json()["error"]["code"] == "party_full"

    assert add(client, host, session_id, dishes["Veg Burger"]).status_code == 201
    host_cart = client.get(f"{API}/sessions/{session_id}/cart", headers=host).json()
    guest_cart = client.get(f"{API}/sessions/{session_id}/cart", headers=guest).json()
    assert guest_cart["id"] == host_cart["id"]
    assert [item["name"] for item in guest_cart["items"]] == ["Veg Burger"]
    placed = client.post(f"{API}/sessions/{session_id}/orders", json={}, headers=host)
    assert placed.status_code == 201, placed.text
    bill = client.post(f"{API}/sessions/{session_id}/bill", headers=host)
    assert bill.status_code == 200, bill.text
    shared_bill = client.get(f"{API}/sessions/{session_id}/bill", headers=guest).json()
    assert shared_bill["id"] == bill.json()["id"]
    assert shared_bill["table_numbers"] == [5, 6]

    floor = client.get(f"{API}/staff/floor", headers=waiter).json()["data"]
    first_floor_table = next(row for row in floor if row["id"] == first_table)
    second_floor_table = next(row for row in floor if row["id"] == second_table)
    assert first_floor_table["seats_filled"] == 4
    assert second_floor_table["seats_filled"] == 2
    assert first_floor_table["sessions"][0]["tables"] == second_floor_table["sessions"][0]["tables"]


def test_owner_can_view_sessions_but_only_staff_can_manage_access(client, owner, waiter, table_ids):
    table_id = table_ids[2]
    request = client.post(f"{API}/tables/{table_id}/activation-request", json={"display_name": "Waiting Guest"})
    assert request.status_code == 201
    session_id = request.json()["session_id"]

    pending = client.get(f"{API}/staff/sessions", headers=owner)
    assert pending.status_code == 200
    assert any(row["id"] == session_id and row["status"] == "pending" for row in pending.json()["data"])
    assert client.post(f"{API}/tables/{table_id}/approve-session", json={
        "approve": True, "session_id": session_id,
    }, headers=owner).status_code == 403

    approved = client.post(f"{API}/tables/{table_id}/approve-session", json={
        "approve": True, "session_id": session_id,
    }, headers=waiter)
    assert approved.status_code == 200 and approved.json()["status"] == "active"

    assert client.post(f"{API}/sessions/{session_id}/staff-code", headers=owner).status_code == 403
    assert client.post(f"{API}/sessions/{session_id}/staff-code", headers=waiter).status_code == 200
    assert client.post(f"{API}/sessions/{session_id}/close", headers=owner).status_code == 403
    assert client.post(f"{API}/sessions/{session_id}/close", headers=waiter).status_code == 200


def test_pending_session_cannot_order(client, table_ids, dishes):
    t = table_ids[3]
    r = client.post(f"{API}/tables/{t}/activation-request", json={})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    sid = r.json()["session_id"]
    assert add(client, h, sid, dishes["Veg Burger"]).status_code == 403
    second = client.post(f"{API}/tables/{t}/activation-request", json={"display_name": "Second Party"})
    assert second.status_code == 201 and second.json()["session_id"] != sid
    assert client.post(f"{API}/tables/{t}/activation-request", json={"display_name": "Third Party"}).status_code == 409


def test_deleted_table_number_can_be_restored_with_a_fresh_qr(client, owner, db):
    create = client.post(f"{API}/manage/tables", headers=owner, json={"number": 97, "capacity": 3})
    assert create.status_code == 201
    table_id = uuid.UUID(create.json()["id"])
    old_qr = db.scalar(select(TableQRCode).where(TableQRCode.table_id == table_id, TableQRCode.is_active.is_(True)))
    assert old_qr is not None
    old_token = old_qr.token
    assert client.post(f"{API}/manage/tables", headers=owner, json={"number": 97, "capacity": 3}).status_code == 409

    assert client.delete(f"{API}/manage/tables/{table_id}", headers=owner).status_code == 204
    db.refresh(old_qr)
    assert db.get(TableQRCode, old_qr.id).is_active is False
    restored = client.post(f"{API}/manage/tables", headers=owner, json={"number": 97, "capacity": 2})
    assert restored.status_code == 201
    assert restored.json()["id"] == str(table_id) and restored.json()["capacity"] == 2
    active_qrs = db.scalars(select(TableQRCode).where(TableQRCode.table_id == table_id, TableQRCode.is_active.is_(True))).all()
    assert len(active_qrs) == 1 and active_qrs[0].id != old_qr.id
    assert client.get(f"{API}/tables/{table_id}", params={"q": old_token}).status_code == 404
    assert client.get(f"{API}/tables/{table_id}", params={"q": active_qrs[0].token}).status_code == 200


def test_table_capacity_counts_all_guests_and_frees_seats_after_payment(client, waiter, kitchen, manager, dishes, db, table_ids):
    source_table = db.get(RestaurantTable, uuid.UUID(table_ids[1]))
    table = RestaurantTable(restaurant_id=source_table.restaurant_id, number=99, capacity=2)
    db.add(table)
    db.commit()
    table_id = str(table.id)

    sid, host, code = open_table(client, waiter, table_id, "First guest")
    guest = join(client, table_id, code, "Second guest")
    assert client.post(f"{API}/sessions/join", json={
        "table_id": table_id,
        "code": code,
        "display_name": "Third guest",
    }).status_code == 409
    assert client.post(f"{API}/tables/{table_id}/activation-request", json={"display_name": "Another party"}).status_code == 409

    add(client, host, sid, dishes["Veg Burger"])
    order_id = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).json()["id"]
    for who, status in ((kitchen, "accepted"), (kitchen, "preparing"), (kitchen, "ready"), (waiter, "served")):
        assert client.patch(f"{API}/orders/{order_id}/status", json={"status": status}, headers=who).status_code == 200
    assert client.post(f"{API}/sessions/{sid}/bill", headers=host).status_code == 200
    assert client.post(f"{API}/staff/billing/{sid}/record-payment", json={"method": "cash"}, headers=manager).status_code == 200
    assert client.get(f"{API}/sessions/{sid}", headers=host).status_code == 410
    assert client.get(f"{API}/sessions/{sid}", headers=guest).status_code == 410
    assert client.post(f"{API}/tables/{table_id}/activation-request", json={"display_name": "Next guest"}).status_code == 201


def test_two_parties_at_same_table_have_private_sessions_and_bills(client, waiter, table_ids, dishes):
    table_id = table_ids[5]
    parties = []
    for name in ("Asha", "Maya"):
        response = client.post(f"{API}/tables/{table_id}/activation-request", json={"display_name": name})
        assert response.status_code == 201
        parties.append(response.json())

    session_ids = [party["session_id"] for party in parties]
    assert session_ids[0] != session_ids[1]
    floor = client.get(f"{API}/staff/floor", headers=waiter).json()
    table = next(row for row in floor["data"] if row["id"] == str(table_id))
    assert table["session_count"] == 2
    assert {request["host_name"] for request in floor["pending_requests"]} == {"Asha", "Maya"}
    sessions = client.get(f"{API}/staff/sessions", headers=waiter).json()["data"]
    assert {row["host_name"] for row in sessions if row["table_id"] == str(table_id)} == {"Asha", "Maya"}
    assert len(client.get(f"{API}/staff/tables/{table_id}", headers=waiter).json()["sessions"]) == 2
    assert client.post(
        f"{API}/tables/{table_id}/approve-session", json={"approve": True}, headers=waiter
    ).status_code == 409

    hosts = [{"Authorization": f"Bearer {party['token']}"} for party in parties]
    codes = []
    for session_id in session_ids:
        response = client.post(
            f"{API}/tables/{table_id}/approve-session",
            json={"approve": True, "session_id": session_id},
            headers=waiter,
        )
        assert response.status_code == 200
        codes.append(response.json()["code"])

    guest_a = join(client, table_id, codes[0], "Asha's guest")
    guest_b = join(client, table_id, codes[1], "Maya's guest")
    session_a = client.get(f"{API}/sessions/{session_ids[0]}", headers=hosts[0]).json()
    session_b = client.get(f"{API}/sessions/{session_ids[1]}", headers=hosts[1]).json()
    assert {guest["name"] for guest in session_a["guests"]} == {"Asha", "Asha's guest"}
    assert {guest["name"] for guest in session_b["guests"]} == {"Maya", "Maya's guest"}

    assert add(client, hosts[0], session_ids[0], dishes["Veg Burger"]).status_code == 201
    assert add(client, hosts[1], session_ids[1], dishes["Paneer Tikka"]).status_code == 201
    carts = [client.get(f"{API}/sessions/{session_id}/cart", headers=host).json() for session_id, host in zip(session_ids, hosts)]
    assert [item["name"] for item in carts[0]["items"]] == ["Veg Burger"]
    assert [item["name"] for item in carts[1]["items"]] == ["Paneer Tikka"]
    for session_id, host in zip(session_ids, hosts):
        assert client.post(f"{API}/sessions/{session_id}/orders", json={}, headers=host).status_code == 201
    bills = [
        client.post(f"{API}/sessions/{session_id}/bill", headers=host).json()
        for session_id, host in zip(session_ids, hosts)
    ]
    assert bills[0]["id"] != bills[1]["id"]
    assert [item["name"] for item in bills[0]["items"]] == ["Veg Burger"]
    assert [item["name"] for item in bills[1]["items"]] == ["Paneer Tikka"]


def test_reject_activation(client, waiter, table_ids):
    t = table_ids[4]
    r = client.post(f"{API}/tables/{t}/activation-request", json={})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.post(f"{API}/tables/{t}/approve-session", json={"approve": False}, headers=waiter).json()["status"] == "rejected"
    assert client.get(f"{API}/sessions/{r.json()['session_id']}", headers=h).status_code == 410


def test_three_attempt_lockout(client, waiter, table_ids):
    t = table_ids[7]
    sid, host, code = open_table(client, waiter, t)
    wrong = "000000" if code != "000000" else "111111"
    left = []
    for _ in range(3):
        r = client.post(f"{API}/sessions/join", json={"table_id": t, "code": wrong})
        assert r.status_code == 401
        left.append(r.json()["error"]["attempts_left"])
    assert left == [2, 1, 0]
    # even the correct code is refused while locked out
    r = client.post(f"{API}/sessions/join", json={"table_id": t, "code": code})
    assert r.status_code == 429 and r.json()["error"]["code"] == "locked_out"


def test_expired_and_rotated_codes_rejected(client, waiter, table_ids, db):
    from datetime import timedelta
    from app.models.base import utcnow

    t = table_ids[8]
    sid, host, code = open_table(client, waiter, t)
    new = client.post(f"{API}/sessions/{sid}/staff-code", headers=waiter).json()["code"]
    assert client.post(f"{API}/sessions/join", json={"table_id": t, "code": code}).status_code == 401  # old code revoked
    for r in db.scalars(select(SessionAccessCode).where(SessionAccessCode.session_id == __import__('uuid').UUID(sid), SessionAccessCode.revoked_at.is_(None))):
        r.expires_at = utcnow() - timedelta(minutes=1)
    db.commit()
    store_clear()
    assert client.post(f"{API}/sessions/join", json={"table_id": t, "code": new}).status_code == 401  # expired


def store_clear():
    from app.core.ephemeral import store

    store.clear()


def test_guest_cannot_access_other_table(client, waiter, table_ids, dishes):
    s1, h1, _ = open_table(client, waiter, table_ids[9])
    s2, h2, _ = open_table(client, waiter, table_ids[10])
    assert client.get(f"{API}/sessions/{s2}/cart", headers=h1).status_code == 403
    assert add(client, h1, s2, dishes["Veg Burger"]).status_code == 403
    assert client.get(f"{API}/restaurants/{client.get(f'{API}/restaurants/{SLUG}').json()['id']}/wifi", headers=h1).status_code == 200


# ---------- shared cart & orders & pricing ----------
def table_with_guests(client, waiter, n):
    sid, host, code = open_table(client, waiter, n)
    return sid, host, join(client, n, code, "B"), join(client, n, code, "C")


def test_shared_cart_and_order_pricing(client, waiter, kitchen, table_ids, dishes, db):
    source_table = db.get(RestaurantTable, uuid.UUID(table_ids[1]))
    table = RestaurantTable(restaurant_id=source_table.restaurant_id, number=98, capacity=3)
    db.add(table)
    db.commit()
    sid, a, b, c = table_with_guests(client, waiter, str(table.id))
    add(client, a, sid, dishes["Veg Burger"], 2)
    add(client, b, sid, dishes["French Fries"], 1)
    add(client, c, sid, dishes["Cold Coffee"], 2)
    for h in (a, b, c):
        cart = client.get(f"{API}/sessions/{sid}/cart", headers=h).json()
        assert cart["item_count"] == 5 and len(cart["items"]) == 3
    # 2*190 + 120 + 2*150 = 800 ; discount 0 ; service 5% = 40 ; tax 5% of 840 = 42 ; total 882
    cart = client.get(f"{API}/sessions/{sid}/cart", headers=a).json()
    assert (cart["subtotal"], cart["service_charge"], cart["tax"], cart["total"]) == ("800.00", "40.00", "42.00", "882.00")
    assert {i["added_by"] for i in cart["items"]} == {"Host", "B", "C"}
    r = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=b, )
    assert r.status_code == 201 and r.json()["order_number"] == "T98-001" and r.json()["total"] == "882.00"
    assert client.get(f"{API}/sessions/{sid}/cart", headers=a).json()["items"] == []
    # kitchen sees it
    active = client.get(f"{API}/staff/orders?active_only=true", headers=kitchen).json()["data"]
    assert any(o["order_number"] == "T98-001" for o in active)


def test_same_line_merges_and_quantity_delta(client, waiter, table_ids, dishes):
    sid, a, b, _ = table_with_guests(client, waiter, table_ids[2]) if False else (None, None, None, None)
    sid, host, code = open_table(client, waiter, table_ids[11])
    add(client, host, sid, dishes["Masala Chai"])
    r = add(client, host, sid, dishes["Masala Chai"])
    items = r.json()["items"]
    assert len(items) == 1 and items[0]["quantity"] == 2
    iid = items[0]["id"]
    assert client.patch(f"{API}/cart/items/{iid}", json={"delta": 3}, headers=host).json()["items"][0]["quantity"] == 5
    assert client.patch(f"{API}/cart/items/{iid}", json={"instructions": "less sugar"}, headers=host).json()["items"][0]["instructions"] == "less sugar"
    assert client.delete(f"{API}/cart/items/{iid}", headers=host).json()["items"] == []


def test_concurrent_cart_updates_are_consistent(client, waiter, table_ids, dishes):
    import pytest
    from app.database.session import engine
    if engine.dialect.name != "postgresql":
        pytest.skip("needs real row locks: run with TEST_DATABASE_URL pointing at PostgreSQL")
    sid, host, code = open_table(client, waiter, table_ids[12])
    guests = [join(client, table_ids[12], code, f"G{i}") for i in range(4)]
    first = add(client, host, sid, dishes["Masala Chai"]).json()["items"][0]["id"]

    def bump(h):
        for _ in range(5):
            client.patch(f"{API}/cart/items/{first}", json={"delta": 1}, headers=h)

    ts = [threading.Thread(target=bump, args=(g,)) for g in guests]
    [t.start() for t in ts]; [t.join() for t in ts]
    qty = client.get(f"{API}/sessions/{sid}/cart", headers=host).json()["items"][0]["quantity"]
    assert qty == 1 + 4 * 5  # no lost updates


def test_backend_ignores_client_prices_and_blocks_unavailable(client, waiter, owner, table_ids, dishes):
    sid, host, _ = open_table(client, waiter, table_ids[5])
    r = client.post(f"{API}/sessions/{sid}/cart/items", json={"menu_item_id": dishes["Veg Burger"]["id"], "quantity": 1, "price": "0.01", "total": "1"}, headers=host)
    assert r.json()["items"][0]["unit_price"] == "190.00"
    client.patch(f"{API}/manage/items/{dishes['Gulab Jamun']['id']}/availability", json={"is_available": False}, headers=owner)
    assert add(client, host, sid, dishes["Gulab Jamun"]).status_code == 409
    client.patch(f"{API}/manage/items/{dishes['Gulab Jamun']['id']}/availability", json={"is_available": True}, headers=owner)


def test_order_idempotency_and_empty_cart(client, waiter, table_ids, dishes):
    sid, host, _ = open_table(client, waiter, table_ids[6])
    assert client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).status_code == 400
    add(client, host, sid, dishes["Masala Chai"], 2)
    h = {**host, "Idempotency-Key": "abc-123"}
    o1 = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=h)
    o2 = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=h)
    assert o1.status_code == 201 and o2.json()["id"] == o1.json()["id"]
    assert len(client.get(f"{API}/sessions/{sid}/orders", headers=host).json()["data"]) == 1


def test_stock_tracking(client, waiter, owner, table_ids, dishes):
    client.patch(f"{API}/manage/items/{dishes['Crispy Corn']['id']}/availability", json={"stock_quantity": 2}, headers=owner)
    sid, host, _ = open_table(client, waiter, table_ids[7])
    assert add(client, host, sid, dishes["Crispy Corn"], 3).status_code == 409
    add(client, host, sid, dishes["Crispy Corn"], 2)
    assert client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).status_code == 201
    m = client.get(f"{API}/menu/items/{dishes['Crispy Corn']['id']}?restaurant={SLUG}").json()
    assert m["available"] is False
    client.patch(f"{API}/manage/items/{dishes['Crispy Corn']['id']}/availability", json={"stock_quantity": None, "is_available": True}, headers=owner)


def test_order_status_workflow_and_roles(client, waiter, kitchen, manager, owner, table_ids, dishes):
    sid, host, _ = open_table(client, waiter, table_ids[8])
    add(client, host, sid, dishes["Veg Burger"])
    oid = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).json()["id"]
    st = lambda h, s: client.patch(f"{API}/orders/{oid}/status", json={"status": s}, headers=h)  # noqa: E731
    assert st(kitchen, "ready").status_code == 409         # can't skip steps
    assert st(waiter, "preparing").status_code == 403      # waiter cannot move orders into kitchen stages
    assert st(manager, "accepted").status_code == 403      # manager can observe but not advance order stages
    assert st(owner, "accepted").status_code == 403        # owner observes; staff advance order stages
    assert client.patch(f"{API}/orders/{oid}/assign", headers=manager).status_code == 403
    assert client.patch(f"{API}/orders/{oid}/assign", headers=owner).status_code == 403
    assert client.get(f"{API}/staff/orders?active_only=true", headers=owner).status_code == 200
    assert client.patch(f"{API}/orders/{oid}/assign", headers=kitchen).status_code == 200
    r = st(kitchen, "accepted")
    assert r.status_code == 200 and r.json()["estimated_ready_at"]
    assert st(kitchen, "served").status_code == 403         # kitchen can't mark served
    assert st(kitchen, "preparing").status_code == 200 and st(kitchen, "ready").status_code == 200
    assert st(waiter, "served").status_code == 200
    assert client.get(f"{API}/orders/{oid}", headers=host).json()["status"] == "served"


# ---------- service requests ----------
def test_service_request_cooldown_and_flow(client, waiter, table_ids):
    sid, host, _ = open_table(client, waiter, table_ids[9])
    r = client.post(f"{API}/sessions/{sid}/service-requests", json={"type": "need_water"}, headers=host)
    assert r.status_code == 201
    assert client.post(f"{API}/sessions/{sid}/service-requests", json={"type": "need_water"}, headers=host).status_code == 429
    assert client.post(f"{API}/sessions/{sid}/service-requests", json={"type": "cutlery"}, headers=host).status_code == 201
    rid = r.json()["id"]
    assert client.patch(f"{API}/service-requests/{rid}", json={"status": "acknowledged"}, headers=waiter).json()["status"] == "acknowledged"
    assert client.patch(f"{API}/service-requests/{rid}", json={"status": "resolved"}, headers=waiter).json()["status"] == "resolved"
    floor = {t["number"]: t["status"] for t in client.get(f"{API}/staff/floor", headers=waiter).json()["data"]}
    assert floor[9] == "service_requested"  # cutlery still open


# ---------- billing & payments ----------
def sign(secret, msg):
    return hmac.new(secret.encode(), msg.encode() if isinstance(msg, str) else msg, hashlib.sha256).hexdigest()


def fake_rzp(monkeypatch):
    class _O:
        def create(self, data):
            assert data["amount"] % 1 == 0
            return {"id": f"order_{data['receipt'][:10]}"}

    class _C:
        order = _O()

    from app.services import billing

    monkeypatch.setattr(billing, "rzp_client", lambda: _C())


def served_table(client, waiter, kitchen, table_id, dishes):
    sid, host, _ = open_table(client, waiter, table_id)
    add(client, host, sid, dishes["Veg Burger"], 2)
    oid = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).json()["id"]
    for who, s in ((kitchen, "accepted"), (kitchen, "preparing"), (kitchen, "ready"), (waiter, "served")):
        client.patch(f"{API}/orders/{oid}/status", json={"status": s}, headers=who)
    return sid, host


def test_bill_requires_orders_and_notifies(client, waiter, table_ids):
    sid, host, _ = open_table(client, waiter, table_ids[1])
    assert client.post(f"{API}/sessions/{sid}/bill", headers=host).status_code == 400


def test_full_payment_flow_closes_session(client, waiter, kitchen, owner, table_ids, dishes, monkeypatch):
    fake_rzp(monkeypatch)
    sid, host = served_table(client, waiter, kitchen, table_ids[2], dishes)
    bill = client.post(f"{API}/sessions/{sid}/bill", headers=host).json()
    assert bill["total"] == "418.95" and bill["amount_due"] == "418.95"   # 380 + 19 service + 19.95 tax
    po = client.post(f"{API}/payments/create-order", headers=host).json()
    assert po["amount"] == 41895 and po["key_id"] == "rzp_test_x"
    assert client.post(f"{API}/payments/create-order", headers=host).json()["razorpay_order_id"] == po["razorpay_order_id"]  # reuse
    # forged signature is refused and does NOT mark paid
    bad = client.post(f"{API}/payments/verify", json={"razorpay_order_id": po["razorpay_order_id"], "razorpay_payment_id": "pay_1", "razorpay_signature": "deadbeef"}, headers=host)
    assert bad.status_code == 400
    assert client.get(f"{API}/sessions/{sid}/bill", headers=host).json()["status"] == "open"
    good = sign("rzp_secret_x", f"{po['razorpay_order_id']}|pay_1")
    ok = client.post(f"{API}/payments/verify", json={"razorpay_order_id": po["razorpay_order_id"], "razorpay_payment_id": "pay_1", "razorpay_signature": good}, headers=host)
    assert ok.status_code == 200 and ok.json()["status"] == "captured"
    # verify twice is harmless
    assert client.post(f"{API}/payments/verify", json={"razorpay_order_id": po["razorpay_order_id"], "razorpay_payment_id": "pay_1", "razorpay_signature": good}, headers=host).status_code in (200, 410)
    detail = client.get(f"{API}/payments/{po['payment_id']}", headers=owner)
    assert detail.status_code == 200
    bill_history = detail.json()["bill"]
    assert bill_history["table_number"] == 2 and bill_history["status"] == "paid"
    assert bill_history["items"][0]["name"] == "Veg Burger" and bill_history["receipt_number"]
    payment_history = client.get(f"{API}/staff/payments", headers=owner).json()["data"]
    listed_payment = next(payment for payment in payment_history if payment["id"] == po["payment_id"])
    assert listed_payment["table_number"] == bill_history["table_number"]


def test_session_closed_after_payment_and_code_dead(client, waiter, kitchen, table_ids, dishes, monkeypatch, db):
    fake_rzp(monkeypatch)
    t = table_ids[3]
    sid, host, code = open_table(client, waiter, t)
    add(client, host, sid, dishes["Masala Chai"])
    oid = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).json()["id"]
    for who, s in ((kitchen, "accepted"), (kitchen, "preparing"), (kitchen, "ready"), (waiter, "served")):
        client.patch(f"{API}/orders/{oid}/status", json={"status": s}, headers=who)
    client.post(f"{API}/sessions/{sid}/bill", headers=host)
    po = client.post(f"{API}/payments/create-order", headers=host).json()
    sig = sign("rzp_secret_x", f"{po['razorpay_order_id']}|pay_9")
    client.post(f"{API}/payments/verify", json={"razorpay_order_id": po["razorpay_order_id"], "razorpay_payment_id": "pay_9", "razorpay_signature": sig}, headers=host)
    assert db.get(TableSession, __import__("uuid").UUID(sid)).status == "closed"
    # old token & old code are dead; the table can start a brand-new session
    assert client.get(f"{API}/sessions/{sid}/cart", headers=host).status_code == 410
    assert client.post(f"{API}/sessions/join", json={"table_id": t, "code": code}).status_code == 401
    sid2, _, code2 = open_table(client, waiter, t)
    assert sid2 != sid and code2


def test_webhook_signature_idempotency_and_amount_check(client, waiter, kitchen, table_ids, dishes, monkeypatch):
    fake_rzp(monkeypatch)
    sid, host = served_table(client, waiter, kitchen, table_ids[4], dishes)
    client.post(f"{API}/sessions/{sid}/bill", headers=host)
    po = client.post(f"{API}/payments/create-order", headers=host).json()
    body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_w1", "order_id": po["razorpay_order_id"], "amount": po["amount"], "method": "upi"}}}}).encode()
    hdr = {"x-razorpay-signature": sign("whsec_x", body), "x-razorpay-event-id": "evt_1", "content-type": "application/json"}
    assert client.post(f"{API}/payments/webhook", content=body, headers={**hdr, "x-razorpay-signature": "bad"}).status_code == 400
    assert client.post(f"{API}/payments/webhook", content=body, headers=hdr).json()["status"] == "processed"
    assert client.post(f"{API}/payments/webhook", content=body, headers=hdr).json()["status"] == "duplicate"   # replay
    pay = client.get(f"{API}/payments/{po['payment_id']}", headers=waiter).json()
    assert pay["status"] == "captured" and pay["method"] == "upi"
    # mismatched amount is refused
    sid2, host2 = served_table(client, waiter, kitchen, table_ids[5], dishes)
    client.post(f"{API}/sessions/{sid2}/bill", headers=host2)
    po2 = client.post(f"{API}/payments/create-order", headers=host2).json()
    body2 = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_w2", "order_id": po2["razorpay_order_id"], "amount": 100}}}}).encode()
    r = client.post(f"{API}/payments/webhook", content=body2, headers={"x-razorpay-signature": sign("whsec_x", body2), "x-razorpay-event-id": "evt_2"})
    assert r.status_code == 400
    assert client.get(f"{API}/payments/{po2['payment_id']}", headers=waiter).json()["status"] == "created"


def test_manager_handles_cash_payment_and_close_rules(client, waiter, kitchen, manager, table_ids, dishes):
    sid, host = served_table(client, waiter, kitchen, table_ids[6], dishes)
    client.post(f"{API}/sessions/{sid}/bill", headers=host)
    assert client.post(f"{API}/sessions/{sid}/close", headers=waiter).status_code == 409   # unpaid: waiter can't force-close
    assert client.post(f"{API}/staff/billing/{sid}/record-payment", json={"method": "cash"}, headers=waiter).status_code == 403
    r = client.post(f"{API}/staff/billing/{sid}/record-payment", json={"method": "cash"}, headers=manager)
    assert r.status_code == 200 and r.json()["method"] == "cash"
    assert client.get(f"{API}/sessions/{sid}", headers=host).status_code == 410


def test_payment_with_active_orders_keeps_session_until_served(client, waiter, kitchen, manager, table_ids, dishes):
    sid, host, _ = open_table(client, waiter, table_ids[10])
    add(client, host, sid, dishes["Masala Chai"])
    oid = client.post(f"{API}/sessions/{sid}/orders", json={}, headers=host).json()["id"]
    client.post(f"{API}/sessions/{sid}/bill", headers=host)
    client.post(f"{API}/staff/billing/{sid}/record-payment", json={"method": "cash"}, headers=manager)
    assert client.get(f"{API}/sessions/{sid}", headers=host).status_code == 200   # still open: order in progress
    for who, s in ((kitchen, "accepted"), (kitchen, "preparing"), (kitchen, "ready"), (waiter, "served")):
        client.patch(f"{API}/orders/{oid}/status", json={"status": s}, headers=who)
    assert client.get(f"{API}/sessions/{sid}", headers=host).status_code == 410   # closes once served


# ---------- games / wifi / analytics ----------
def test_tictactoe_server_authoritative(client, waiter, table_ids):
    sid, a, code = open_table(client, waiter, table_ids[11])
    b = join(client, table_ids[11], code, "B")
    room = client.post(f"{API}/games/rooms", json={"game": "tictactoe", "scope": "table"}, headers=a).json()
    rid = room["id"]
    assert client.post(f"{API}/games/rooms/{rid}/action", json={"cell": 0}, headers=a).status_code == 409   # waiting for opponent
    client.post(f"{API}/games/rooms/{rid}/join", headers=b)
    mv = lambda h, c: client.post(f"{API}/games/rooms/{rid}/action", json={"cell": c}, headers=h)  # noqa: E731
    assert mv(b, 4).status_code == 409                    # not your turn
    for h, c in ((a, 0), (b, 3), (a, 1), (b, 4), (a, 2)):
        assert mv(h, c).status_code == 200
    final = client.get(f"{API}/games/rooms/{rid}", headers=a).json()
    assert final["status"] == "finished" and final["state"]["winner"] == "Host"


def test_game_room_other_table_blocked_and_no_secret_leak(client, waiter, table_ids):
    s1, a, _ = open_table(client, waiter, table_ids[12])
    s2, b, _ = open_table(client, waiter, table_ids[1])
    room = client.post(f"{API}/games/rooms", json={"game": "number_guess", "scope": "table"}, headers=a).json()
    assert "secret" not in json.dumps(room)
    assert client.get(f"{API}/games/rooms/{room['id']}", headers=b).status_code == 403
    rw = client.post(f"{API}/games/rooms", json={"game": "quiz", "scope": "restaurant"}, headers=a).json()
    assert client.post(f"{API}/games/rooms/{rw['id']}/join", headers=b).status_code == 200


def test_quiz_players_receive_separate_question_sequences(client, waiter, table_ids, db):
    from app.models import GameRoom

    _, host, _ = open_table(client, waiter, table_ids[2])
    _, other_player, _ = open_table(client, waiter, table_ids[3])
    room = client.post(
        f"{API}/games/rooms",
        json={"game": "quiz", "scope": "restaurant"},
        headers=host,
    ).json()
    joined = client.post(f"{API}/games/rooms/{room['id']}/join", headers=other_player).json()
    assert room["state"]["current"]["q"] != joined["state"]["current"]["q"]

    game_room = db.get(GameRoom, uuid.UUID(room["id"]))
    host_round = game_room.state["rounds"][room["players"][0]["guest_id"]]
    answer = host_round["qs"][0]["a"]
    moved = client.post(
        f"{API}/games/rooms/{room['id']}/action",
        json={"answer": answer},
        headers=host,
    )
    assert moved.status_code == 200
    assert moved.json()["state"]["index"] == 1

    other_state = client.get(f"{API}/games/rooms/{room['id']}", headers=other_player).json()["state"]
    assert other_state["index"] == 0
    assert other_state["current"]["q"] == joined["state"]["current"]["q"]


def test_analytics_uses_real_data(client, owner):
    o = client.get(f"{API}/analytics/overview", headers=owner).json()
    assert Decimal(o["revenue"]) > 0 and o["total_orders"] > 0          # produced by the tests above
    assert o["payment_methods"]
    pop = client.get(f"{API}/analytics/popular-items", headers=owner).json()
    assert pop["most"][0]["quantity"] >= pop["most"][-1]["quantity"]
    assert client.get(f"{API}/analytics/export?kind=sales", headers=owner).text.startswith("captured_at")


def test_validation_error_shape(client):
    r = client.post(f"{API}/auth/login", json={"email": "not-an-email", "password": ""})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"
