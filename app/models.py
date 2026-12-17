"""Tables. Only learner state lives here; course content stays in content/ files.

lesson_id and milestone_id are ids from the content files, not foreign keys, so lessons can be
edited or removed without a database migration.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(254), unique=True)  # always stored lower-case
    display_name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_demo: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuthSession(Base):
    """A signed-in browser. Only a hash of the cookie is stored, so a leaked backup
    does not hand out working sessions."""

    __tablename__ = "auth_sessions"
    __table_args__ = (Index("ix_auth_sessions_user_id", "user_id"),)

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class LessonProgress(Base):
    __tablename__ = "lesson_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    lesson_id: Mapped[str] = mapped_column(String(80), primary_key=True)

    code: Mapped[str | None] = mapped_column(Text)
    exercise_passed: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    hints_used: Mapped[int] = mapped_column(server_default=text("0"), default=0)
    solution_revealed: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    quiz_answers: Mapped[list] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb"), default=list
    )
    explanation: Mapped[str] = mapped_column(Text, server_default="", default="")
    rubric_checks: Mapped[list] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb"), default=list
    )
    note: Mapped[str] = mapped_column(Text, server_default="", default="")
    bookmarked: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    revisit: Mapped[bool] = mapped_column(server_default=text("false"), default=False)

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MilestoneProgress(Base):
    __tablename__ = "milestone_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    milestone_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    criteria_checks: Mapped[list] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb"), default=list
    )
    evidence: Mapped[str] = mapped_column(Text, server_default="", default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
