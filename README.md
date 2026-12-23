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
| Customer online ordering | http://localhost:3000/order |
| Customer sign up / sign in | http://localhost:3000/customer/signup · http://localhost:3000/customer/login |
| Table reservations | http://localhost:3000/customer/reservations |
| Staff app | http://localhost:3000/staff/login |
| Create a restaurant owner account | http://localhost:3000/staff/signup |
| Owner workspace | http://localhost:3000/owner/dashboard |
| API docs (Swagger) | http://localhost:8000/docs |
| Health | http://localhost:8000/health · http://localhost:8000/health/db |

The container start-up runs `alembic upgrade head` and the seed automatically.
Docker Compose uses the local PostgreSQL service by default, even if `.env` contains a `DATABASE_URL` for another database. To deliberately use an external database, set `DATABASE_URL_OVERRIDE` in `.env`; migrations then run against that database.

Restaurant owners can create a workspace from the landing page. Registration creates the restaurant and owner account together, then signs the owner in. Choose a unique restaurant URL name; optional FSSAI license/registration number and GSTIN can be added during signup or edited later in **Owner → Settings → Restaurant profile**. The owner can add tables and menu items from the workspace. Existing demo-owner credentials remain controlled by the seed settings and are not changed by public signup.

Online ordering and table QR ordering are separate customer flows. Online customers create an account and choose pickup or delivery; table QR guests continue using the existing waiter-approved dining session. Managers manage online orders and reservations under **Online orders**. Owners can view those records but cannot change them.

Reservations are held for 90 minutes and use the restaurant's configured timezone. Customers receive an email 15 minutes before their booking asking them to confirm attendance; unconfirmed reservations are released at the booked time. Configure `CUSTOMER_RESTAURANT_SLUG`, `PUBLIC_APP_URL`, and `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` in `.env` to enable reservation bookings and reminder emails. The reservation API returns a clear error while SMTP is not configured.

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
