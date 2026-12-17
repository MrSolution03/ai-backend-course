"""Learner progress. Every query filters on the signed-in user; no id comes from the client."""

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import security
from app.completion import lesson_complete, milestone_complete
from app.models import LessonProgress, MilestoneProgress, User
from app.routers.auth import CurrentUser, Db
from app.schemas import LessonOut, LessonPatch, MilestoneOut, MilestonePatch, ProgressOut

router = APIRouter(prefix="/api/progress", tags=["progress"])


@router.get("")
def read_progress(user: CurrentUser, db: Db) -> ProgressOut:
    lessons = db.scalars(select(LessonProgress).where(LessonProgress.user_id == user.id))
    milestones = db.scalars(select(MilestoneProgress).where(MilestoneProgress.user_id == user.id))
    return ProgressOut(
        lessons=[LessonOut.model_validate(row) for row in lessons],
        milestones=[MilestoneOut.model_validate(row) for row in milestones],
    )


def _locked_row(
    db: Session, model: type, user: User, key: str, value: str
) -> LessonProgress | MilestoneProgress:
    """Create the row if needed, then lock it so two devices saving at once both count."""
    db.execute(insert(model).values(user_id=user.id, **{key: value}).on_conflict_do_nothing())
    return db.scalars(
        select(model)
        .where(model.user_id == user.id, getattr(model, key) == value)
        .with_for_update()
    ).one()


def _apply(row: Any, changes: dict[str, Any]) -> dict[str, Any]:
    for name, value in changes.items():
        setattr(row, name, value)
    row.updated_at = datetime.now(UTC)
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}


@router.patch("/lessons/{lesson_id}")
def patch_lesson(
    lesson_id: str, body: LessonPatch, request: Request, user: CurrentUser, db: Db
) -> LessonOut:
    security.writes_by_user.hit(str(user.id))
    lesson = request.app.state.lessons.get(lesson_id)
    if lesson is None:
        raise HTTPException(404, "There is no lesson with this id.")
    row = _locked_row(db, LessonProgress, user, "lesson_id", lesson_id)
    state = _apply(row, body.model_dump(exclude_unset=True))
    if row.completed_at is None and lesson_complete(lesson, state):
        row.completed_at = row.updated_at  # stays set: later edits do not undo a checkpoint
    db.commit()
    return LessonOut.model_validate(row)


@router.patch("/milestones/{milestone_id}")
def patch_milestone(
    milestone_id: str, body: MilestonePatch, request: Request, user: CurrentUser, db: Db
) -> MilestoneOut:
    security.writes_by_user.hit(str(user.id))
    milestone = request.app.state.milestones.get(milestone_id)
    if milestone is None:
        raise HTTPException(404, "There is no capstone milestone with this id.")
    row = _locked_row(db, MilestoneProgress, user, "milestone_id", milestone_id)
    state = _apply(row, body.model_dump(exclude_unset=True))
    # A milestone can be reopened: unticking a criterion takes the completion away.
    done = milestone_complete(milestone, state)
    row.completed_at = (row.completed_at or row.updated_at) if done else None
    db.commit()
    return MilestoneOut.model_validate(row)
