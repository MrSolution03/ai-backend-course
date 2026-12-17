---
id: fa-dependencies
title: Dependencies and consistent errors
minutes: 45
objective: Share setup, checks and cleanup between routes with Depends, and give every error the same shape.
terms: [Dependency injection, Exception handler, Middleware]
predict:
  prompt: "In which order are these words printed?"
  code: |
    def get_session():
        print("open")
        try:
            yield "session"
        finally:
            print("close")

    for session in get_session():
        print("work")
  options:
    - open work close
    - open close work
    - work open close
  answer: 0
  verify: true
  why: |
    `yield` pauses the function and hands out a value. When the caller has finished, the function continues after the `yield`. FastAPI uses this pattern for things that must be opened and closed, such as database sessions. The `finally` part runs even if the route fails.
exercise:
  title: One check, many routes
  kind: fastapi
  brief: |
    The workshop desk uses a key in the header `X-Desk-Key`. For now we only practise the mechanism. Real sign-in comes in the security module.

    1. Write the dependency `require_desk`. If the header is missing or wrong, answer **401** with the detail `"Desk key required"`.
    2. Use it on `POST /tools/{tool_id}/retire` and not on `GET /tools/{tool_id}`.
    3. Write one dependency `get_tool` that finds the tool or answers 404, and use it in **both** routes.
    4. A `ToolBusy` error must become **409** with `{"detail": "Tool is on loan", "code": "tool_busy"}`, through an exception handler.
  starter: |
    import secrets
    from typing import Annotated
    from fastapi import Depends, FastAPI, Header, HTTPException, Request
    from fastapi.responses import JSONResponse

    app = FastAPI()
    DESK_KEY = "practice-key"
    TOOLS = {
        1: {"id": 1, "name": "drill", "on_loan": False, "retired": False},
        2: {"id": 2, "name": "saw", "on_loan": True, "retired": False},
    }

    class ToolBusy(Exception):
        pass

    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int):
        return TOOLS[tool_id]

    @app.post("/tools/{tool_id}/retire")
    def retire_tool(tool_id: int):
        tool = TOOLS[tool_id]
        if tool["on_loan"]:
            raise ToolBusy()
        tool["retired"] = True
        return tool

    await call(app, "GET", "/tools/1")
    await call(app, "POST", "/tools/1/retire")
    await call(app, "POST", "/tools/1/retire", headers={"X-Desk-Key": "practice-key"})
  checks: |
    KEY = {"X-Desk-Key": "practice-key"}

    async def check_public(ns):
        """Reading a tool needs no key"""
        r = await send(ns["app"], "GET", "/tools/1")
        assert r.status_code == 200, repr(r)

    async def check_protected(ns):
        """Retiring without a key or with a wrong key gives 401"""
        ns["TOOLS"][1]["retired"] = False
        for headers in ({}, {"X-Desk-Key": "guess"}):
            r = await send(ns["app"], "POST", "/tools/1/retire", None, headers)
            assert r.status_code == 401, f"headers {headers} gave {r.status_code}"
            assert r.json() == {"detail": "Desk key required"}, r.text
        assert ns["TOOLS"][1]["retired"] is False, "the tool was retired anyway"

    async def check_retire(ns):
        """With the key, the tool is retired"""
        r = await send(ns["app"], "POST", "/tools/1/retire", None, KEY)
        assert r.status_code == 200 and r.json()["retired"] is True, repr(r)

    async def check_404(ns):
        """Both routes answer 404 for an unknown tool"""
        a = await send(ns["app"], "GET", "/tools/99")
        b = await send(ns["app"], "POST", "/tools/99/retire", None, KEY)
        assert (a.status_code, b.status_code) == (404, 404), f"got {a.status_code} and {b.status_code}"

    async def check_busy(ns):
        """A tool on loan gives 409 with a code"""
        r = await send(ns["app"], "POST", "/tools/2/retire", None, KEY)
        assert r.status_code == 409, f"got {r.status_code}"
        assert r.json() == {"detail": "Tool is on loan", "code": "tool_busy"}, r.text

    async def check_shared(ns):
        """The lookup is written once, as a function get_tool"""
        assert callable(ns["get_tool"])
        ns["TOOLS"][7] = {"id": 7, "name": "rake", "on_loan": False, "retired": False}
        found = ns["get_tool"](7)
        assert found["name"] == "rake", f"get_tool(7) gave {found}"
  hints:
    - Write `get_tool(tool_id)` as a normal function that returns a tool or raises. It is almost the route you already know.
    - "A dependency can ask for the same things as a route. `x_desk_key: Annotated[str | None, Header()] = None` reads the header `X-Desk-Key`."
    - "In a route: `tool: Annotated[dict, Depends(get_tool)]`. A check without a useful value goes into the decorator: `dependencies=[Depends(require_desk)]`. The handler is `@app.exception_handler(ToolBusy)` above a function with `(request, error)` that returns a `JSONResponse`."
  solution: |
    import secrets
    from typing import Annotated
    from fastapi import Depends, FastAPI, Header, HTTPException, Request
    from fastapi.responses import JSONResponse

    app = FastAPI()
    DESK_KEY = "practice-key"
    TOOLS = {
        1: {"id": 1, "name": "drill", "on_loan": False, "retired": False},
        2: {"id": 2, "name": "saw", "on_loan": True, "retired": False},
    }

    class ToolBusy(Exception):
        pass

    def require_desk(x_desk_key: Annotated[str | None, Header()] = None):
        if x_desk_key is None or not secrets.compare_digest(x_desk_key.encode(), DESK_KEY.encode()):
            raise HTTPException(401, "Desk key required")

    def get_tool(tool_id: int):
        tool = TOOLS.get(tool_id)
        if tool is None:
            raise HTTPException(404, "Tool not found")
        return tool

    FoundTool = Annotated[dict, Depends(get_tool)]

    @app.exception_handler(ToolBusy)
    def tool_busy(request: Request, error: ToolBusy):
        return JSONResponse({"detail": "Tool is on loan", "code": "tool_busy"}, status_code=409)

    @app.get("/tools/{tool_id}")
    def read_tool(tool: FoundTool):
        return tool

    @app.post("/tools/{tool_id}/retire", dependencies=[Depends(require_desk)])
    def retire_tool(tool: FoundTool):
        if tool["on_loan"]:
            raise ToolBusy()
        tool["retired"] = True
        return tool

    await call(app, "GET", "/tools/1")
    await call(app, "POST", "/tools/1/retire")
    await call(app, "POST", "/tools/1/retire", headers={"X-Desk-Key": "practice-key"})
  solution_note: |
    `secrets.compare_digest` is made so that its timing does not reveal how many characters were right. `==` would also pass the checks. And a key written in the source code is for practice only. In the production module it moves to the configuration.
ai:
  goal: Let the assistant trace the flow, and compare it with yours.
  prompt: |
    Here are two dependencies and one route: [paste require_desk, get_tool, retire_tool]

    For the request POST /tools/99/retire WITHOUT a key:
    1. Which functions run, and in which order?
    2. Which status code does the client get?
    3. Would the client learn whether tool 99 exists?
    Say how sure you are about the order, and how I can test it.
  good: |
    It describes an order and tells you to test it, for example by printing in each function. Question 3 is a real security question. If the 404 came before the 401, a stranger could find out which tools exist by trying numbers.
  verify:
    - I added a print to each function and saw the order.
    - I tested the request with an unknown tool and no key.
    - I removed the prints again.
challenge:
  kind: debug
  title: The server that stops after an hour
  intro: The service works well in the morning. Later, every request waits and then fails. The database says "too many connections".
  code: |
    def get_connection():
        connection = pool.take()
        yield connection
        pool.give_back(connection)

    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int, db = Depends(get_connection)):
        row = db.fetch_one("SELECT ... WHERE id = %s", [tool_id])
        if row is None:
            raise HTTPException(404, "Tool not found")
        return row
  question: |
    Every successful request gives its connection back. When does it not happen? Fix it.
  answer: |
    When the route raises an exception, including the normal 404, the error is raised at the `yield`, and the line after it never runs. So each 404 loses one connection until the pool is empty.

    ```python
    def get_connection():
        connection = pool.take()
        try:
            yield connection
        finally:
            pool.give_back(connection)
    ```

    Cleanup belongs in `finally`. The bug is hard to see because it needs time and *failed* requests. Test what happens after many errors, not only after one success.
checkpoint:
  questions:
    - prompt: What is the main benefit of a dependency for tests?
      options:
        - Tests run in parallel
        - You can replace it, for example give the route a test database instead of the real one
        - It removes the need for tests
      answer: 1
      why: FastAPI has `app.dependency_overrides` for this. You will use it in the testing module.
    - prompt: Why use an exception handler for `ToolBusy` and not an `HTTPException` in the service?
      options:
        - It is faster
        - The rule stays free of HTTP, and every route gives the same answer
        - HTTPException cannot return 409
      answer: 1
      why: This is the layer boundary from the design module. The service speaks about tools, and one place translates to HTTP.
  explain:
    prompt: |
      Explain dependency injection in plain words, with `get_tool` as the example. What would go wrong over time if each route did this work itself?
    rubric:
      - I said that the route declares what it needs and the framework provides it
      - I described how copied code slowly becomes different
      - I mentioned replacing a dependency in tests, or guaranteed cleanup
    model: |
      The route says "I need a tool" in its parameters, and FastAPI calls `get_tool` first and passes in the result. The route does not know how the tool was found. If five routes did the lookup themselves, one of them would forget the 404, and another would have a different message. With one dependency there is one place to fix. In a test I can replace it with a function that returns a fixed tool.
recap:
  - "A dependency is a function that FastAPI calls for you. The route only says what it needs."
  - Put cleanup in `finally`, because errors are normal.
  - Translate your own errors to HTTP in one place, so that every error has the same shape.
refs:
  - {title: "FastAPI: dependencies", url: "https://fastapi.tiangolo.com/tutorial/dependencies/"}
  - {title: "FastAPI: dependencies with yield", url: "https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/"}
  - {title: "FastAPI: handling errors", url: "https://fastapi.tiangolo.com/tutorial/handling-errors/"}
---
After a few routes you start to repeat yourself: find the tool or answer 404, open the database and close it again, check who is calling. **Dependency injection** is a long name for a simple idea. The route lists what it needs, and FastAPI provides it.

```python
from typing import Annotated
from fastapi import Depends

def paging(after: int = 0, limit: int = 20):
    return {"after": after, "limit": min(limit, 100)}

Paging = Annotated[dict, Depends(paging)]

@app.get("/tools")
def list_tools(page: Paging): ...

@app.get("/loans")
def list_loans(page: Paging): ...
```

`after` and `limit` are now query parameters of both routes. A dependency can read path, query, headers and body like a route, and it can use other dependencies.

## Open, use, close

With `yield`, a dependency has a "before" part and an "after" part:

```python
def get_session():
    session = open_session()
    try:
        yield session
    finally:
        session.close()
```

## One shape for errors

Clients write code for your errors. If one error has `{"detail": ...}` and another `{"message": ...}`, they need two ways to read them. Decide on one shape. Let the rules raise their own exceptions, and translate them in an **exception handler**:

```python
@app.exception_handler(LoanLimitReached)
def limit_reached(request, error):
    return JSONResponse({"detail": "You already have 3 loans", "code": "loan_limit"}, status_code=409)
```

The `detail` is for people and may be reworded. The `code` is for programs and must stay the same.

Related: **middleware** runs around *every* request. Use it for things that concern all of them, such as a request id or a log line. Use dependencies for what only some routes need.
