# Architecture

```
 Phone (guest)         Tablet/Desktop (staff)
   Next.js app  ──────────  Next.js app
      │  REST + WS               │  REST + WS
      └──────────►  FastAPI  ◄───┘          Razorpay ──webhook──►  /payments/webhook
                      │  SQLAlchemy
        PostgreSQL ◄──┤──► Redis (rate limits, one-time code hand-off; in-memory fallback in dev)
```

* **Three UIs, one Next.js app:** customer (`/r/{slug}/table/{id}/…`), staff (`/staff/…`), owner admin (`/admin/…`).
* **Frontend ↔ backend:** JSON over REST at `/api/v1`; live updates over WebSockets at `/ws/session` (guests) and `/ws/staff` (staff).
  Every (re)connect sends a `snapshot`; clients resync from it, so a phone that sleeps never shows stale data.
* **Services layer** (`backend/app/services`) holds all rules; routers are thin. All money math is in `services/pricing.py`.

## Trust model
| Actor | Credential | Scope |
|---|---|---|
| Guest | JWT `typ=guest` carrying session id, issued on activation request or successful code join | exactly one table session; dies the moment the session closes |
| Staff | JWT `typ=staff` (30 min) + single-use rotating refresh token | restaurant resolved from **DB membership**, never from a client-supplied id |
| Super admin | role in `user_roles` | platform endpoints; must name a restaurant to act inside one |

The QR URL identifies a table; it never authorizes ordering. Tokens in the URL (`?q=`) can be rotated to retire printed codes.

## Session lifecycle
`none → pending (guest asked) → active (waiter approved, one-time code issued) → bill_requested → closed` (or `rejected` / `expired`).
A partial unique index guarantees one live session per table. The code is an HMAC (peppered with the server secret) — the plaintext
exists only in a short-lived store so the host's phone can claim it once. Joining is limited to 3 wrong tries per device/table, plus a
table-wide cap, then a lock-out; codes expire, rotate and are revoked on close.

## Shared cart & concurrency
One `carts` row per session. Every mutation does `SELECT … FOR UPDATE` on that row, merges identical lines, bumps `version`,
and broadcasts the whole cart. Quantity edits are *deltas* so simultaneous taps add up instead of overwriting (verified by a 4-phone × 5-tap test).
Order placement locks the session, dish and table rows, snapshots prices into `order_items`, decrements tracked stock, and is idempotent via an `Idempotency-Key`.

## Payments
Backend computes the bill → creates a Razorpay order → client opens Checkout → backend verifies the HMAC signature **and/or** the signed webhook.
`settle()` is idempotent and is the only path that marks money received. Webhooks are de-duplicated on `x-razorpay-event-id` and amount-checked.
A session closes only when the bill is fully paid **and** no order is still in the kitchen/floor pipeline.

## Realtime events
`activation_requested/approved/rejected`, `guest_joined`, `cart_item_added/updated/removed`, `cart_updated`, `order_placed/accepted/preparing/ready/served/cancelled`,
`service_requested/acknowledged`, `bill_requested`, `payment_completed/failed`, `session_closed`, `game_player_joined`, `game_state_updated`.
Channels are `staff:{restaurant}`, `sess:{session}`, `game:{room}`; a socket can only subscribe to channels its token authorises.
