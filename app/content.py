"""Loads the course from content/, validates it and renders Markdown.

The server and scripts/build_static.py both use this, so a content mistake stops the build
or the startup with a message that names the file.
"""

import hashlib
import json
import re
from pathlib import Path
from typing import Literal

import yaml
from markdown_it import MarkdownIt
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name
from pygments.util import ClassNotFound

SIMS = {
    "names", "request-flow", "router", "validator", "event-loop",
    "index", "transaction", "compose", "backup",
}  # fmt: skip


class ContentError(Exception):
    pass


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Question(Strict):
    prompt: str
    code: str = ""
    options: list[str] = Field(min_length=2, max_length=5)
    answer: int
    why: str

    @model_validator(mode="after")
    def answer_exists(self) -> "Question":
        if not 0 <= self.answer < len(self.options):
            raise ValueError("answer must be the index of one of the options, counting from 0")
        return self


class Prediction(Question):
    # True: the code is run by the tests and must print exactly options[answer].
    verify: bool = False


class Exercise(Strict):
    title: str
    kind: Literal["python", "fastapi"] = "python"
    brief: str
    starter: str
    checks: str
    hints: list[str] = Field(min_length=3, max_length=3)
    solution: str
    solution_note: str


class AiWorkflow(Strict):
    goal: str
    prompt: str
    good: str
    verify: list[str] = Field(min_length=2)


class Challenge(Strict):
    kind: Literal["debug", "review", "ai-mistake"]
    title: str
    intro: str
    code: str
    lang: str = "python"
    question: str
    answer: str


class Explain(Strict):
    prompt: str
    rubric: list[str] = Field(min_length=2, max_length=5)
    model: str


class Checkpoint(Strict):
    questions: list[Question] = Field(min_length=2)
    explain: Explain


class Ref(Strict):
    title: str
    url: str = Field(pattern=r"^https://")


class Lesson(Strict):
    id: str = Field(pattern=r"^[a-z0-9-]+$")
    title: str
    minutes: int
    objective: str
    terms: list[str] = []
    predict: Prediction
    exercise: Exercise
    local: str = ""
    ai: AiWorkflow
    challenge: Challenge
    checkpoint: Checkpoint
    recap: list[str] = Field(min_length=2)
    deeper: str = ""
    refs: list[Ref] = []


class Module(Strict):
    id: str = Field(pattern=r"^[a-z0-9-]+$")
    title: str
    summary: str
    requires: list[str] = []
    outcomes: list[str] = Field(min_length=2)
    completion: str


class Milestone(Strict):
    id: str = Field(pattern=r"^[a-z0-9-]+$")
    title: str
    hours: int
    goal: str
    after: list[str]
    tasks: list[str]
    criteria: list[str]
    ai: list[str]
    review: list[str]
    evidence: str
    hints: list[str] = []
    detail: str = ""


class Capstone(Strict):
    title: str
    intro: str
    brief: str
    non_goals: list[str]
    milestones: list[Milestone]


class Pattern(Strict):
    id: str
    title: str
    when: str
    template: str
    example: str
    weak: str
    verify: list[str]


class Term(Strict):
    term: str
    meaning: str


def _highlight(code: str, lang: str, _attrs: str = "") -> str:
    try:
        lexer = get_lexer_by_name(lang or "text")
    except ClassNotFound:
        lexer = get_lexer_by_name("text")
    inner = highlight(code.rstrip("\n"), lexer, HtmlFormatter(nowrap=True))
    return (
        f'<pre class="code" tabindex="0" data-lang="{lexer.aliases[0]}"><code>{inner}</code></pre>'
    )


# html=True because course authors are trusted: content is reviewed like code.
_md = MarkdownIt("commonmark", {"html": True, "highlight": _highlight}).enable("table")


def md(text: str) -> str:
    return _md.render(text).strip()


def inline(text: str) -> str:
    return _md.renderInline(text.strip())


SIM_LINE = re.compile(r"^\[\[sim:([a-z-]+)\]\]$", re.MULTILINE)


def _body_parts(text: str, path: Path) -> list[dict]:
    pieces = SIM_LINE.split(text)
    parts: list[dict] = []
    for index, piece in enumerate(pieces):
        if index % 2:
            if piece not in SIMS:
                raise ContentError(f"{path}: unknown simulation '{piece}'")
            parts.append({"sim": piece})
        elif piece.strip():
            # The page already uses h2 for the steps of a lesson.
            html = md(piece).replace("<h2>", "<h3>").replace("</h2>", "</h3>")
            parts.append({"html": html})
    return parts


def _validate(model: type[BaseModel], data: object, path: Path) -> BaseModel:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise ContentError(f"{path}:\n{exc}") from exc


def _read_yaml(path: Path) -> object:
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise ContentError(f"{path}: {exc}") from exc


def _question(q: Question) -> dict:
    return {
        "prompt": md(q.prompt),
        "code": _highlight(q.code, "python") if q.code else "",
        "options": [inline(o) for o in q.options],
        "answer": q.answer,
        "why": md(q.why),
    }


def read_lesson(path: Path) -> tuple[Lesson, str]:
    """A lesson file is YAML between two '---' lines, followed by the Markdown explanation."""
    text = path.read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.DOTALL)
    if not match:
        raise ContentError(f"{path}: expected YAML between two '---' lines at the top")
    try:
        data = yaml.safe_load(match[1])
    except yaml.YAMLError as exc:
        raise ContentError(f"{path}: {exc}") from exc
    return _validate(Lesson, data, path), match[2]


def _render_lesson(lesson: Lesson, body: str, path: Path) -> dict:
    ex, ai, ch, cp = lesson.exercise, lesson.ai, lesson.challenge, lesson.checkpoint
    return {
        "id": lesson.id,
        "title": lesson.title,
        "minutes": lesson.minutes,
        "objective": inline(lesson.objective),
        "terms": lesson.terms,
        "body": _body_parts(body, path),
        "predict": _question(lesson.predict),
        "exercise": {
            "title": ex.title,
            "kind": ex.kind,
            "brief": md(ex.brief),
            "starter": ex.starter,
            "checks": ex.checks,
            "hints": [md(h) for h in ex.hints],
            "solution": ex.solution,
            "solution_note": md(ex.solution_note),
        },
        "local": md(lesson.local),
        "ai": {
            "goal": inline(ai.goal),
            "prompt": ai.prompt.strip(),
            "good": md(ai.good),
            "verify": [inline(v) for v in ai.verify],
        },
        "challenge": {
            "kind": ch.kind,
            "title": ch.title,
            "intro": md(ch.intro),
            "code": _highlight(ch.code, ch.lang),
            "question": md(ch.question),
            "answer": md(ch.answer),
        },
        "checkpoint": {
            "questions": [_question(q) for q in cp.questions],
            "explain": {
                "prompt": md(cp.explain.prompt),
                "rubric": [inline(r) for r in cp.explain.rubric],
                "model": md(cp.explain.model),
            },
        },
        "recap": [inline(r) for r in lesson.recap],
        "deeper": md(lesson.deeper),
        "refs": [r.model_dump() for r in lesson.refs],
    }


def lesson_files(content_dir: Path) -> list[Path]:
    return sorted((content_dir / "modules").glob("*/[0-9]*.md"))


def load_course(content_dir: Path) -> dict:
    modules = []
    for folder in sorted((content_dir / "modules").iterdir()):
        if not (folder / "module.yaml").exists():
            continue
        path = folder / "module.yaml"
        module = _validate(Module, _read_yaml(path), path)
        lessons = [_render_lesson(*read_lesson(p), p) for p in sorted(folder.glob("[0-9]*.md"))]
        modules.append(module.model_dump() | {"lessons": lessons})

    path = content_dir / "capstone" / "capstone.yaml"
    cap = _validate(Capstone, _read_yaml(path), path)
    capstone = {
        "title": cap.title,
        "intro": md(cap.intro),
        "brief": md(cap.brief),
        "non_goals": [inline(n) for n in cap.non_goals],
        "milestones": [
            {
                "id": m.id,
                "title": m.title,
                "hours": m.hours,
                "goal": inline(m.goal),
                "after": m.after,
                "detail": md(m.detail),
                "evidence": md(m.evidence),
                "hints": [md(h) for h in m.hints],
                **{
                    k: [inline(x) for x in getattr(m, k)]
                    for k in ("tasks", "criteria", "ai", "review")
                },
            }
            for m in cap.milestones
        ],
    }

    path = content_dir / "prompts.yaml"
    prompts = [
        {
            **p.model_dump(include={"id", "title"}),
            "template": p.template.strip(),
            "example": p.example.strip(),
            "when": inline(p.when),
            "weak": inline(p.weak),
            "verify": [inline(v) for v in p.verify],
        }
        for p in (_validate(Pattern, d, path) for d in _read_yaml(path))
    ]
    path = content_dir / "glossary.yaml"
    glossary = [
        {"term": t.term, "meaning": inline(t.meaning)}
        for t in (_validate(Term, d, path) for d in _read_yaml(path))
    ]
    demo = json.loads((content_dir / "demo" / "sample_progress.json").read_text("utf-8"))

    course = {
        "modules": modules,
        "capstone": capstone,
        "prompts": prompts,
        "glossary": sorted(glossary, key=lambda t: t["term"].lower()),
        "demo": demo,
    }
    _check_links(course)
    return course


def _check_links(course: dict) -> None:
    module_ids = [m["id"] for m in course["modules"]]
    lesson_ids = [le["id"] for m in course["modules"] for le in m["lessons"]]
    milestone_ids = [m["id"] for m in course["capstone"]["milestones"]]
    for ids in (module_ids, lesson_ids, milestone_ids):
        if len(ids) != len(set(ids)):
            raise ContentError(f"duplicate ids: {sorted(i for i in ids if ids.count(i) > 1)}")
    terms = {t["term"].lower() for t in course["glossary"]}
    for m in course["modules"]:
        for needed in m["requires"]:
            if needed not in module_ids:
                raise ContentError(f"module {m['id']} requires unknown module {needed}")
        for le in m["lessons"]:
            for term in le["terms"]:
                if term.lower() not in terms:
                    raise ContentError(f"lesson {le['id']}: '{term}' is not in glossary.yaml")
    for m in course["capstone"]["milestones"]:
        for needed in m["after"]:
            if needed not in module_ids:
                raise ContentError(f"milestone {m['id']} follows unknown module {needed}")
    for row in course["demo"]["lessons"]:
        if row["lesson_id"] not in lesson_ids:
            raise ContentError(f"sample progress names unknown lesson {row['lesson_id']}")
    for row in course["demo"]["milestones"]:
        if row["milestone_id"] not in milestone_ids:
            raise ContentError(f"sample progress names unknown milestone {row['milestone_id']}")


def bundle_json(course: dict) -> tuple[bytes, str]:
    data = json.dumps(course, ensure_ascii=False, separators=(",", ":")).encode()
    return data, f'"{hashlib.sha256(data).hexdigest()[:20]}"'
