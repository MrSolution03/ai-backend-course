"""Accounts, sessions, lesson progress and capstone progress.

Revision ID: 0001
Revises:
Create Date: 2026-12-17
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

TIME = sa.DateTime(timezone=True)
EMPTY_LIST = sa.text("'[]'::jsonb")


def _owner() -> sa.Column:
    return sa.Column(
        "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )


def _flag(name: str) -> sa.Column:
    return sa.Column(name, sa.Boolean(), server_default=sa.text("false"), nullable=False)


def _list(name: str) -> sa.Column:
    return sa.Column(name, postgresql.JSONB(), server_default=EMPTY_LIST, nullable=False)


def _text(name: str) -> sa.Column:
    return sa.Column(name, sa.Text(), server_default="", nullable=False)


def _now(name: str) -> sa.Column:
    return sa.Column(name, TIME, server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(254), nullable=False, unique=True),
        sa.Column("display_name", sa.String(80), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        _flag("is_demo"),
        _now("created_at"),
    )
    op.create_table(
        "auth_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        _now("created_at"),
        sa.Column("expires_at", TIME, nullable=False),
    )
    op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])
    op.create_table(
        "lesson_progress",
        _owner(),
        sa.Column("lesson_id", sa.String(80), primary_key=True),
        sa.Column("code", sa.Text(), nullable=True),
        _flag("exercise_passed"),
        sa.Column("hints_used", sa.Integer(), server_default=sa.text("0"), nullable=False),
        _flag("solution_revealed"),
        _list("quiz_answers"),
        _text("explanation"),
        _list("rubric_checks"),
        _text("note"),
        _flag("bookmarked"),
        _flag("revisit"),
        _now("updated_at"),
        sa.Column("completed_at", TIME, nullable=True),
    )
    op.create_table(
        "milestone_progress",
        _owner(),
        sa.Column("milestone_id", sa.String(80), primary_key=True),
        _list("criteria_checks"),
        _text("evidence"),
        _now("updated_at"),
        sa.Column("completed_at", TIME, nullable=True),
    )


def downgrade() -> None:
    """Deletes all learner data. Take a backup first."""
    for table in ("milestone_progress", "lesson_progress", "auth_sessions", "users"):
        op.drop_table(table)
