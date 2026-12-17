"""Request and response shapes. Unknown fields are rejected, not ignored."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field


def _email(value: str) -> str:
    # Deliberately loose: the only real proof that an address works is sending mail to it,
    # and this project sends none.
    value = value.strip().lower()
    local, _, domain = value.partition("@")
    if not local or "." not in domain or any(c.isspace() for c in value) or "@" in domain:
        raise ValueError("Enter an email address such as name@example.com")
    return value


Email = Annotated[str, Field(max_length=254), AfterValidator(_email)]
NewPassword = Annotated[str, Field(min_length=12, max_length=128)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RegisterIn(Strict):
    email: Email
    display_name: str = Field(min_length=1, max_length=80)
    password: NewPassword


class LoginIn(Strict):
    email: Email
    password: str = Field(max_length=128)


class PasswordChangeIn(Strict):
    current_password: str = Field(max_length=128)
    new_password: NewPassword


class DeleteAccountIn(Strict):
    password: str = Field(max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    email: str
    display_name: str
    created_at: datetime


class ConfigOut(BaseModel):
    accounts: bool
    registration: bool
    has_session: bool  # the browser sent a session cookie; it may still have expired


SmallIntList = Annotated[list[Annotated[int, Field(ge=-1, le=20)]], Field(max_length=20)]


class LessonPatch(Strict):
    """Every field is optional: a request changes only what it names."""

    code: str | None = Field(default=None, max_length=20_000)
    exercise_passed: bool = False
    hints_used: int = Field(default=0, ge=0, le=10)
    solution_revealed: bool = False
    quiz_answers: SmallIntList = []
    explanation: str = Field(default="", max_length=5_000)
    rubric_checks: SmallIntList = []
    note: str = Field(default="", max_length=10_000)
    bookmarked: bool = False
    revisit: bool = False


class LessonOut(LessonPatch):
    model_config = ConfigDict(from_attributes=True, extra="ignore")
    lesson_id: str
    updated_at: datetime
    completed_at: datetime | None


class MilestonePatch(Strict):
    criteria_checks: SmallIntList = []
    evidence: str = Field(default="", max_length=10_000)


class MilestoneOut(MilestonePatch):
    model_config = ConfigDict(from_attributes=True, extra="ignore")
    milestone_id: str
    updated_at: datetime
    completed_at: datetime | None


class ProgressOut(BaseModel):
    lessons: list[LessonOut]
    milestones: list[MilestoneOut]


class ExportOut(ProgressOut):
    user: UserOut
