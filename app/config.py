"""Settings, read once from environment variables (or a local .env file)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    environment: Literal["development", "production"] = "development"
    database_url: str = ""
    allow_registration: bool = True
    session_days: int = 30
    allowed_hosts: str = "*"
    log_level: str = "INFO"
    content_dir: Path = ROOT / "content"
    web_dir: Path = ROOT / "web"
    max_body_bytes: int = 256 * 1024

    @property
    def accounts_enabled(self) -> bool:
        return bool(self.database_url)

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def host_list(self) -> list[str]:
        return [h.strip() for h in self.allowed_hosts.split(",") if h.strip()]

    @model_validator(mode="after")
    def refuse_unsafe_production(self) -> "Settings":
        """Stop at startup rather than run in production with a development default."""
        if self.is_production:
            if "change-me" in self.database_url:
                raise ValueError("DATABASE_URL still contains the example password")
            if "*" in self.host_list:
                raise ValueError("Set ALLOWED_HOSTS to your domain in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
