from app.core.config import Settings


def test_neon_database_url_uses_psycopg_driver(monkeypatch):
    monkeypatch.delenv("DATABASE_URL_OVERRIDE", raising=False)
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@db.example/test")
    settings = Settings(_env_file=None)

    url = settings.database_url

    assert url.drivername == "postgresql+psycopg"
    assert url.host == "db.example"


def test_database_url_override_takes_precedence_over_neon_url():
    settings = Settings(
        _env_file=None,
        DATABASE_URL_OVERRIDE="sqlite:///override.db",
        DATABASE_URL="postgresql://user:pass@db.example/test",
    )

    assert str(settings.database_url) == "sqlite:///override.db"
