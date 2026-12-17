import json
from pathlib import Path

import pytest

from app.completion import lesson_complete, milestone_complete

CASES = json.loads((Path(__file__).parent / "completion_cases.json").read_text())


@pytest.mark.parametrize("case", CASES["lesson_cases"], ids=lambda c: c["why"])
def test_lesson(case):
    state = CASES["complete_lesson"] | case["change"]
    assert lesson_complete(CASES["lesson"], state) is case["complete"]


@pytest.mark.parametrize("case", CASES["milestone_cases"], ids=lambda c: c["why"])
def test_milestone(case):
    state = CASES["complete_milestone"] | case["change"]
    assert milestone_complete(CASES["milestone"], state) is case["complete"]
