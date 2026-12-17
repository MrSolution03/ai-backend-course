---
id: test-first
title: Tests that can fail
minutes: 45
objective: Derive test cases from a rule, write them with pytest, and judge whether a test would catch a bug.
terms: [Unit test, pytest, Regression test, Test-driven development, Coverage]
predict:
  prompt: |
    The function is wrong on purpose. Does this test fail?
  code: |
    def is_adult(age):
        return age > 18          # the rule says 18 or older

    def test_is_adult():
        assert is_adult(30) is True
        assert is_adult(5) is False
  options:
    - Yes, tests find bugs
    - No. The test passes, because neither value is near the boundary
  answer: 1
  why: |
    30 and 5 give the right answer with `>` and with `>=`. Only 18 shows the difference. A test suite is as good as the bugs it can notice, not as good as its size.
exercise:
  title: Write the tests that catch the bugs
  brief: |
    This time, **you write the tests**. The rule:

    > A member can extend a loan once, by 7 days. Only if the loan is not late. The last day itself is still allowed.

    The correct function is `extend(due, today, extended)`. It returns the new due day, or raises `ValueError`. Days are simple numbers.

    Write test functions that begin with `test_`. Each takes one parameter, `extend`. We will run your tests against the correct version and against **four broken versions**. The correct one must pass all your tests, and each broken one must fail at least one.
  starter: |
    def extend(due, today, extended):
        """The correct version, so you can try your tests."""
        if extended or today > due:
            raise ValueError("cannot extend")
        return due + 7

    def test_adds_seven_days(extend):
        assert extend(due=10, today=5, extended=False) == 17

    # Write more tests here.

    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test(extend)
            print("passed:", name)
  checks: |
    def good(due, today, extended):
        if extended or today > due:
            raise ValueError("cannot extend")
        return due + 7

    def wrong_boundary(due, today, extended):
        if extended or today >= due:
            raise ValueError("cannot extend")
        return due + 7

    def ignores_late(due, today, extended):
        if extended:
            raise ValueError("cannot extend")
        return due + 7

    def ignores_extended(due, today, extended):
        if today > due:
            raise ValueError("cannot extend")
        return due + 7

    def counts_from_today(due, today, extended):
        if extended or today > due:
            raise ValueError("cannot extend")
        return today + 7

    def tests(ns):
        found = [f for n, f in ns.items() if n.startswith("test_") and callable(f)]
        assert found, "no functions that start with test_ were found"
        return found

    def caught(ns, broken):
        for test in tests(ns):
            try:
                test(broken)
            except Exception:
                return True
        return False

    def check_correct(ns):
        """The correct version passes all your tests"""
        for test in tests(ns):
            try:
                test(good)
            except Exception as e:
                raise AssertionError(f"{test.__name__} fails for the correct version ({type(e).__name__}: {e})")

    def check_boundary(ns):
        """Your tests catch: the last day is refused"""
        assert caught(ns, wrong_boundary), "this broken version passed all your tests"

    def check_late(ns):
        """Your tests catch: late loans can be extended"""
        assert caught(ns, ignores_late), "this broken version passed all your tests"

    def check_twice(ns):
        """Your tests catch: a loan can be extended twice"""
        assert caught(ns, ignores_extended), "this broken version passed all your tests"

    def check_today(ns):
        """Your tests catch: 7 days are counted from today"""
        assert caught(ns, counts_from_today), "this broken version passed all your tests"
  hints:
    - Go through the rule word by word. "Once", "7 days", "not late", "the last day itself". Each of them is a test.
    - "To test that something is refused: `try: extend(...)`, then `except ValueError: return`, and at the end `raise AssertionError(\"was accepted\")`."
    - "The boundary: `extend(due=10, today=10, extended=False) == 17`. One day later, with `today=11`, it must be refused. The same for `extended=True`."
  solution: |
    def extend(due, today, extended):
        """The correct version, so you can try your tests."""
        if extended or today > due:
            raise ValueError("cannot extend")
        return due + 7

    def refused(extend, **case):
        try:
            extend(**case)
        except ValueError:
            return True
        return False

    def test_adds_seven_days(extend):
        assert extend(due=10, today=5, extended=False) == 17

    def test_last_day_is_allowed(extend):
        assert extend(due=10, today=10, extended=False) == 17

    def test_late_loan_is_refused(extend):
        assert refused(extend, due=10, today=11, extended=False)

    def test_second_extension_is_refused(extend):
        assert refused(extend, due=10, today=5, extended=True)

    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test(extend)
            print("passed:", name)
  solution_note: |
    You have just done *mutation testing* by hand: break the code and see whether a test notices. Use it whenever an assistant gives you tests. With pytest, `refused` becomes `with pytest.raises(ValueError):`.
local: |
  In your `toolshed` project, create `tests/test_fees.py` for a rule of your choice. Then run:

  ```bash
  pytest -q
  ```

  Now change `>` to `>=` in your function. Does a test fail? If not, the missing test is your next task.
ai:
  goal: Generate test cases from the requirement, before the code is seen.
  prompt: |
    Requirement:
    "A member can extend a loan once, by 7 days. Only if the loan is not late.
    The last day itself is still allowed."

    Make a table of test cases: input (due, today, extended), expected result, and
    which WORDS of the requirement the case checks.
    Include the boundaries. Do not write code, and do not assume an implementation.
    List everything the requirement leaves open.
  good: |
    Each case is tied to words of the rule. Under "left open" there should be something like "what if today is before the loan began?". If cases only repeat the same idea with other numbers, they add work and no protection.
  verify:
    - I checked each expected result against the rule, not against my code.
    - I can name a bug that each test would catch.
    - I broke the code on purpose and saw a test fail.
challenge:
  kind: ai-mistake
  title: A test that cannot fail
  intro: |
    You asked for "full test coverage". All tests are green, and coverage is 100%.
  code: |
    def test_create_loan(monkeypatch):
        monkeypatch.setattr(service, "create_loan", lambda *a: {"id": 1})
        result = service.create_loan("Ada", "drill")
        assert result == {"id": 1}

    def test_late_fee():
        result = late_fee(5)
        assert result is not None
  question: |
    What does each test really prove? Which bug in `late_fee` would the second one catch?
  answer: |
    The first test replaces the function it wants to test and then checks the replacement. The real `create_loan` is never called. You could delete it completely.

    The second one runs the code, so it counts for coverage. But it accepts `0`, `-250` or `"hello"`. It would catch only a crash or a forgotten `return`.

    Coverage shows which lines *ran*, not which results were *checked*. Ask of each test: what would I have to break to make it red?
checkpoint:
  questions:
    - prompt: You found a bug. What comes first?
      options:
        - Fix the code, then write a test if there is time
        - Write a test that fails because of the bug, then fix the code
        - Ask an assistant for a fix
      answer: 1
      why: The failing test proves that you understood the bug. After the fix it is a regression test, which keeps the bug from coming back.
    - prompt: What does 100% coverage tell you?
      options:
        - That there are no bugs
        - That every line ran at least once during the tests
        - That every requirement is tested
      answer: 1
      why: Low coverage shows you what is certainly not tested. High coverage does not show that the checks are good.
  explain:
    prompt: |
      An assistant wrote twelve tests for your function, and all of them pass. Explain how you decide whether to trust them.
    rubric:
      - I compare the expected values with the requirement
      - I break the code on purpose and see whether tests fail
      - I look for missing boundaries and failure cases
    model: |
      First I read the expected values and compare them with the rule, because they may be copied from the code. Then I check whether the boundaries and refusals are there, or only happy cases. Then I break the function: change `>` to `>=`, remove a condition, return a constant. If all twelve tests stay green, they protect nothing. I keep the tests that catch something and delete the rest.
recap:
  - A test is valuable because it can fail. Break the code to check it.
  - Test cases come from the requirement, one for each important word.
  - Fix a bug only after a test shows it.
refs:
  - {title: "pytest: getting started", url: "https://docs.pytest.org/en/stable/getting-started.html"}
---
You already test. You run the program, look at the result, and decide that it is fine. An automated test is this check written down, so that a computer repeats it after every change.

```python
# tests/test_fees.py
from toolshed.fees import late_fee

def test_three_days_late_costs_150():
    assert late_fee(3) == 150
```

A test like this, for one function alone, is a **unit test**. **pytest** finds files named `test_*.py`, runs the functions that begin with `test_`, and reports each `assert` that is not true.

## Arrange, act, assert

A readable test has three parts: prepare the situation, do *one* thing, check the result. The name says what should be true, so a failing test already tells you what is broken.

## Where the cases come from

Take the rule and ask:

- What is the normal case?
- What is the **boundary**? Test on it, just before it and just after it.
- What must be **refused**?
- What about empty, zero, negative, very large, and repeated?

## Test first

In **test-driven development** you write a failing test, make it pass with the simplest code, and then clean up. You do not have to work like this all day. It helps most in two situations: when you fix a bug, and when an assistant writes the code. If the tests came first, the code must satisfy *your* understanding. If the same assistant writes both, they can share the same mistake.
