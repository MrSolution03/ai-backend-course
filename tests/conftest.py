"""Tests run against a real PostgreSQL. Set TEST_DATABASE_URL; its name must end in _test,
because the tests delete everything in it."""

import os
from pathlib import Path

import pytest

URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://course:course@localhost:5432/course_test"
)
if not URL.rsplit("/", 1)[-1].split("?")[0].endswith("_test"):
    raise SystemExit("TEST_DATABASE_URL must name a database that ends in _test.")
os.environ["DATABASE_URL"] = URL
os.environ["ENVIRONMENT"] = "development"
os.environ["ALLOWED_HOSTS"] = "*"
os.environ["ALLOW_REGISTRATION"] = "true"

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import security  # noqa: E402
from app.db import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session")
def alembic_config():
    return Config(str(ROOT / "alembic.ini"))


@pytest.fixture(scope="session")
def migrated(alembic_config):
    with get_engine().begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    command.upgrade(alembic_config, "head")


@pytest.fixture(scope="session")
def app(migrated):
    return create_app()


@pytest.fixture
def clean(migrated):
    with get_engine().begin() as connection:
        connection.execute(text("TRUNCATE users CASCADE"))
    for limiter in (
        security.login_by_ip,
        security.login_by_email,
        security.register_by_ip,
        security.writes_by_user,
    ):
        limiter.reset()


@pytest.fixture
def client(app, clean):
    return TestClient(app)


@pytest.fixture
def sign_up(app, clean):
    def _sign_up(name: str) -> TestClient:
        client = TestClient(app)
        response = client.post(
            "/api/auth/register",
            json={
                "email": f"{name}@example.com",
                "display_name": name,
                "password": f"a long password for {name}",
            },
        )
        assert response.status_code == 201, response.text
        return client

    return _sign_up
