import asyncio
import logging
import sys
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from starlette.concurrency import run_in_threadpool

from app.api.v1 import analytics, auth, customer, manage, ordering, public, staff
from app.core import errors
from app.core.config import get_settings
from app.database.session import SessionLocal, engine
from app.middleware.security import SecurityHeaders
from app.services import sessions as sessions_svc
from app.services import reservations as reservations_svc
from app.websocket import routes as ws_routes

logging.basicConfig(level=logging.INFO, stream=sys.stdout, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("app")


async def _expire_loop():
    while True:
        await asyncio.sleep(300)
        try:
            def run():
                with SessionLocal() as db:
                    return sessions_svc.expire_idle_sessions(db)
            n = await run_in_threadpool(run)
            if n:
                log.info("expired %s idle sessions", n)
        except Exception:
            log.exception("session expiry sweep failed")


async def _reservation_loop():
    while True:
        await asyncio.sleep(30)
        try:
            def run():
                with SessionLocal() as db:
                    return reservations_svc.sweep_reservations(db)
            n = await run_in_threadpool(run)
            if n:
                log.info("processed %s customer reservations", n)
        except Exception:
            log.exception("reservation reminder sweep failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    tasks = (asyncio.create_task(_expire_loop()), asyncio.create_task(_reservation_loop()))
    yield
    for task in tasks:
        task.cancel()


settings = get_settings()
app = FastAPI(title="Restaurant QR + NFC Ordering Platform", version="1.0.0", lifespan=lifespan,
              docs_url="/docs" if settings.app_env != "production" else None, redoc_url=None)
errors.install(app)
app.add_middleware(SecurityHeaders)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=False,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Restaurant-Id"],
                   expose_headers=["X-Table-Url"])

v1 = APIRouter(prefix="/api/v1")
for r in (auth.router, customer.router, customer.staff_router, public.router, ordering.router, staff.router, manage.router, manage.platform, analytics.router):
    v1.include_router(r)
app.include_router(v1)
app.include_router(ws_routes.router)


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.get("/health/db", tags=["health"])
def health_db():
    with engine.connect() as c:
        c.execute(text("select 1"))
    return {"status": "ok", "database": "up"}
