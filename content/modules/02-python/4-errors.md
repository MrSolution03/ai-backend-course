---
id: py-errors
title: Errors, files and debugging
minutes: 40
objective: Read a traceback, handle the errors you expect, and let the others stay visible.
terms: [Exception, Traceback, Context manager, JSON]
predict:
  prompt: What does this print?
  code: |
    def read_days(text):
        try:
            return int(text)
        except ValueError:
            return -1

    print(read_days("7") + read_days("seven"))
  options: ["6", "7", "It stops with ValueError"]
  answer: 0
  verify: true
  why: |
    `int("seven")` raises `ValueError`, the function catches it and returns -1, and 7 + (-1) is 6. The program did not crash, but the answer is nonsense. Hiding an error behind a special number moves the problem to a place where it is harder to find.
exercise:
  title: Load loans and report bad lines
  brief: |
    A file holds one JSON object per line. Some lines are damaged. Write `load_loans(lines)`. It returns **two lists**: the good loans and the error messages.

    - a good line has a `member` and a `days` that is an integer of 0 or more
    - for a bad line, add a message that starts with `line 2:` (counting from 1) and continue
    - skip empty lines without an error

    `json.loads` raises `json.JSONDecodeError` when the text is not valid JSON.
  starter: |
    import json

    LINES = [
        '{"member": "Ada", "days": 3}',
        '{"member": "Ben", "days": ',
        '',
        '{"member": "Cleo"}',
    ]

    def load_loans(lines):
        loans = []
        errors = []
        for line in lines:
            try:
                loans.append(json.loads(line))
            except:
                pass
        return loans, errors

    loans, errors = load_loans(LINES)
    print(loans)
    print(errors)
  checks: |
    GOOD = '{"member": "Ada", "days": 3}'

    def check_good(ns):
        """Good lines become loans with no errors"""
        loans, errors = ns["load_loans"]([GOOD])
        assert loans == [{"member": "Ada", "days": 3}] and errors == [], f"got {loans}, {errors}"

    def check_broken_json(ns):
        """Broken JSON is reported with its line number, and the rest still loads"""
        loans, errors = ns["load_loans"]([GOOD, '{"member": ', GOOD])
        assert len(loans) == 2, f"expected 2 loans, got {len(loans)}"
        assert len(errors) == 1 and errors[0].startswith("line 2:"), f"errors were {errors}"

    def check_missing(ns):
        """A line without 'days' is an error, not a loan"""
        loans, errors = ns["load_loans"](['{"member": "Cleo"}'])
        assert loans == [] and len(errors) == 1, f"got {loans}, {errors}"

    def check_wrong_values(ns):
        """days must be an integer, 0 or more"""
        loans, errors = ns["load_loans"](['{"member": "A", "days": "3"}', '{"member": "B", "days": -1}'])
        assert loans == [] and len(errors) == 2, f"got {loans}, {errors}"

    def check_empty(ns):
        """Empty lines are skipped but still counted for line numbers"""
        loans, errors = ns["load_loans"](["", "oops"])
        assert len(errors) == 1 and errors[0].startswith("line 2:"), f"errors were {errors}"
  hints:
    - "The `except: pass` hides everything. Replace it first, so that you can see what is wrong."
    - "`for number, line in enumerate(lines, start=1)` gives you the line number. Use `isinstance(value, int)` to test the type."
    - "Three steps in the loop: skip if `not line.strip()`. Parse inside `try`, and on `json.JSONDecodeError as e` append `f\"line {number}: {e}\"` and `continue`. Then check the fields, and append either an error or the loan."
  solution: |
    import json

    LINES = [
        '{"member": "Ada", "days": 3}',
        '{"member": "Ben", "days": ',
        '',
        '{"member": "Cleo"}',
    ]

    def load_loans(lines):
        loans = []
        errors = []
        for number, line in enumerate(lines, start=1):
            if not line.strip():
                continue
            try:
                loan = json.loads(line)
            except json.JSONDecodeError as error:
                errors.append(f"line {number}: not valid JSON ({error})")
                continue
            days = loan.get("days")
            if "member" not in loan or not isinstance(days, int) or days < 0:
                errors.append(f"line {number}: needs a member and days of 0 or more")
                continue
            loans.append(loan)
        return loans, errors

    loans, errors = load_loans(LINES)
    print(loans)
    print(errors)
  solution_note: |
    Only one line is inside `try`, and only one kind of error is caught. Everything unexpected stays loud. This version still has gaps: a line with the valid JSON `[1, 2]` crashes at `.get`, and `true` counts as an integer in Python. In the FastAPI module, Pydantic will do this work for you.
local: |
  Set up Python on your own computer. You will need it from module 3.

  1. Install Python 3.12 or newer from [python.org](https://www.python.org/downloads/) or with your system's package manager.
  2. Check it in a terminal: `python3 --version` (on Windows, `py --version`).
  3. Save the exercise as `loans.py`, make a small file `loans.jsonl`, and read it:

  ```python
  with open("loans.jsonl", encoding="utf-8") as file:
      loans, errors = load_loans(file)
  ```

  `with` is a **context manager**. It closes the file even when an error happens inside the block.
ai:
  goal: Debug from evidence instead of guesses.
  prompt: |
    I have a Python error. Help me find the cause. Do not write a fix yet.

    Code (complete, 6 lines):
    [paste the smallest code that still fails]

    Full traceback:
    [paste all of it, not only the last line]

    Expected: a list with two loans.
    Observed: the error above.
    Already tried: printing the line before json.loads. It shows an empty string.

    Give me the most likely cause, and one experiment that would prove it wrong.
  good: |
    It points to a line in *your* traceback, explains the cause, and suggests an experiment such as printing `repr(line)`. Be careful if it proposes a fix with a wide `except`. That removes the message and keeps the bug.
  verify:
    - I ran the experiment before I accepted the cause.
    - The fix changes the cause, and does not only hide the message.
    - I added the failing input to my tests.
challenge:
  kind: ai-mistake
  title: The fix that removed the error message
  intro: |
    You asked: "my import crashes sometimes, please fix it". This came back, with the comment "now it never crashes".
  code: |
    def import_loans(path):
        try:
            with open(path, encoding="utf-8") as file:
                loans, errors = load_loans(file)
            save_to_databse(loans)
            return {"status": "ok", "imported": len(loans)}
        except Exception:
            return {"status": "ok", "imported": 0}
  question: |
    It is true that it never crashes. List everything that is wrong here. One problem is a spelling mistake: why would you not notice it?
  answer: |
    `save_to_databse` is misspelled. Python raises `NameError` at that line, every time. The wide `except Exception` catches it and reports `"ok"`. So **no loan is ever saved and the program says everything is fine**. A missing file, a full disk and a lost database connection look the same.

    Also, `errors` is thrown away. Catch only what you can handle, such as `FileNotFoundError`, return an honest status, and let the rest fail loudly.
checkpoint:
  questions:
    - prompt: Where do you start reading a traceback?
      options:
        - At the first line, because it happened first
        - At the last line, which names the error, then upward to the first line that is your own code
        - In the middle
      answer: 1
      why: The last line says what went wrong. The lines above show the path to it. The nearest line from your own file is usually the best place to look.
    - prompt: "Which `except` is the best choice around `int(text)`?"
      options: ["`except:`", "`except Exception:`", "`except ValueError:`"]
      answer: 2
      why: It handles the case you expect, bad text, and leaves real bugs visible.
  explain:
    prompt: |
      When should a program catch an error, and when should it let the error stop it? Use the import example, and say what the user and the engineer each need to see.
    rubric:
      - I said to catch only errors we expect and can handle
      - I said what can go wrong when an error is hidden
      - I separated what the user sees from what the engineer sees
    model: |
      Catch an error when I know it can happen and I know what to do, like a damaged line in a file. I skip the line and report its number. Do not catch what I did not expect, because then the program says "ok" while nothing was saved. The user needs a clear message such as "2 lines were skipped: 4 and 9". The engineer needs the full traceback in the logs.
recap:
  - Read the last line of a traceback first, then find the nearest line of your own code.
  - Put as little as possible inside `try`, and name the error you expect.
  - A hidden error is worse than a crash.
refs:
  - {title: "Python tutorial: errors and exceptions", url: "https://docs.python.org/3/tutorial/errors.html"}
  - {title: "Python tutorial: reading and writing files", url: "https://docs.python.org/3/tutorial/inputoutput.html#reading-and-writing-files"}
---
When Python cannot continue, it raises an **exception** and prints a **traceback**:

```text
Traceback (most recent call last):
  File "main.py", line 8, in <module>
    print(read_days("seven"))
  File "main.py", line 2, in read_days
    return int(text)
ValueError: invalid literal for int() with base 10: 'seven'
```

Start at the bottom. `ValueError` is the kind of error, and the text after it gives the detail. Then go up: line 2 is where it failed, line 8 is who called it. It looks unfriendly, but it is the most precise help you will get.

## Handle what you expect

```python
try:
    days = int(text)
except ValueError:
    print(f"'{text}' is not a number")
```

Raise your own exception when a caller breaks a rule:

```python
def lend(days):
    if days < 1:
        raise ValueError("days must be 1 or more")
```

## JSON

**JSON** is a text format for data. Almost every web API uses it. It looks like Python, with small differences: `true`, `false` and `null`, and double quotes only.

```python
import json

json.dumps({"tool": "drill", "late": False})   # '{"tool": "drill", "late": false}'
json.loads('{"days": 3}')["days"]              # 3
```

## A calm way to debug

1. Make it fail again, on purpose, with the smallest input.
2. Read the traceback from the bottom.
3. Write one sentence: "I think X, because Y."
4. Do one experiment that could prove you wrong. `print(repr(value))` shows hidden spaces and tells text from numbers.
5. Fix the cause. Keep the failing input as a test.
