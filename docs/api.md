# API

Interactive docs: `/docs` (Swagger) when `APP_ENV != production`. Base path `/api/v1`. Errors always look like
`{"error": {"code": "invalid_code", "message": "…human readable…", …extras}}`; validation errors add `fields: [{field, message}]`.
Auth: `Authorization: Bearer <jwt>`. Staff accounts that belong to several restaurants (and super admins) pass `X-Restaurant-Id`.

* **Auth** — `POST /auth/login | refresh | logout`, `GET /auth/me`
* **Public** — `GET /restaurants/{slug}[/settings]`, `GET /tables/{id}?q=<qr>`, `GET /menu`, `/menu/categories`, `/menu/items[/{id}]?restaurant=<slug>`
* **Entry flow** — `POST /tables/{id}/activation-request`, `POST /tables/{id}/approve-session {approve}`, `POST /sessions/join`,
  `GET /sessions/{id}`, `POST /sessions/{id}/claim-code | code | staff-code | close`, `GET /tables/{id}/qr`, `/nfc-url`, `POST /tables/{id}/qr/rotate`
* **Cart** — `GET|POST /sessions/{id}/cart[/items]`, `PATCH|DELETE /cart/items/{id}`
* **Orders** — `POST|GET /sessions/{id}/orders` (send `Idempotency-Key`), `GET /orders/{id}`, `PATCH /orders/{id}/status|assign`, `POST /orders/{id}/cancel-request`
* **Service** — `POST /sessions/{id}/service-requests`, `GET /staff/service-requests`, `PATCH /service-requests/{id}`
* **Bill & pay** — `POST|GET /sessions/{id}/bill`, `POST /payments/create-order | verify | webhook`, `GET /payments/{id}`,
  `POST /staff/billing/{session}/record-payment`, `POST /payments/{id}/refund`
* **Wi-Fi** — `GET /restaurants/{restaurant_id}/wifi` (guest of that restaurant only)
* **Games** — `GET /games`, `POST|GET /games/rooms`, `POST /games/rooms/{id}/join|action`, `GET /games/{slug}/leaderboard`
* **Staff** — `GET /staff/floor | tables/{id} | sessions | orders | billing | payments | notifications | inventory`
* **Manage** — `/manage/categories|items|tables|staff|settings|restaurant|wifi`; **Platform** — `/platform/restaurants`
* **Analytics** — `/analytics/overview | sales | orders | popular-items | table-performance | export?kind=sales|orders`
* **WebSocket** — `/ws/session?token=<guest jwt>`, `/ws/staff?token=<staff jwt>&restaurant_id=<id>`; client messages: `ping`, `resync`, `subscribe_game`.
