from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()
_url = settings.database_url
_kwargs = {"pool_pre_ping": True}
if str(_url).startswith("sqlite"):
    _kwargs = {"connect_args": {"check_same_thread": False}}
    from sqlalchemy.pool import StaticPool

    _kwargs["poolclass"] = StaticPool

engine = create_engine(_url, **_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
