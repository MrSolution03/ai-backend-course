"""Every lesson is checked: files are valid, solutions pass, starters do not, predictions are true."""

import asyncio
import contextlib
import io
import sys
from pathlib import Path

import pytest

from app.content import SIMS, lesson_files, load_course, read_lesson

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "web" / "runtime"))
import harness  # noqa: E402

LESSONS = {p.parent.name + "/" + p.stem: p for p in lesson_files(ROOT / "content")}


@pytest.fixture(scope="module")
def course():
    return load_course(ROOT / "content")


def test_course_shape(course):
    assert len(course["modules"]) == 12
    assert all(m["lessons"] for m in course["modules"])
    assert len(course["capstone"]["milestones"]) == 8
    assert {p["id"] for p in course["prompts"]} == {
        "clarify", "explain", "test-cases", "review-diff", "debug", "compare",
    }  # fmt: skip
    used = {
        p["sim"] for m in course["modules"] for le in m["lessons"] for p in le["body"] if "sim" in p
    }
    assert used == SIMS


@pytest.mark.parametrize("name", LESSONS)
def test_exercise(name):
    lesson, _ = read_lesson(LESSONS[name])
    ex = lesson.exercise

    results = asyncio.run(harness.check(ex.solution, ex.checks))
    assert results, "the exercise has no checks"
    failed = [r for r in results if not r["ok"]]
    assert not failed, f"the reference solution fails: {failed}"

    starter = asyncio.run(harness.check(ex.starter, ex.checks))
    assert not all(r["ok"] for r in starter), "the starter already passes"

    for label, code in (("solution", ex.solution), ("starter", ex.starter)):
        with (
            contextlib.redirect_stdout(io.StringIO()),
            contextlib.redirect_stderr(io.StringIO()) as err,
        ):
            ok = asyncio.run(harness.run(code))
        if label == "solution":
            assert ok, err.getvalue()
        else:
            assert "SyntaxError" not in err.getvalue()


@pytest.mark.parametrize("name", LESSONS)
def test_verified_prediction(name):
    lesson, _ = read_lesson(LESSONS[name])
    if not lesson.predict.verify:
        pytest.skip("not marked as verifiable")
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        assert asyncio.run(harness.run(lesson.predict.code))
    assert out.getvalue().split() == lesson.predict.options[lesson.predict.answer].split()


def test_demo_progress_matches_the_completion_rules(course):
    from app.completion import lesson_complete
    from app.schemas import LessonPatch

    lessons = {le["id"]: le for m in course["modules"] for le in m["lessons"]}
    for row in course["demo"]["lessons"]:
        state = LessonPatch(
            **{k: v for k, v in row.items() if k not in ("lesson_id", "days_ago", "completed")}
        ).model_dump()
        assert lesson_complete(lessons[row["lesson_id"]], state) == row["completed"], row[
            "lesson_id"
        ]
