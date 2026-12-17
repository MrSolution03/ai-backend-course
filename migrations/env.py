"""Alembic entry point. The database address comes from the same settings as the app."""

from alembic import context
from sqlalchemy import create_engine

from app.config import get_settings
from app.models import Base

url = get_settings().database_url
if not url:
    raise SystemExit("DATABASE_URL is not set, so there is no database to migrate.")

if context.is_offline_mode():
    context.configure(url=url, target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with create_engine(url).connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
