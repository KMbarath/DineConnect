from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url

ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(ROOT_ENV), extra="ignore")

    app_env: str = "development"
    database_url_override: str | None = Field(
        default=None,
        validation_alias=AliasChoices("DATABASE_URL_OVERRIDE", "DATABASE_URL"),
    )
    postgres_user: str = "restaurant_admin"
    postgres_password: str = ""
    postgres_db: str = "restaurant_platform"
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    redis_url: str | None = None

    secret_key: str = "dev-only-change-me"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    guest_token_expire_hours: int = 12
    cors_origins: str = "http://localhost:3000"
    customer_restaurant_slug: str = "the-grand-kitchen"
    public_app_url: str = "http://localhost:3000"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True

    session_code_length: int = 6
    session_code_ttl_minutes: int = 15
    session_code_max_attempts: int = 3
    session_code_lockout_minutes: int = 10
    session_idle_expiry_hours: int = 6
    service_request_cooldown_seconds: int = 60
    seed_demo_data: bool = False
    seed_superadmin_email: str = "admin@platform.demo"
    seed_superadmin_password: str = ""
    seed_demo_password: str = ""

    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    @property
    def database_url(self) -> str | URL:
        if self.database_url_override:
            url = make_url(self.database_url_override)
            if url.drivername in ("postgres", "postgresql"):
                return url.set(drivername="postgresql+psycopg")
            return url
        # URL.create escapes special characters in the password safely.
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def razorpay_enabled(self) -> bool:
        return bool(self.razorpay_key_id and self.razorpay_key_secret)


@lru_cache
def get_settings() -> Settings:
    return get_settings_uncached()


def get_settings_uncached() -> Settings:
    return Settings()
