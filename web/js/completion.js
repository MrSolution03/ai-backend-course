// The same rules as app/completion.py. tests/completion_cases.json checks both.
export const MIN_TEXT = 80;

export function lessonComplete(lesson, state) {
  const { questions, explain } = lesson.checkpoint;
  return (
    Boolean(state.exercise_passed) &&
    state.quiz_answers.length === questions.length &&
    questions.every((q, i) => q.answer === state.quiz_answers[i]) &&
    state.explanation.trim().length >= MIN_TEXT &&
    explain.rubric.every((_, i) => state.rubric_checks.includes(i))
  );
}

export function milestoneComplete(milestone, state) {
  return (
    milestone.criteria.every((_, i) => state.criteria_checks.includes(i)) &&
    state.evidence.trim().length >= MIN_TEXT
  );
}
