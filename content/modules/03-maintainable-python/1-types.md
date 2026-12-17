---
id: py-types
title: Type hints, dataclasses and protocols
minutes: 45
objective: Give data a named shape, and write code that depends on behaviour instead of on one specific class.
terms: [Type hint, Class, Dataclass, Protocol, Composition]
predict:
  prompt: The type hint says `int`. What does Python do?
  code: |
    def double(n: int) -> int:
        return n * 2

    print(double("ab"))
  options: ["It stops with TypeError", "abab", "0"]
  answer: 1
  verify: true
  why: |
    Python does not check type hints while the program runs. They are notes for people, editors and type checkers. Data from outside must still be validated by code that really runs. In FastAPI, Pydantic does that.
exercise:
  title: A loan with rules
  brief: |
    Replace loose dictionaries with a named shape.

    1. Complete the dataclass `Loan` with `tool: str`, `member: str`, `due: date` and `returned_on: date | None = None`.
    2. Add a method `is_late(self, today)`. It is true only if the loan is not returned and `today` is after `due`.
    3. Make it **frozen**, so a loan cannot be changed by accident.
    4. Write `give_back(loan, day)` that returns a **new** loan with `returned_on` set. `dataclasses.replace` helps.
  starter: |
    from dataclasses import dataclass, replace
    from datetime import date

    @dataclass
    class Loan:
        tool: str
        member: str

    def give_back(loan: Loan, day: date) -> Loan:
        ...

    loan = Loan("drill", "Ada")
    print(loan)
  checks: |
    from datetime import date

    def make(ns, **extra):
        return ns["Loan"](tool="drill", member="Ada", due=date(2026, 3, 10), **extra)

    def check_fields(ns):
        """Loan has due, and returned_on is None by default"""
        assert make(ns).returned_on is None

    def check_late(ns):
        """Late the day after the due date, not on the day itself"""
        loan = make(ns)
        assert loan.is_late(date(2026, 3, 11)) is True, "the day after the due date should be late"
        assert loan.is_late(date(2026, 3, 10)) is False, "the due date itself is not late"

    def check_returned_not_late(ns):
        """A returned loan is never late"""
        loan = make(ns, returned_on=date(2026, 3, 9))
        assert loan.is_late(date(2026, 4, 1)) is False

    def check_frozen(ns):
        """A loan cannot be changed after it is created"""
        loan = make(ns)
        try:
            loan.member = "Ben"
        except AttributeError:
            return
        raise AssertionError("loan.member = 'Ben' was accepted. Use @dataclass(frozen=True)")

    def check_give_back(ns):
        """give_back returns a new loan and leaves the old one alone"""
        loan = make(ns)
        done = ns["give_back"](loan, date(2026, 3, 8))
        assert done is not None, "give_back returned None"
        assert done.returned_on == date(2026, 3, 8) and loan.returned_on is None, f"got {done}"
  hints:
    - Add the two missing fields first. Fields with a default value must come after fields without one.
    - "`@dataclass(frozen=True)` blocks changes. A method is a function inside the class, and its first parameter is `self`."
    - "`def is_late(self, today: date) -> bool: return self.returned_on is None and today > self.due`. And `return replace(loan, returned_on=day)`."
  solution: |
    from dataclasses import dataclass, replace
    from datetime import date

    @dataclass(frozen=True)
    class Loan:
        tool: str
        member: str
        due: date
        returned_on: date | None = None

        def is_late(self, today: date) -> bool:
            return self.returned_on is None and today > self.due

    def give_back(loan: Loan, day: date) -> Loan:
        return replace(loan, returned_on=day)

    loan = Loan("drill", "Ada", date(2026, 3, 10))
    print(loan)
    print(loan.is_late(date(2026, 3, 11)))
    print(give_back(loan, date(2026, 3, 8)))
  solution_note: |
    `is_late` receives `today` instead of asking the clock. That is why you could test three different days without waiting for them. Try to pass in everything that changes by itself: time, random numbers, the network.
ai:
  goal: Use the assistant as a reader who sees only your types.
  prompt: |
    Here are my type signatures, without the bodies:

    [paste the dataclass and the def lines]

    Based only on these signatures:
    1. What do you think each function does?
    2. Which wrong calls would these types still allow?
    3. Where is a name or type misleading?
    Do not suggest implementations.
  good: |
    It should notice that `tool` and `member` are both `str`, so `Loan("Ada", "drill", ...)` is accepted. If it guesses the purpose of a function wrongly, your name or type is unclear. That is useful feedback about your code, not a failure of the tool.
  verify:
    - I tried each "wrong call" to see if it really is allowed.
    - I renamed something that was misunderstood, or decided not to and know why.
challenge:
  kind: review
  title: Too many classes
  intro: |
    For the rule "50 cents per late day", an assistant produced a "flexible, enterprise-ready" design.
  code: |
    class AbstractFeeStrategy(ABC):
        @abstractmethod
        def calculate(self, days: int) -> int: ...

    class StandardFeeStrategy(AbstractFeeStrategy):
        def calculate(self, days: int) -> int:
            return days * 50

    class FeeStrategyFactory:
        def create(self) -> AbstractFeeStrategy:
            return StandardFeeStrategy()

    fee = FeeStrategyFactory().create().calculate(3)
  question: |
    What would you keep? When would a design like this be justified?
  answer: |
    Keep one line: `def late_fee(days: int) -> int: return days * 50`. There is one rule, so there is nothing to choose between. Three classes give a reader more to learn and give the user nothing.

    It could be justified when there are *really* two or more rules that are chosen while the program runs, for example different fees per branch. Even then, a dictionary of functions is often enough. Add structure when the second case arrives, not before.
checkpoint:
  questions:
    - prompt: What do type hints do while a normal Python program is running?
      options:
        - They convert values to the right type
        - They stop the program on a wrong type
        - Almost nothing. They help people, editors and checkers before it runs
      answer: 2
      why: Some libraries, such as Pydantic, read the hints and act on them. Python itself does not.
    - prompt: A function has the parameter `sender` with a protocol type `Sender`. What may you pass?
      options:
        - Only classes that inherit from Sender
        - Any object that has the methods the protocol describes
        - Only strings
      answer: 1
      why: A protocol describes behaviour. A fake sender in a test fits as well as a real one.
  explain:
    prompt: |
      Explain why `is_late(today)` takes the date as a parameter, and how a protocol does the same thing for something bigger, like sending email.
    rubric:
      - I said that passing the date in makes the result predictable and testable
      - I described a protocol as a list of methods that a part must have
      - I gave an example of a fake used in a test
    model: |
      If `is_late` asked the clock, my test would give another result next week. With `today` as a parameter I choose the day. A protocol does this for behaviour: my code says "I need something with a `send` method". In production that is real email. In the test it is a small class that stores messages in a list, so nobody receives anything and I can check what was sent.
recap:
  - Type hints describe, they do not enforce.
  - A frozen dataclass gives data a name and protects it from accidental changes.
  - Pass in what changes by itself, such as time and the network.
deeper: |
  **Composition** means that an object *has* a helper, for example a `LoanDesk` that has a `Sender`. **Inheritance** means that an object *is* a special kind of another. Prefer composition. You can replace a helper in one line, while a change in a parent class reaches every child, including the ones you forgot.
refs:
  - {title: "dataclasses", url: "https://docs.python.org/3/library/dataclasses.html"}
  - {title: "typing: protocols", url: "https://docs.python.org/3/library/typing.html#typing.Protocol"}
---
A dictionary can hold anything, and that is its weakness. `loan["membr"]` is a spelling mistake you will find only when that line runs. A named shape lets your editor find it while you type.

## Type hints

```python
def late_fee(days: int) -> int: ...
def find_tool(name: str) -> dict | None: ...    # a dict, or None when not found
tools: list[str] = []
```

`dict | None` is an honest sign for the reader: *this can be missing, so deal with it*.

## Dataclasses

A **class** describes a kind of object. A **dataclass** writes the repetitive parts for you: it can be created, printed and compared.

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class Tool:
    id: int
    name: str
    retired: bool = False

drill = Tool(1, "drill")
drill.name              # "drill"
drill == Tool(1, "drill")   # True: same values
```

Use a class when data and rules belong together, as with `Loan` and `is_late`. When you only have a calculation, a function is enough.

## Protocols: depend on behaviour

Suppose a late loan should trigger a message. Do not tie your code to one email provider. Say what you need:

```python
from typing import Protocol

class Sender(Protocol):
    def send(self, to: str, text: str) -> None: ...

def remind(loan, today, sender: Sender) -> None:
    if loan.is_late(today):
        sender.send(loan.member, f"Please bring back the {loan.tool}")
```

Any object with a matching `send` method fits. In a test, use a fake one:

```python
class FakeSender:
    def __init__(self):
        self.sent = []

    def send(self, to, text):
        self.sent.append((to, text))
```
