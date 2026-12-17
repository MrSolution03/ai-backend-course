"""What counts as finished. web/js/completion.js holds the same rules for browser-only mode;
tests/completion_cases.json is run against both so they cannot drift apart."""

MIN_EXPLANATION = 80
MIN_EVIDENCE = 80


def lesson_complete(lesson: dict, state: dict) -> bool:
    """Exercise checks pass, every quiz answer is right, and the learner has written an
    explanation and compared it with every rubric point."""
    checkpoint = lesson["checkpoint"]
    correct = [q["answer"] for q in checkpoint["questions"]]
    rubric = set(range(len(checkpoint["explain"]["rubric"])))
    return (
        bool(state["exercise_passed"])
        and list(state["quiz_answers"]) == correct
        and len(state["explanation"].strip()) >= MIN_EXPLANATION
        and rubric <= set(state["rubric_checks"])
    )


def milestone_complete(milestone: dict, state: dict) -> bool:
    criteria = set(range(len(milestone["criteria"])))
    return (
        criteria <= set(state["criteria_checks"]) and len(state["evidence"].strip()) >= MIN_EVIDENCE
    )
