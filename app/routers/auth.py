"""Accounts and sign-in, with server-side sessions in an HttpOnly cookie."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import security
from app.config import get_settings
from app.db import get_db
from app.models import AuthSession, LessonProgress, MilestoneProgress, User
from app.schemas import (
    DeleteAccountIn,
    ExportOut,
    LoginIn,
    PasswordChangeIn,
    RegisterIn,
    UserOut,
)

router = APIRouter(prefix="/api/auth", tags=["accounts"])
COOKIE = "course_session"
Db = Annotated[Session, Depends(get_db)]


def current_user(db: Db, course_session: Annotated[str | None, Cookie()] = None) -> User:
    if course_session:
        user = db.scalar(
            select(User)
            .join(AuthSession, AuthSession.user_id == User.id)
            .where(
                AuthSession.token_hash == security.hash_token(course_session),
                AuthSession.expires_at > datetime.now(UTC),
            )
        )
        if user:
            return user
    raise HTTPException(401, "Sign in to continue.")


CurrentUser = Annotated[User, Depends(current_user)]


def _start_session(db: Session, response: Response, user: User) -> None:
    settings = get_settings()
    now = datetime.now(UTC)
    token = security.new_session_token()
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
    db.add(
        AuthSession(
            token_hash=security.hash_token(token),
            user_id=user.id,
            expires_at=now + timedelta(days=settings.session_days),
        )
    )
    response.set_cookie(
        COOKIE,
        token,
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )


@router.post("/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Db) -> UserOut:
    if not get_settings().allow_registration:
        raise HTTPException(403, "New accounts are closed on this server.")
    security.register_by_ip.hit(security.client_ip(request))
    user = User(
        email=body.email,
        display_name=body.display_name.strip() or body.email,
        password_hash=security.hash_password(body.password),
    )
    db.add(user)
    try:
        db.flush()  # the UNIQUE constraint decides, so two simultaneous sign-ups cannot both win
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.") from None
    _start_session(db, response, user)
    db.commit()
    return UserOut.model_validate(user)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Db) -> UserOut:
    security.login_by_ip.hit(security.client_ip(request))
    security.login_by_email.hit(body.email)
    user = db.scalar(select(User).where(User.email == body.email))
    if not security.verify_password(body.password, user.password_hash if user else None):
        raise HTTPException(401, "The email or password is not correct.")
    if security.needs_rehash(user.password_hash):
        user.password_hash = security.hash_password(body.password)
    _start_session(db, response, user)
    db.commit()
    return UserOut.model_validate(user)


@router.post("/logout", status_code=204)
def logout(
    response: Response, db: Db, course_session: Annotated[str | None, Cookie()] = None
) -> None:
    if course_session:
        token_hash = security.hash_token(course_session)
        db.execute(delete(AuthSession).where(AuthSession.token_hash == token_hash))
        db.commit()
    response.delete_cookie(COOKIE, path="/")


@router.get("/me")
def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.post("/password", status_code=204)
def change_password(body: PasswordChangeIn, response: Response, user: CurrentUser, db: Db) -> None:
    security.login_by_email.hit(user.email)
    if not security.verify_password(body.current_password, user.password_hash):
        raise HTTPException(403, "The current password is not correct.")
    user.password_hash = security.hash_password(body.new_password)
    # Sign out everywhere, then keep this browser signed in with a fresh session.
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    _start_session(db, response, user)
    db.commit()


@router.get("/export")
def export(user: CurrentUser, db: Db) -> ExportOut:
    return ExportOut.model_validate(
        {
            "user": user,
            "lessons": db.scalars(
                select(LessonProgress).where(LessonProgress.user_id == user.id)
            ).all(),
            "milestones": db.scalars(
                select(MilestoneProgress).where(MilestoneProgress.user_id == user.id)
            ).all(),
        },
        from_attributes=True,
    )


@router.post("/delete", status_code=204)
def delete_account(body: DeleteAccountIn, response: Response, user: CurrentUser, db: Db) -> None:
    security.login_by_email.hit(user.email)
    if not security.verify_password(body.password, user.password_hash):
        raise HTTPException(403, "The password is not correct.")
    db.delete(user)  # sessions and progress go with it (ON DELETE CASCADE)
    db.commit()
    response.delete_cookie(COOKIE, path="/")
