# Restaurant QR + NFC Smart Ordering Platform

A table-side ordering platform: guests scan a QR code (or tap an NFC tag), browse the menu, get the waiter's OK,
share one live cart across phones, order, call a waiter, play games, split nothing — and pay on their phone.
Staff get a live floor map, a kitchen display, billing and analytics. Multi-tenant from day one.

**Stack:** Next.js 14 (App Router) · React · TypeScript · Tailwind · TanStack Query · React Hook Form + Zod ·
FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL · Redis · WebSockets · Razorpay.

## Quick start (Docker)

```bash
# 1. Your PostgreSQL username/password live in .env (already created for you):
#       POSTGRES_USER / POSTGRES_PASSWORD / POSTGRES_DB
#    Change the password before you ever deploy anywhere.
docker compose up --build
```

| What | URL |
|---|---|
| Customer demo (Table 5) | find the link in **Staff → Tables & QR** after signing in, or `http://localhost:3000/r/the-grand-kitchen/table/<table-uuid>?q=<qr-token>` |
| Staff app | http://localhost:3000/staff/login |
| Owner admin | http://localhost:3000/admin/dashboard |
| API docs (Swagger) | http://localhost:8000/docs |
| Health | http://localhost:8000/health · http://localhost:8000/health/db |

The container start-up runs `alembic upgrade head` and the seed automatically.

### Without Docker

```bash
./infrastructure/scripts/dev-local.sh setup   # creates role+DB from .env, installs deps, migrates, seeds
./infrastructure/scripts/dev-local.sh run     # API on :8000, web on :3000
```

## Demo accounts (seeded only when `SEED_DEMO_DATA=true`; passwords come from `.env`)

| Role | Email | Password |
|---|---|---|
| Owner | owner@grandkitchen.demo | `SEED_DEMO_PASSWORD` (default `Demo@12345`) |
| Manager | manager@grandkitchen.demo | same |
| Waiter | waiter@grandkitchen.demo | same |
| Kitchen | kitchen@grandkitchen.demo | same |
| Platform admin | admin@platform.demo | `SEED_SUPERADMIN_PASSWORD` (default `Admin@12345`) |

**Try the full flow in 2 minutes:** sign in as the waiter in one window (Floor), open the customer link for a table in a phone-sized
window → *Request ordering access* → approve in the waiter window → the guest phone shows the one-time code →
open the same table link in a second window → *Join existing session* → add dishes from both → *Place order* →
sign in as kitchen to move it through Accepted → Preparing → Ready → waiter marks Served → customer *Request bill* →
the manager records cash (or pay online once Razorpay test keys are set).

## Razorpay

Put **test** keys in `.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`).
In the Razorpay dashboard add a webhook to `https://<your-host>/api/v1/payments/webhook` with events
`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`. For local testing expose the API with a tunnel.
Without keys, online payment returns a clear "not set up" message and staff can still record cash/card/UPI at the counter —
nothing ever pretends to be paid.

## Tests

```bash
cd backend && pytest -q                                   # fast, SQLite
TEST_DATABASE_URL=postgresql+psycopg://USER:PASS@localhost/restaurant_platform_test pytest -q   # real Postgres, includes the concurrency test
cd frontend && npm test && npm run lint                   # vitest + tsc
```

## Docs
[`docs/architecture.md`](docs/architecture.md) · [`docs/database.md`](docs/database.md) · [`docs/api.md`](docs/api.md) · [`docs/setup.md`](docs/setup.md)
