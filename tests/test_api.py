import threading
from datetime import UTC, datetime, timedelta

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app import cli
from app.config import Settings, get_settings
from app.db import get_engine
from app.logging_setup import JsonFormatter
from app.main import create_app
from app.models import AuthSession, LessonProgress, User

ANA = {"email": "ana@example.com", "password": "a long password for ana"}
LESSON = "/api/progress/lessons/ai-loop"
EXPLANATION = (
    "I frame the problem, ask, read, test and decide. Skipping the test hides wrong answers."
)


def finish(client, lesson=LESSON, answers=(1, 2), rubric=(0, 1, 2)):
    return client.patch(
        lesson,
        json={
            "exercise_passed": True,
            "quiz_answers": list(answers),
            "explanation": EXPLANATION,
            "rubric_checks": list(rubric),
        },
    )


# --- accounts ---------------------------------------------------------------------------


def test_register_signs_in_and_hides_the_password(sign_up):
    ana = sign_up("ana")
    me = ana.get("/api/auth/me")
    assert me.status_code == 200
    assert set(me.json()) == {"email", "display_name", "created_at"}


def test_stored_secrets_are_not_usable(sign_up):
    ana = sign_up("ana")
    with Session(get_engine()) as db:
        user = db.scalar(select(User))
        assert user.password_hash.startswith("$argon2id$")
        assert ANA["password"] not in user.password_hash
        assert db.scalar(select(AuthSession.token_hash)) != ana.cookies["course_session"]


def test_cookie_flags(client, monkeypatch):
    body = ANA | {"display_name": "Ana"}
    cookie = client.post("/api/auth/register", json=body).headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "secure" not in cookie

    monkeypatch.setattr(get_settings(), "environment", "production")
    cookie = client.post("/api/auth/login", json=ANA).headers["set-cookie"].lower()
    assert "secure" in cookie


def test_same_email_in_capitals_is_a_conflict(sign_up, client):
    sign_up("ana")
    body = {"email": "ANA@Example.com", "display_name": "x", "password": "another long password"}
    assert client.post("/api/auth/register", json=body).status_code == 409


def test_login_gives_the_same_answer_for_unknown_email_and_wrong_password(sign_up, client):
    sign_up("ana")
    wrong = client.post("/api/auth/login", json=ANA | {"password": "nope"})
    unknown = client.post("/api/auth/login", json={"email": "x@example.com", "password": "nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"]
    assert client.post("/api/auth/login", json=ANA).status_code == 200


@pytest.mark.parametrize(
    "change",
    [{"password": "short"}, {"email": "no-at-sign"}, {"is_demo": True}, {"display_name": ""}],
)
def test_bad_registration_is_refused_without_repeating_the_input(client, change):
    body = ANA | {"display_name": "Ana"} | change
    response = client.post("/api/auth/register", json=body)
    assert response.status_code == 422
    assert response.json()["fields"]
    assert body["password"] not in response.text


def test_logout_ends_the_session_on_the_server(sign_up, app):
    ana = sign_up("ana")
    token = ana.cookies["course_session"]
    assert ana.post("/api/auth/logout").status_code == 204
    thief = TestClient(app, cookies={"course_session": token})
    assert thief.get("/api/auth/me").status_code == 401


def test_expired_session_is_refused(sign_up):
    ana = sign_up("ana")
    with Session(get_engine()) as db:
        db.execute(update(AuthSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        db.commit()
    assert ana.get("/api/auth/me").status_code == 401


def test_password_change_signs_out_other_devices(sign_up, client):
    ana = sign_up("ana")
    client.post("/api/auth/login", json=ANA)
    body = {"current_password": "wrong", "new_password": "a brand new password"}
    assert ana.post("/api/auth/password", json=body).status_code == 403
    body["current_password"] = ANA["password"]
    assert ana.post("/api/auth/password", json=body).status_code == 204
    assert ana.get("/api/auth/me").status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_too_many_attempts(sign_up, client):
    sign_up("ana")
    codes = [
        client.post("/api/auth/login", json=ANA | {"password": "nope"}).status_code
        for _ in range(11)
    ]
    assert codes == [401] * 10 + [429]
    limited = client.post("/api/auth/login", json=ANA)
    assert limited.status_code == 429 and int(limited.headers["retry-after"]) > 0


def test_registration_can_be_closed(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "allow_registration", False)
    body = ANA | {"display_name": "Ana"}
    assert client.post("/api/auth/register", json=body).status_code == 403
    assert client.get("/api/config").json() == {
        "accounts": True,
        "registration": False,
        "has_session": False,
    }


def test_delete_account_removes_everything(sign_up):
    ana = sign_up("ana")
    finish(ana)
    assert ana.post("/api/auth/delete", json={"password": "wrong"}).status_code == 403
    assert ana.post("/api/auth/delete", json={"password": ANA["password"]}).status_code == 204
    with Session(get_engine()) as db:
        for table in (User, AuthSession, LessonProgress):
            assert db.scalars(select(table)).all() == []


# --- progress ---------------------------------------------------------------------------


def test_progress_needs_sign_in(client):
    assert client.get("/api/progress").status_code == 401
    assert client.patch(LESSON, json={"note": "x"}).status_code == 401
    assert client.patch("/api/progress/milestones/cap-brief", json={}).status_code == 401
    assert client.get("/api/auth/export").status_code == 401


def test_patch_changes_only_the_named_fields(sign_up):
    ana = sign_up("ana")
    ana.patch(LESSON, json={"note": "first", "bookmarked": True})
    row = ana.patch(LESSON, json={"code": "print(1)"}).json()
    assert (row["note"], row["bookmarked"], row["code"]) == ("first", True, "print(1)")


def test_the_server_decides_what_is_complete(sign_up):
    ana = sign_up("ana")
    assert finish(ana, answers=(0, 2)).json()["completed_at"] is None
    assert ana.patch(LESSON, json={"completed_at": "2026-01-01"}).status_code == 422
    done = finish(ana).json()["completed_at"]
    assert done
    later = ana.patch(LESSON, json={"exercise_passed": False}).json()
    assert later["completed_at"] == done


def test_milestone_can_be_reopened(sign_up):
    ana = sign_up("ana")
    url = "/api/progress/milestones/cap-brief"
    full = {"criteria_checks": [0, 1, 2, 3], "evidence": "x" * 80}
    assert ana.patch(url, json=full).json()["completed_at"]
    assert ana.patch(url, json={"criteria_checks": [0]}).json()["completed_at"] is None


def test_unknown_ids_are_not_stored(sign_up):
    ana = sign_up("ana")
    assert ana.patch("/api/progress/lessons/nope", json={}).status_code == 404
    assert ana.patch("/api/progress/milestones/nope", json={}).status_code == 404
    assert ana.get("/api/progress").json() == {"lessons": [], "milestones": []}


def test_users_see_only_their_own_progress(sign_up):
    ana, ben = sign_up("ana"), sign_up("ben")
    ana.patch(LESSON, json={"note": "private to ana"})
    assert ben.get("/api/progress").json()["lessons"] == []
    ben.patch(LESSON, json={"note": "ben"})
    assert ana.get("/api/progress").json()["lessons"][0]["note"] == "private to ana"
    assert "private to ana" not in ben.get("/api/auth/export").text


def test_second_device_resumes(sign_up, client):
    sign_up("ana").patch(LESSON, json={"code": "x = 1"})
    client.post("/api/auth/login", json=ANA)
    assert client.get("/api/progress").json()["lessons"][0]["code"] == "x = 1"


def test_two_devices_saving_at_once_keep_both_changes(sign_up, app):
    ana = sign_up("ana")
    token = ana.cookies["course_session"]
    problems = []

    def save(field, value):
        device = TestClient(app, cookies={"course_session": token})
        for _ in range(15):
            response = device.patch(LESSON, json={field: value})
            if response.status_code != 200:
                problems.append(response.text)

    threads = [
        threading.Thread(target=save, args=args)
        for args in (("note", "from phone"), ("code", "from laptop"), ("bookmarked", True))
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not problems
    row = ana.get("/api/progress").json()["lessons"][0]
    assert (row["note"], row["code"], row["bookmarked"]) == ("from phone", "from laptop", True)


# --- the site itself --------------------------------------------------------------------


def test_health(client):
    assert client.get("/api/health/live").json() == {"status": "ok"}
    assert client.get("/api/health/ready").json() == {"status": "ok"}


def test_content_is_cached_by_etag(client):
    first = client.get("/content.json")
    assert len(first.json()["modules"]) == 12
    again = client.get("/content.json", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304


def test_errors_have_one_shape_and_a_request_id(client):
    response = client.get("/api/nothing", headers={"X-Request-ID": "test-request-1"})
    assert response.status_code == 404
    assert response.json()["request_id"] == response.headers["x-request-id"] == "test-request-1"


def test_requests_from_other_sites_are_refused(sign_up):
    ana = sign_up("ana")
    evil = ana.patch(LESSON, json={"note": "x"}, headers={"Origin": "https://evil.example"})
    assert evil.status_code == 403
    own = ana.patch(LESSON, json={"note": "x"}, headers={"Origin": "http://testserver"})
    assert own.status_code == 200


def test_large_requests_are_refused(sign_up):
    ana = sign_up("ana")
    assert ana.patch(LESSON, json={"note": "x" * 10_001}).status_code == 422
    assert ana.patch(LESSON, content=b"x" * 300_000).status_code == 413

    def stream():
        yield b"{}"

    assert ana.patch(LESSON, content=stream()).status_code == 411


def test_security_headers(client):
    headers = client.get("/").headers
    assert "default-src 'self'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"


def test_no_secrets_in_logs(sign_up, client, caplog):
    caplog.set_level("DEBUG")
    sign_up("ana")
    client.post("/api/auth/login?password=in-the-address", json=ANA)
    log = "\n".join(
        JsonFormatter().format(record)
        for record in caplog.records
        if record.name.startswith("course")
    )
    assert '"path": "/api/auth/login"' in log
    for secret in (
        ANA["password"],
        "in-the-address",
        client.cookies["course_session"],
        ANA["email"],
    ):
        assert secret not in log


def test_without_a_database_the_course_still_works(clean, monkeypatch):
    monkeypatch.setattr(get_settings(), "database_url", "")
    client = TestClient(create_app())
    assert client.get("/api/config").json() == {
        "accounts": False,
        "registration": False,
        "has_session": False,
    }
    assert client.get("/content.json").status_code == 200
    assert client.get("/api/health/ready").status_code == 200
    assert client.post("/api/auth/login", json=ANA).status_code == 503


@pytest.mark.parametrize(
    "bad",
    [
        {"database_url": "postgresql+psycopg://u:change-me@db/x", "allowed_hosts": "a.example"},
        {"database_url": "postgresql+psycopg://u:p@db/x", "allowed_hosts": "*"},
    ],
)
def test_production_refuses_development_defaults(bad):
    with pytest.raises(ValueError):
        Settings(_env_file=None, environment="production", **bad)


def test_demo_account(clean, client, monkeypatch):
    with Session(get_engine()) as db:
        cli.seed_demo(db)
        cli.seed_demo(db)  # running twice replaces it
    login = {"email": cli.DEMO_EMAIL, "password": cli.DEMO_PASSWORD}
    assert client.post("/api/auth/login", json=login).status_code == 200
    rows = client.get("/api/progress").json()["lessons"]
    assert sum(r["completed_at"] is not None for r in rows) == 4

    monkeypatch.setattr(get_settings(), "environment", "production")
    with Session(get_engine()) as db, pytest.raises(SystemExit):
        cli.seed_demo(db)


# --- migrations -------------------------------------------------------------------------


def test_migrations_match_the_models_and_can_be_undone(alembic_config, clean):
    command.check(alembic_config)
    command.downgrade(alembic_config, "base")
    with get_engine().connect() as connection:
        tables = connection.scalars(
            text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        ).all()
    assert tables == ["alembic_version"]
    command.upgrade(alembic_config, "head")
