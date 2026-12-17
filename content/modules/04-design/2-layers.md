---
id: design-layers
title: Boundaries, layers and tradeoffs
minutes: 45
objective: Separate web, rules and storage, draw the system, and record a decision with its cost.
terms: [Separation of concerns, Layer, Repository, Architecture decision record, Tradeoff]
predict:
  prompt: |
    The loan limit changes from 3 to 5. In a well separated system, how many files that contain *logic* should change?
  options:
    - One, where the borrowing rules live
    - Three. The route, the rule and the database code
    - All files that mention loans
  answer: 0
  why: |
    "One reason to change, one place to change" is a useful test for a design. If a small rule change touches three layers, the rule is written in three places, and one day somebody will update only two of them.
exercise:
  title: Pull the rule out of the route
  brief: |
    `handle_borrow` does everything: it reads the request, checks rules and stores data. Split it.

    - `LoanService.borrow(member, tool)` holds the rules. It uses the repository it was given. It raises `BorrowError` with the reason when a rule is broken: `"on_loan"` or `"limit"` (3 open loans)
    - `handle_borrow(body, service)` only translates. It returns `(201, {"status": "created"})`, or `(409, {"reason": ...})` when a `BorrowError` happens

    The repository is ready. The service must not know about status codes.
  starter: |
    class MemoryLoans:
        """Repository: the only class that knows how loans are stored."""
        def __init__(self):
            self.rows = []                       # (member, tool)

        def is_on_loan(self, tool):
            return any(t == tool for _, t in self.rows)

        def count_for(self, member):
            return sum(m == member for m, _ in self.rows)

        def add(self, member, tool):
            self.rows.append((member, tool))

    class BorrowError(Exception):
        pass

    class LoanService:
        def __init__(self, loans):
            self.loans = loans

        def borrow(self, member, tool):
            ...

    def handle_borrow(body, service):
        loans = service.loans
        if loans.is_on_loan(body["tool"]):
            return 409, {"reason": "on_loan"}
        loans.add(body["member"], body["tool"])
        return 201, {"status": "created"}

    service = LoanService(MemoryLoans())
    print(handle_borrow({"member": "Ada", "tool": "drill"}, service))
    print(handle_borrow({"member": "Ben", "tool": "drill"}, service))
  checks: |
    import inspect

    def service(ns):
        return ns["LoanService"](ns["MemoryLoans"]())

    def check_service_saves(ns):
        """service.borrow stores the loan"""
        s = service(ns)
        s.borrow("Ada", "drill")
        assert s.loans.is_on_loan("drill"), "the loan was not stored by the service"

    def check_on_loan(ns):
        """The service raises BorrowError('on_loan') for a tool that is out"""
        s = service(ns)
        s.borrow("Ada", "drill")
        try:
            s.borrow("Ben", "drill")
        except ns["BorrowError"] as e:
            assert str(e) == "on_loan", f"the reason was {str(e)!r}"
            return
        raise AssertionError("no BorrowError was raised")

    def check_limit(ns):
        """The fourth loan of a member is refused and not stored"""
        s = service(ns)
        for tool in ("a", "b", "c"):
            s.borrow("Ada", tool)
        try:
            s.borrow("Ada", "d")
        except ns["BorrowError"] as e:
            assert str(e) == "limit", f"the reason was {str(e)!r}"
        else:
            raise AssertionError("a fourth loan was accepted")
        assert not s.loans.is_on_loan("d"), "the refused loan was stored anyway"

    def check_handler(ns):
        """The handler translates results to 201 and 409"""
        s = service(ns)
        h = ns["handle_borrow"]
        assert h({"member": "Ada", "tool": "drill"}, s) == (201, {"status": "created"})
        got = h({"member": "Ben", "tool": "drill"}, s)
        assert got == (409, {"reason": "on_loan"}), f"got {got}"

    def check_boundaries(ns):
        """The handler has no rules, the service has no status codes"""
        handler = inspect.getclosurevars(ns["handle_borrow"])
        assert "LIMIT" not in handler.globals, "the limit belongs in the service"
        names = ns["handle_borrow"].__code__.co_names
        assert "is_on_loan" not in names and "count_for" not in names, "the handler still asks the repository"
        consts = ns["LoanService"].borrow.__code__.co_consts
        assert 409 not in consts and 201 not in consts, "status codes belong in the handler"
  hints:
    - Move code first, change it later. Which lines of `handle_borrow` would still make sense in a command-line program?
    - "In `borrow`: check `is_on_loan`, then `count_for(member) >= 3`, then `add`. Use `raise BorrowError(\"on_loan\")`."
    - "The handler becomes `try: service.borrow(body[\"member\"], body[\"tool\"])`, then `except BorrowError as error: return 409, {\"reason\": str(error)}`, then return 201."
  solution: |
    class MemoryLoans:
        """Repository: the only class that knows how loans are stored."""
        def __init__(self):
            self.rows = []                       # (member, tool)

        def is_on_loan(self, tool):
            return any(t == tool for _, t in self.rows)

        def count_for(self, member):
            return sum(m == member for m, _ in self.rows)

        def add(self, member, tool):
            self.rows.append((member, tool))

    class BorrowError(Exception):
        pass

    class LoanService:
        def __init__(self, loans):
            self.loans = loans

        def borrow(self, member, tool):
            if self.loans.is_on_loan(tool):
                raise BorrowError("on_loan")
            if self.loans.count_for(member) >= 3:
                raise BorrowError("limit")
            self.loans.add(member, tool)

    def handle_borrow(body, service):
        try:
            service.borrow(body["member"], body["tool"])
        except BorrowError as error:
            return 409, {"reason": str(error)}
        return 201, {"status": "created"}

    service = LoanService(MemoryLoans())
    print(handle_borrow({"member": "Ada", "tool": "drill"}, service))
    print(handle_borrow({"member": "Ben", "tool": "drill"}, service))
  solution_note: |
    You can now test the rules without a web server and change the storage without touching the rules. The cost is more names to learn. For a service with one route and no rules, a single function would be the better design.
ai:
  goal: Compare options without letting the assistant decide.
  prompt: |
    I must choose where to store loans for a workshop API.
    Limits: 80 members, one small server, one part-time maintainer, data must survive a restart.
    Options: (A) a JSON file, (B) SQLite, (C) PostgreSQL.

    Make a table with: what could go wrong, backup effort, two requests at the same time,
    what I would need to learn.
    Then, for each option, name the fact that would make it the WRONG choice.
    Do not recommend one. Mark every statement you are not sure about.
  good: |
    The "wrong when" row is the most valuable part, for example: *a JSON file is wrong as soon as two requests write at the same time*. Check claims about concurrency in the official documentation. An assistant will often praise the option you seem to prefer, so hide your preference.
  verify:
    - I checked at least one important claim in official documentation.
    - I wrote the decision and its cost in my own words.
    - I can name the event that would make me change my mind.
challenge:
  kind: review
  title: A decision without a cost
  intro: |
    A team keeps short records of decisions. This one was generated and pasted without changes.
  code: |
    # ADR 4: Use Redis for caching

    Status: accepted
    Context: We need high performance.
    Decision: We will use Redis because it is fast, scalable
    and the industry standard.
    Consequences: The system will be faster and more scalable.
  lang: text
  question: |
    What questions does this record leave open? Rewrite one line so that it becomes useful.
  answer: |
    It has no measurement (how slow is it now, and what is slow?), no alternatives, and only good consequences. Every real decision costs something: another service to run, back up, secure and update, and data that can be out of date.

    A useful context line: "The tool list takes 900 ms because of a query without an index." After writing that, the team would add the index and not need this record at all.
checkpoint:
  questions:
    - prompt: Which code belongs in the web layer?
      options:
        - The rule that a member can have 3 loans
        - Turning a BorrowError into a 409 response
        - The SQL that stores a loan
      answer: 1
      why: The web layer translates between HTTP and your rules. It should be thin.
    - prompt: When are three layers too many?
      options:
        - Never. More structure is always safer
        - When the program is small and has no rules, so each layer only passes data on
        - When the team uses Python
      answer: 1
      why: Structure pays when things change for different reasons. If nothing does, it is only more to read.
  explain:
    prompt: |
      Write a short decision record for one choice in the workshop API, for example the storage. Include the context, the decision, one alternative you rejected, and what the decision costs you.
    rubric:
      - My context contains a concrete limit or number
      - I named an alternative and why I did not choose it
      - I named at least one real cost
      - I said what would make me change the decision
    model: |
      Context: 80 members, one server, loans must survive a restart, and two people may borrow at the same moment. Decision: PostgreSQL. Rejected: a JSON file, because two writes at the same time can lose a loan. SQLite would also work and is simpler to run. Cost: one more process to update and back up, and I must learn migrations. I would change it if the server turned out to be too small to run a database.
recap:
  - Web, rules and storage change for different reasons, so keep them apart.
  - Rules raise errors with meaning. The web layer turns them into status codes.
  - A decision without a cost has not been thought through.
refs:
  - {title: "FastAPI: bigger applications", url: "https://fastapi.tiangolo.com/tutorial/bigger-applications/"}
  - {title: "Architecture decision records", url: "https://adr.github.io/"}
---
**Separation of concerns** means that each part of a program has one job and one reason to change. For a backend service, three **layers** are usually enough.

| Layer | Knows about | Does not know about |
| --- | --- | --- |
| **Web** (routes) | HTTP, JSON, status codes | SQL |
| **Service** (rules) | Members, tools, limits | HTTP and SQL |
| **Repository** (storage) | Tables and queries | HTTP and rules |

Calls go in one direction: web to service to repository. If a repository raises an HTTP error, or a route contains SQL, a boundary has been broken. That is fine in a ten-line experiment, and expensive in a system that lives for years.

## Draw it

A diagram with five boxes helps more than a page of text. Text is enough to begin with:

```text
 browser --HTTPS--> proxy --HTTP--> FastAPI app --SQL--> PostgreSQL
                                        |                    |
                                        +-- logs             +-- backup --> other place
```

For every arrow, ask two questions: *what if it is slow?* and *what if the other side does not answer?* Your answers are the beginning of the reliability module.

## Write decisions down

An **architecture decision record** (ADR) is a short note: context, decision, alternatives, consequences. Half a page is enough. Its value appears after six months, when someone asks "why on earth did we do this?" and that someone is you.

A **tradeoff** means that you get something by giving something up. If you cannot say what you gave up, keep looking.
