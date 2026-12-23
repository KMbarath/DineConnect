from sqlalchemy import select

from app.models import Restaurant, RestaurantSettings, RestaurantStaff

API = "/api/v1"


def test_owner_signup_creates_restaurant_and_signs_owner_in(client, db):
    response = client.post(f"{API}/auth/owner-signup", json={
        "restaurant_name": "Harbor Bistro",
        "slug": "harbor-bistro",
        "owner_name": "  Alex Owner  ",
        "email": "Alex.Owner@example.com",
        "password": "StrongPass123",
        "fssai_number": "12345678901234",
        "gstin": "22aaaaa0000a1z5",
    })

    assert response.status_code == 201, response.text
    data = response.json()
    assert data["user"]["full_name"] == "Alex Owner"
    assert data["user"]["email"] == "alex.owner@example.com"
    assert data["user"]["memberships"][0]["role"] == "owner"
    assert data["restaurant"]["slug"] == "harbor-bistro"
    assert client.get(f"{API}/auth/me", headers={
        "Authorization": f"Bearer {data['access_token']}",
    }).status_code == 200

    restaurant = db.scalar(select(Restaurant).where(Restaurant.slug == "harbor-bistro"))
    assert restaurant.name == "Harbor Bistro"
    assert restaurant.fssai_number == "12345678901234"
    assert restaurant.gstin == "22AAAAA0000A1Z5"
    assert db.scalar(select(RestaurantSettings).where(
        RestaurantSettings.restaurant_id == restaurant.id,
    ))
    assert db.scalar(select(RestaurantStaff).where(
        RestaurantStaff.restaurant_id == restaurant.id,
    ))

    headers = {"Authorization": f"Bearer {data['access_token']}"}
    settings = client.get(f"{API}/manage/settings", headers=headers).json()
    assert settings["restaurant"]["fssai_number"] == "12345678901234"
    assert settings["restaurant"]["gstin"] == "22AAAAA0000A1Z5"
    updated = client.put(f"{API}/manage/restaurant", headers=headers, json={
        "fssai_number": None,
        "gstin": None,
    })
    assert updated.status_code == 200
    settings = client.get(f"{API}/manage/settings", headers=headers).json()
    assert settings["restaurant"]["fssai_number"] is None
    assert settings["restaurant"]["gstin"] is None


def test_owner_signup_rejects_existing_email_and_restaurant_slug(client):
    payload = {
        "restaurant_name": "New Restaurant",
        "slug": "new-restaurant",
        "owner_name": "New Owner",
        "email": "new-owner@example.com",
        "password": "StrongPass123",
    }
    assert client.post(f"{API}/auth/owner-signup", json=payload).status_code == 201

    duplicate_email = {**payload, "slug": "different-place"}
    assert client.post(f"{API}/auth/owner-signup", json=duplicate_email).status_code == 409

    duplicate_slug = {**payload, "email": "another-owner@example.com"}
    assert client.post(f"{API}/auth/owner-signup", json=duplicate_slug).status_code == 409


def test_owner_signup_rejects_short_password_and_invalid_slug(client):
    payload = {
        "restaurant_name": "Another Restaurant",
        "slug": "Bad Slug",
        "owner_name": "Another Owner",
        "email": "another-owner@example.com",
        "password": "short",
    }

    assert client.post(f"{API}/auth/owner-signup", json=payload).status_code == 422


def test_owner_signup_validates_optional_registration_number_formats(client):
    payload = {
        "restaurant_name": "Registration Test",
        "slug": "registration-test",
        "owner_name": "Test Owner",
        "email": "registration-test@example.com",
        "password": "StrongPass123",
        "fssai_number": "1234",
        "gstin": "not-a-gstin",
    }

    assert client.post(f"{API}/auth/owner-signup", json=payload).status_code == 422
