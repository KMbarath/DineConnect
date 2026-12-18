# Setup & operations

1. `cp .env.example .env` and fill it in (the repo already ships a working dev `.env`). **Never commit `.env`.**
2. `docker compose up --build`, or use `infrastructure/scripts/dev-local.sh`.
3. Open http://localhost:3000/staff/login.

## Production checklist
* Terminate TLS in front (Caddy / nginx / cloud LB); set `APP_ENV=production` (disables Swagger and demo seed).
* Strong `SECRET_KEY` (`openssl rand -hex 32`) and a new `POSTGRES_PASSWORD`. Remove `SEED_*` passwords.
* `CORS_ORIGINS` = your web origin only. `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` must be `https://` / `wss://`.
* Redis is required when running more than one API process (rate limits and the one-time-code hand-off live there; WebSocket fan-out is currently in-process — see Known limits).
* Switch Razorpay keys from test to live, register the webhook, keep the webhook secret private.
* Back up Postgres; the audit_logs table is append-only by convention — ship it to cold storage periodically.

## Known limits (honest list)
* **WebSocket fan-out is per-process.** One API instance (or sticky routing) works today; for horizontal scale add Redis pub/sub in `websocket/manager.py`.
* Analytics aggregate in Python — fine for a pilot restaurant, move to SQL `date_trunc` before large volumes.
* Dish photos are URLs you paste in (no upload/storage service yet); the seed menu ships without photos.
* Apple Pay / Google Pay appear only if Razorpay enables them for your merchant account, device and region — nothing is hard-coded.
* Bills are not split per guest — one consolidated table bill, as specified.
