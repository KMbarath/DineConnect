# Database

35 tables, created by Alembic migration `0001_initial_schema`. UUID primary keys everywhere. Every tenant-owned table has an indexed
`restaurant_id` FK (`ON DELETE CASCADE`). Soft-delete (`deleted_at`) on restaurants, users, tables, categories, menu items.
Money is `NUMERIC(10,2)`. Status columns are plain strings validated in the API (no Postgres enums → painless migrations).

| Area | Tables |
|---|---|
| Tenancy & auth | restaurants, users, roles, user_roles (platform roles), restaurant_staff (per-restaurant role), restaurant_settings, restaurant_wifi_settings |
| Floor | restaurant_tables, table_qr_codes (rotatable tokens), table_sessions, session_access_codes (hash only), session_guests |
| Menu | menu_categories, menu_items, menu_item_images, menu_item_variants, menu_item_addons, menu_item_availability (time windows) |
| Ordering | carts, cart_items, orders, order_items (price snapshots), order_status_history, service_requests |
| Billing | bills, bill_items, payments, payment_webhook_events (unique `event_id`), refunds |
| Engagement | games, game_rooms, game_players, game_scores |
| Ops | notifications, audit_logs |

Key constraints: `uq_one_open_session_per_table` (partial unique), `uq_cart_session`, `uq_order_number(restaurant_id, order_number)`,
`uq_order_idempotency(session_id, idempotency_key)`, unique `razorpay_order_id` / `razorpay_payment_id`, unique webhook `event_id`.

Migrations: `cd backend && alembic revision --autogenerate -m "msg" && alembic upgrade head`.
