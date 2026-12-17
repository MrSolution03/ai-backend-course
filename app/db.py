"""Database engine and the per-request session dependency."""

from collections.abc import Iterator
from functools import lru_cache

from fastapi import HTTPException
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        get_settings().database_url,
        pool_pre_ping=True,  # replaces connections that died, e.g. after a database restart
        connect_args={"connect_timeout": 5},
    )


def get_db() -> Iterator[Session]:
    """One session per request. Routes commit explicitly; anything else rolls back."""
    if not get_settings().accounts_enabled:
        raise HTTPException(503, "Accounts are not configured on this server.")
    with sessionmaker(get_engine(), expire_on_commit=False)() as session:
        yield session
