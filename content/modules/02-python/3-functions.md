---
id: py-functions
title: Functions and modules
minutes: 35
objective: Split a problem into small functions with clear inputs and outputs, and organize them in modules.
terms: [Function, Parameter, Return value, Module, Side effect]
predict:
  prompt: What does this print?
  code: |
    def add_fee(total):
        total + 5

    print(add_fee(10))
  options: ["15", "10", "None"]
  answer: 2
  verify: true
  why: |
    The function calculates 15 and throws it away. Without `return`, a Python function gives back `None`. If you see `None` where you expected a value, look for a missing `return` first.
exercise:
  title: Separate the rule from the printing
  brief: |
    This function mixes three jobs: the rule, the text and the printing. Split it into two functions, so the rule can be tested alone.

    - `late_fee(days_late)` returns the fee in cents: 50 cents per day, never more than 1000, and 0 if the tool is not late
    - `fee_message(name, days_late)` **returns** `"Ada owes 1.50"`, or `"Ada owes nothing"` when the fee is 0

    Neither function prints.
  starter: |
    def process(name, days_late):
        fee = days_late * 50
        if fee > 1000:
            fee = 1000
        print(name + " owes " + str(fee / 100))

    process("Ada", 3)
    process("Ben", -2)
  checks: |
    def check_fee(ns):
        """3 days late costs 150 cents"""
        assert ns["late_fee"](3) == 150, f"late_fee(3) gave {ns['late_fee'](3)}"

    def check_never_negative(ns):
        """0 and negative days cost 0"""
        assert ns["late_fee"](0) == 0 and ns["late_fee"](-2) == 0, f"late_fee(-2) gave {ns['late_fee'](-2)}"

    def check_cap(ns):
        """The fee stops at 1000, at day 20 and after"""
        assert ns["late_fee"](20) == 1000 and ns["late_fee"](21) == 1000, f"late_fee(21) gave {ns['late_fee'](21)}"

    def check_message(ns):
        """fee_message returns the two texts"""
        assert ns["fee_message"]("Ada", 3) == "Ada owes 1.50", f"got {ns['fee_message']('Ada', 3)!r}"
        assert ns["fee_message"]("Ben", -2) == "Ben owes nothing", f"got {ns['fee_message']('Ben', -2)!r}"
  hints:
    - Write `late_fee` first and forget about the text. Which three cases does the rule have?
    - "`min(a, b)` gives the smaller of two numbers and `max(a, b)` the larger. Together they keep a number inside limits."
    - "`return min(max(days_late, 0) * 50, 1000)` covers all three cases. Then `fee_message` calls `late_fee` and chooses a text."
  solution: |
    def late_fee(days_late):
        return min(max(days_late, 0) * 50, 1000)

    def fee_message(name, days_late):
        fee = late_fee(days_late)
        if fee == 0:
            return f"{name} owes nothing"
        return f"{name} owes {fee / 100:.2f}"

    print(fee_message("Ada", 3))
    print(fee_message("Ben", -2))
  solution_note: |
    The old version charged Ben minus one. Nobody noticed, because the rule was hidden behind a `print`. Now you can call `late_fee(-2)` and look at the answer. Three clear `if` statements are just as good as `min` and `max`. Choose what your team reads faster.
ai:
  goal: Ask for a review of structure, not for a rewrite.
  prompt: |
    Review the structure of this function. Do not rewrite it.

    [paste the function]

    1. List the separate jobs it does.
    2. Which job is hardest to test now, and why?
    3. Suggest names, inputs and outputs for a split. Signatures only, no bodies.
  good: |
    It lists calculation, formatting and printing, says the calculation cannot be tested without catching printed text, and proposes signatures. If it sends a full rewrite, it ignored your limit. Ask again, because writing the bodies is your exercise.
  verify:
    - Each proposed function has one job I can say in a short sentence.
    - Inputs arrive as parameters, not through global variables.
    - I wrote the bodies myself and tested negative days.
challenge:
  kind: review
  title: The list that remembers
  intro: |
    An assistant added an optional parameter to make this function "more flexible".
  code: |
    def add_tool(name, shelf=[]):
        shelf.append(name)
        return shelf

    print(add_tool("drill"))    # ['drill']
    print(add_tool("saw"))      # ['drill', 'saw']   ???
  question: |
    Why is the drill still there in the second call? How should a default list be written? Why would this be serious in a web server?
  answer: |
    A default value is created **once**, when Python reads the `def` line. Every call without `shelf` uses that same list.

    ```python
    def add_tool(name, shelf=None):
        if shelf is None:
            shelf = []
        shelf.append(name)
        return shelf
    ```

    A web server runs for weeks and serves many people with the same function. With this bug, one person's data would appear in another person's answer.
checkpoint:
  questions:
    - prompt: Which function is easiest to test?
      options:
        - One that reads a file, calculates, and prints
        - One that takes values as parameters and returns a value
        - One that changes a global variable
      answer: 1
      why: You call it and compare the result. Nothing has to be prepared before or cleaned up after.
    - prompt: What does `from fees import late_fee` need in order to work?
      options:
        - A file called fees.py that Python can find, with late_fee defined in it
        - An internet connection
        - A class called fees
      answer: 0
      why: A module is a Python file. Importing it runs the file once and gives you the names it defines.
  explain:
    prompt: |
      What is a side effect? Explain why we keep calculations and side effects in different functions, using the fee example.
    rubric:
      - I defined side effect as something a function does besides returning a value
      - I connected the split to easier testing or reuse
      - I used the fee example
    model: |
      A side effect is anything a function does to the outside world, such as printing, saving a file or sending an email. `late_fee` has none, so I can test it with one line and use it in an API, a report or an email. When the rule and the print were together, the negative fee was hard to see and the rule could not be reused.
recap:
  - No `return` means the result is `None`.
  - Keep rules in functions that take values and return values. Keep printing and saving at the edges.
  - Never use a list or dictionary as a default value.
refs:
  - {title: "Python tutorial: defining functions", url: "https://docs.python.org/3/tutorial/controlflow.html#defining-functions"}
  - {title: "Python tutorial: modules", url: "https://docs.python.org/3/tutorial/modules.html"}
---
A **function** is a named piece of work. It takes inputs, called **parameters**, and gives back a **return value**.

```python
def days_left(days_since_loan, limit=14):
    """Return the days that remain, never less than 0."""
    return max(limit - days_since_loan, 0)

days_left(10)             # 4
days_left(10, limit=7)    # 0
```

The text in triple quotes is a *docstring*. It tells the reader what the function promises. `limit=14` is a default: the caller may leave it out.

## Calculations and side effects

Printing, saving to a file, sending an email and changing a global variable are **side effects**. Programs need them. But a function that only calculates is much easier to understand and to test, because the same input always gives the same output.

So split the work: calculate in the middle, and do side effects at the edges. This is the most useful design habit in the course. In the design module it becomes "layers", and in the testing module it saves you hours.

## Modules

When a file gets long, move related functions to another file. Every `.py` file is a **module**.

```python
# fees.py
def late_fee(days_late):
    return max(days_late, 0) * 50
```

```python
# main.py
from fees import late_fee

print(late_fee(3))
```

You will often see this at the end of a file:

```python
if __name__ == "__main__":
    print(late_fee(3))
```

It means "only when this file is started directly, not when it is imported".
