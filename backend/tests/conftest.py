import os
import tempfile

# Isolated SQLite DB per test run; never touches the real PostgreSQL.
_db = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ.update(DATABASE_URL_OVERRIDE=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_db}", REDIS_URL="", SECRET_KEY="test-secret-key-0123456789abcdef0123",
                  RAZORPAY_KEY_ID="rzp_test_x", RAZORPAY_KEY_SECRET="rzp_secret_x", RAZORPAY_WEBHOOK_SECRET="whsec_x",
                  SEED_SUPERADMIN_PASSWORD="Admin@12345", SEED_DEMO_PASSWORD="Demo@12345", SEED_DEMO_DATA="true", APP_ENV="test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.ephemeral import store  # noqa: E402
from app.database.session import SessionLocal, engine  # noqa: E402
from app.models import Base  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema():
    if engine.dialect.name == "postgresql":
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    from app import seed

    with SessionLocal() as db:
        seed.seed_core(db)
        seed.seed_demo(db)
    yield


@pytest.fixture(autouse=True)
def _clean_store():
    """Each test starts with no live table sessions and empty rate-limit state."""
    from sqlalchemy import update

    from app.models import OPEN_STATUSES, TableSession

    store.clear()
    with SessionLocal() as s:
        s.execute(update(TableSession).where(TableSession.status.in_(OPEN_STATUSES)).values(status="closed"))
        s.commit()
    yield


@pytest.fixture
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


SLUG = "the-grand-kitchen"


def login(client, email, pw="Demo@12345"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def waiter(client):
    return login(client, "waiter@grandkitchen.demo")


@pytest.fixture
def kitchen(client):
    return login(client, "kitchen@grandkitchen.demo")


@pytest.fixture
def owner(client):
    return login(client, "owner@grandkitchen.demo")


@pytest.fixture
def manager(client):
    return login(client, "manager@grandkitchen.demo")


def tables(client, owner):
    return {t["number"]: t["id"] for t in client.get("/api/v1/manage/tables", headers=owner).json()["data"]}


@pytest.fixture
def table_ids(client, owner):
    return tables(client, owner)


def menu(client):
    items = client.get(f"/api/v1/menu/items?restaurant={SLUG}").json()["data"]
    return {i["name"]: i for i in items}


@pytest.fixture
def dishes(client):
    return menu(client)


def open_table(client, waiter, table_id, name="Host"):
    """Full activation flow. Returns (session_id, host_headers, code)."""
    r = client.post(f"/api/v1/tables/{table_id}/activation-request", json={"display_name": name})
    assert r.status_code == 201, r.text
    d = r.json()
    h = {"Authorization": f"Bearer {d['token']}"}
    a = client.post(f"/api/v1/tables/{table_id}/approve-session", json={"approve": True}, headers=waiter)
    assert a.status_code == 200, a.text
    return d["session_id"], h, a.json()["code"]


def join(client, table_id, code, name="Guest"):
    r = client.post("/api/v1/sessions/join", json={"table_id": table_id, "code": code, "display_name": name})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}
