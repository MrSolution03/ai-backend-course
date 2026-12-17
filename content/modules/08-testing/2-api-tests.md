---
id: test-api
title: Test the API as a client sees it
minutes: 50
objective: Test endpoints with an isolated database, cover access and failure cases, and run everything in CI.
terms: [Integration test, Fixture, Test isolation, Continuous integration, Mock]
predict:
  prompt: |
    Two tests share one database. The first creates a tool named "drill". The second expects an empty list. What can happen?
  options:
    - Both always pass
    - The second passes or fails depending on the order in which the tests run
    - The database refuses the second test
  answer: 1
  why: |
    Tests that share data depend on each other. You get failures that appear and disappear, people stop trusting the tests, and then they stop running them. Each test should begin in a known state.
exercise:
  title: Find three bugs with API tests
  kind: fastapi
  brief: |
    This small API has **three bugs**. The contract:

    - `POST /tools` with a new name answers 201 and the tool
    - the same name again answers 409, and **letter case does not matter**
    - `GET /tools/{id}` answers 404 for an unknown id
    - `DELETE /tools/{id}` answers 204. Deleting again answers 404
    - ids are **never used again** after a deletion

    Send requests with `call` to find the bugs, then fix them. `make_app()` creates a fresh app with its own data, so each check begins clean.
  starter: |
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel

    class ToolIn(BaseModel):
        name: str

    def make_app():
        app = FastAPI()
        tools = {}

        @app.post("/tools", status_code=201)
        def create(body: ToolIn):
            if body.name in [t["name"] for t in tools.values()]:
                raise HTTPException(409, "Name already exists")
            tool = {"id": len(tools) + 1, "name": body.name}
            tools[tool["id"]] = tool
            return tool

        @app.get("/tools/{tool_id}")
        def read(tool_id: int):
            if tool_id not in tools:
                raise HTTPException(404, "Tool not found")
            return tools[tool_id]

        @app.delete("/tools/{tool_id}", status_code=204)
        def delete(tool_id: int):
            tools.pop(tool_id, None)

        return app

    app = make_app()
    await call(app, "POST", "/tools", json={"name": "drill"})
    await call(app, "GET", "/tools/1")
    # Your experiments here. Try to prove that a line of the contract is false.
  checks: |
    async def add(app, name):
        return await send(app, "POST", "/tools", {"name": name})

    async def check_create(ns):
        """Create and read still work"""
        app = ns["make_app"]()
        r = await add(app, "drill")
        assert r.status_code == 201, repr(r)
        r = await send(app, "GET", f"/tools/{r.json()['id']}")
        assert r.status_code == 200 and r.json()["name"] == "drill", repr(r)

    async def check_duplicate(ns):
        """'Drill' and 'drill' are the same name"""
        app = ns["make_app"]()
        await add(app, "drill")
        assert (await add(app, "drill")).status_code == 409
        r = await add(app, "Drill")
        assert r.status_code == 409, f"'Drill' after 'drill' gave {r.status_code}"

    async def check_delete_twice(ns):
        """Deleting an unknown tool gives 404"""
        app = ns["make_app"]()
        tool = (await add(app, "drill")).json()
        assert (await send(app, "DELETE", f"/tools/{tool['id']}")).status_code == 204
        r = await send(app, "DELETE", f"/tools/{tool['id']}")
        assert r.status_code == 404, f"the second delete gave {r.status_code}"

    async def check_ids(ns):
        """An id is never used again, and no tool is overwritten"""
        app = ns["make_app"]()
        ids = [(await add(app, n)).json()["id"] for n in ("a", "b", "c")]
        await send(app, "DELETE", f"/tools/{ids[0]}")
        new = (await add(app, "d")).json()["id"]
        assert new not in ids, f"id {new} was given out twice"
        r = await send(app, "GET", f"/tools/{ids[2]}")
        assert r.json().get("name") == "c", f"tool 'c' was overwritten: {r.text}"

    async def check_isolated(ns):
        """Two apps do not share data"""
        one, two = ns["make_app"](), ns["make_app"]()
        tool = (await add(one, "drill")).json()
        r = await send(two, "GET", f"/tools/{tool['id']}")
        assert r.status_code == 404, "the second app can see data of the first"
  hints:
    - Write one experiment for each line of the contract. The most interesting one creates, deletes, and then creates again.
    - "`len(tools) + 1` is the number of tools *now*. After a deletion that number was already used. What could you count instead?"
    - "Use `ids = itertools.count(1)` inside `make_app`, and `next(ids)` for each new tool. Compare names with `.casefold()`. In `delete`, check `if tool_id not in tools` as in `read`."
  solution: |
    import itertools
    from fastapi import FastAPI, HTTPException
    from pydantic import BaseModel

    class ToolIn(BaseModel):
        name: str

    def make_app():
        app = FastAPI()
        tools = {}
        ids = itertools.count(1)

        @app.post("/tools", status_code=201)
        def create(body: ToolIn):
            if body.name.casefold() in [t["name"].casefold() for t in tools.values()]:
                raise HTTPException(409, "Name already exists")
            tool = {"id": next(ids), "name": body.name}
            tools[tool["id"]] = tool
            return tool

        @app.get("/tools/{tool_id}")
        def read(tool_id: int):
            if tool_id not in tools:
                raise HTTPException(404, "Tool not found")
            return tools[tool_id]

        @app.delete("/tools/{tool_id}", status_code=204)
        def delete(tool_id: int):
            if tool_id not in tools:
                raise HTTPException(404, "Tool not found")
            del tools[tool_id]

        return app

    app = make_app()
    await call(app, "POST", "/tools", json={"name": "drill"})
    await call(app, "POST", "/tools", json={"name": "Drill"})
    await call(app, "DELETE", "/tools/1")
    await call(app, "DELETE", "/tools/1")
    await call(app, "POST", "/tools", json={"name": "saw"})
  solution_note: |
    The id bug was the worst one. With three tools, deleting the first and adding another *overwrites* the third, and nobody gets an error. You find such bugs with sequences of actions, not with single calls. In PostgreSQL, identity columns and a unique index on `lower(name)` solve two of the three.
local: |
  Test your own API with pytest and FastAPI's `TestClient`. `client` is a **fixture**: pytest runs it before each test that asks for it.

  ```python
  # tests/conftest.py
  import pytest
  from fastapi.testclient import TestClient
  from toolshed.main import app, get_session

  @pytest.fixture
  def client(session):                       # session: a fixture for your TEST database
      app.dependency_overrides[get_session] = lambda: session
      yield TestClient(app)
      app.dependency_overrides.clear()
  ```

  Use a separate database whose name ends in `_test`. Let the tests stop if the name does not. One wrong environment variable should never empty your real data.
ai:
  goal: Ask for a review of your tests, with the contract as the judge.
  prompt: |
    API contract: [paste the rules as a list]
    My tests: [paste the test names and the requests they send]

    Make a table: each line of the contract, the test that covers it, or "none".
    Then list three SEQUENCES of requests (two or more calls) that could reveal
    a bug that single calls would miss.
    Do not write the tests.
  good: |
    The "none" lines are your work list. For the sequences, look for things like "create, delete, create" or "two users change the same item". If it claims that a test covers a rule, check it. Names can promise more than the test does.
  verify:
    - Every line of the contract has a test that I have seen fail.
    - There are tests for 401, 403, 404, 409 and 422, not only for success.
    - The tests pass in any order.
challenge:
  kind: review
  title: Mocked until nothing is left
  intro: The test below passes. In production, the endpoint fails at every call.
  code: |
    def test_list_late_loans(client, monkeypatch):
        fake = [{"member": "Ada", "tool": "drill"}]
        monkeypatch.setattr(repository, "late_loans", lambda db: fake)

        response = client.get("/loans/late")

        assert response.status_code == 200
        assert response.json() == fake

    # The real repository function. The table has member_id and tool_id:
    def late_loans(db):
        return db.execute("SELECT member, tool FROM loans WHERE due < now")
  question: |
    Why did the test not notice? When is a mock a good choice, and when is it not?
  answer: |
    A **mock** is a replacement for a real part. The test replaced the repository, and the bug is in the repository. The SQL names columns that do not exist and uses `now` instead of `now()`. No test ever sent it to a database.

    Replace things that are slow, cost money or belong to somebody else: email, payment, a supplier's API. Do not replace your own database layer in API tests. Run them against a real PostgreSQL, since the queries are a part that is often wrong. SQLite is not a full substitute either, because types, locks and details of SQL are different.
checkpoint:
  questions:
    - prompt: Which database should API tests use?
      options:
        - The production database, because it has realistic data
        - A separate database of the same kind, prepared by the same migrations
        - None, everything should be mocked
      answer: 1
      why: The same kind finds real problems. Separate means that a test can delete everything without harm. Using the migrations tests them as well.
    - prompt: What does continuous integration (CI) do?
      options:
        - It writes tests for you
        - It runs your checks on a clean machine for every push, so "it works on my computer" is not enough
        - It puts every change in production
      answer: 1
      why: Putting changes in production automatically is a further step, called continuous deployment.
  explain:
    prompt: |
      Explain the difference between a unit test and an API test. Which bugs does each find, and how would you divide your effort in the toolshed project?
    rubric:
      - I said what each one includes and leaves out
      - I gave an example of a bug that only the API test finds
      - I gave a reason for how I divide my effort
    model: |
      A unit test calls one function with values and needs no server or database. It is fast, so I use many of them for rules such as fees and limits. An API test sends a request through routing, validation, rules and a real test database. Only this one finds a wrong column name or a forgotten access check. I write unit tests for each boundary of a rule, and for each endpoint a few API tests: success, bad input, not allowed, not found.
recap:
  - Each test begins in a known state and does not depend on others.
  - Use a real test database of the same kind. Replace only what you do not own.
  - Sequences of requests find bugs that single calls hide.
deeper: |
  A small CI file for GitHub Actions starts PostgreSQL as a service, installs the project and runs `ruff check .`, `alembic upgrade head` and `pytest`. The repository of this course site has one in `.github/workflows/checks.yml`. Keep it under ten minutes. People go around checks that are slow.
refs:
  - {title: "FastAPI: testing", url: "https://fastapi.tiangolo.com/tutorial/testing/"}
  - {title: "FastAPI: testing dependencies with overrides", url: "https://fastapi.tiangolo.com/advanced/testing-dependencies/"}
  - {title: "pytest: fixtures", url: "https://docs.pytest.org/en/stable/how-to/fixtures.html"}
---
A unit test checks one function. But many bugs live *between* the parts: a route that forgets a check, a query with a wrong column, a model that shows a private field. An **integration test** uses several real parts together. For a backend, the best one sends HTTP requests and looks at the answers, as a client would.

```python
def test_borrowing_twice_is_refused(client, tool):
    first = client.post("/loans", json={"tool_id": tool.id})
    second = client.post("/loans", json={"tool_id": tool.id})

    assert first.status_code == 201
    assert second.status_code == 409
```

## What to cover for each endpoint

1. It works, and the answer has exactly the promised fields.
2. Bad input gives 422.
3. Something that does not exist gives 404.
4. Without sign-in it gives 401. As **another user**, it gives 404 or 403.
5. A conflict gives 409, and nothing was changed.

Point 4 is easy to forget, because everything works when you test with your own account. It is also the one that exposes other people's data.

## Run it for every change

**Continuous integration** runs the formatter, the linter and the tests on a clean machine each time you push. It gives reviewers, and you, a common minimum.

## Review a change

Tests do not see everything. When you review a change, your own or a generated one, read in this order:

1. What was it supposed to do? Is there more in it than that?
2. The removed lines.
3. The tests. Would they fail without the change?
4. Input, access, errors, transactions.
5. Names and structure.

Leave the style to the formatter.
