---
id: fa-first
title: Your first endpoints
minutes: 45
objective: Create routes with path and query parameters, run them, and read the generated documentation.
terms: [FastAPI, ASGI, Route, Path parameter, Query parameter, OpenAPI]
predict:
  prompt: "The route is written below. What is the status code for `GET /tools/abc`?"
  code: |
    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int):
        return {"tool_id": tool_id}
  options: ["200, with \"abc\" in the answer", "422, because \"abc\" is not an integer", "500, because the function crashes"]
  answer: 1
  why: |
    FastAPI reads the type hint `int` and converts the text from the path. If that fails, your function is never called, and the client gets 422 with an explanation. This is one of the libraries that really use type hints at run time.
exercise:
  title: Read one tool, list some
  kind: fastapi
  brief: |
    This is **real FastAPI**, running in your browser without a network. `await call(app, "GET", "/tools")` sends a request to your app. `call` is a helper from this course, not a part of FastAPI.

    1. `GET /tools/{tool_id}` returns the tool, or **404** with the detail `"Tool not found"`.
    2. `GET /tools` returns a list. With `?available=true` it returns only tools that are not on loan. With `false`, only those on loan. Without the parameter, all of them.
    3. Add `limit` as a query parameter: default 20, at least 1, at most 100.
  starter: |
    from typing import Annotated
    from fastapi import FastAPI, HTTPException, Query

    app = FastAPI()

    TOOLS = {
        1: {"id": 1, "name": "drill", "on_loan": False},
        2: {"id": 2, "name": "saw", "on_loan": True},
        3: {"id": 3, "name": "ladder", "on_loan": False},
    }

    @app.get("/tools")
    def list_tools():
        return list(TOOLS.values())

    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int):
        return TOOLS[tool_id]

    await call(app, "GET", "/tools/1")
    await call(app, "GET", "/tools?available=true")
    await call(app, "GET", "/tools/99")
  checks: |
    async def check_one(ns):
        """GET /tools/1 returns the drill"""
        r = await send(ns["app"], "GET", "/tools/1")
        assert r.status_code == 200 and r.json()["name"] == "drill", repr(r)

    async def check_404(ns):
        """An unknown id gives 404 with a message"""
        r = await send(ns["app"], "GET", "/tools/99")
        assert r.status_code == 404, f"got {r.status_code}"
        assert r.json() == {"detail": "Tool not found"}, r.text

    async def check_filter(ns):
        """available=true, available=false and no filter all work"""
        async def ids(url):
            r = await send(ns["app"], "GET", url)
            assert r.status_code == 200, repr(r)
            return [t["id"] for t in r.json()]
        assert await ids("/tools?available=true") == [1, 3], "available=true should give 1 and 3"
        assert await ids("/tools?available=false") == [2], "available=false should give only 2"
        assert await ids("/tools") == [1, 2, 3], "without a filter, all tools"

    async def check_limit(ns):
        """limit works, and 0 and 101 are refused"""
        r = await send(ns["app"], "GET", "/tools?limit=2")
        assert r.status_code == 200 and len(r.json()) == 2, repr(r)
        for bad in (0, 101):
            r = await send(ns["app"], "GET", f"/tools?limit={bad}")
            assert r.status_code == 422, f"limit={bad} gave {r.status_code}, expected 422"
  hints:
    - Start with the 404. `TOOLS.get(tool_id)` returns `None` when the id is missing.
    - "A parameter that is not in the path becomes a query parameter. `available: bool | None = None` has three states: true, false and not given."
    - "`limit: Annotated[int, Query(ge=1, le=100)] = 20`. Filter with `if available is not None: tools = [t for t in tools if t[\"on_loan\"] != available]`."
  solution: |
    from typing import Annotated
    from fastapi import FastAPI, HTTPException, Query

    app = FastAPI()

    TOOLS = {
        1: {"id": 1, "name": "drill", "on_loan": False},
        2: {"id": 2, "name": "saw", "on_loan": True},
        3: {"id": 3, "name": "ladder", "on_loan": False},
    }

    @app.get("/tools")
    def list_tools(
        available: bool | None = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 20,
    ):
        tools = list(TOOLS.values())
        if available is not None:
            tools = [tool for tool in tools if tool["on_loan"] != available]
        return tools[:limit]

    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int):
        tool = TOOLS.get(tool_id)
        if tool is None:
            raise HTTPException(404, "Tool not found")
        return tool

    await call(app, "GET", "/tools/1")
    await call(app, "GET", "/tools?available=true")
    await call(app, "GET", "/tools/99")
  solution_note: |
    `if available:` would be a bug, because `false` and "not given" would look the same. When a value has three states, compare with `None` explicitly.
local: |
  Run it for real in your `toolshed` project. Copy the exercise to `toolshed/main.py` and remove the `await call(...)` lines. Then:

  ```bash
  uvicorn toolshed.main:app --reload
  ```

  Open `http://127.0.0.1:8000/docs`. The page is made from your routes and type hints. Try a wrong id there and read the answer.
ai:
  goal: Learn one part of a framework without receiving a finished app.
  prompt: |
    I am learning FastAPI. My route list_tools has the parameter
    available: bool | None = None

    1. How does FastAPI decide that this is a query parameter and not a body?
    2. Which text values does it accept for a bool?
    3. Which page of the official FastAPI documentation covers this?
    Explain only. Do not write routes for me.
  good: |
    It says that simple types which are not in the path become query parameters. For the second question it may list values such as `true`, `1`, `yes`, `on`. Do not believe the list. Try them in the editor, which takes one minute and gives certainty.
  verify:
    - I tried at least three values myself, including a wrong one.
    - I opened the documentation page.
    - The answer matches the version I have installed.
challenge:
  kind: debug
  title: The route that cannot be reached
  intro: "`GET /tools/search?q=dri` always answers 422, with a message about an integer."
  code: |
    @app.get("/tools/{tool_id}")
    def read_tool(tool_id: int):
        ...

    @app.get("/tools/search")
    def search_tools(q: str):
        ...
  question: |
    Why does the message speak about an integer, when the search needs a text? Give two ways to fix it.
  answer: |
    Routes are tried from top to bottom. `/tools/search` also fits `/tools/{tool_id}`, so FastAPI takes the first route and tries to convert `"search"` to an integer.

    Fix 1: put the fixed path `/tools/search` above the one with a parameter. Fix 2: avoid the question with `GET /tools?q=dri`. The second is better, because a search is a filtered list, and nobody has to remember the order.
checkpoint:
  questions:
    - prompt: What does uvicorn do?
      options:
        - It checks your Python style
        - It accepts network connections, speaks HTTP, and passes each request to your app
        - It stores your data
      answer: 1
      why: FastAPI is the application. Uvicorn is the server in front of it. They talk through a standard called ASGI.
    - prompt: Where does the page at `/docs` come from?
      options:
        - You write it by hand
        - FastAPI creates an OpenAPI description from your routes and types, and the page shows it
        - From the comments in your code
      answer: 1
      why: That is why precise types are worth the effort. They validate and document at the same time.
  explain:
    prompt: |
      A request `GET /tools?available=true&limit=5` arrives. Explain what FastAPI does before your function starts, and what it does after your function returns.
    rubric:
      - I said how the route is chosen
      - I said how the parameters are converted and checked
      - I said what happens when a check fails, and what happens to the return value
    model: |
      FastAPI compares the method and path with the routes in order and picks `list_tools`. It converts `"true"` to `True` and `"5"` to `5`, and checks that the limit is between 1 and 100. If a check fails, it answers 422 and my function never runs. If all is fine, it calls the function. The list I return is converted to JSON and sent with status 200 and the content type header.
recap:
  - Type hints on parameters become conversion, validation and documentation.
  - Raise `HTTPException` with a clear status and message for expected failures.
  - Routes are matched from top to bottom.
refs:
  - {title: "FastAPI: path parameters", url: "https://fastapi.tiangolo.com/tutorial/path-params/"}
  - {title: "FastAPI: query parameters and validation", url: "https://fastapi.tiangolo.com/tutorial/query-params-str-validations/"}
---
**FastAPI** connects HTTP requests to Python functions. You write a function, put a line above it that says which requests it handles, and describe the inputs with type hints.

```python
from fastapi import FastAPI

app = FastAPI()

@app.get("/tools/{tool_id}")
def read_tool(tool_id: int, details: bool = False):
    return {"id": tool_id, "details": details}
```

- `@app.get("/tools/{tool_id}")` is the **route**: the method `GET` and a path pattern.
- `tool_id` appears in the pattern, so it is a **path parameter**.
- `details` does not appear there and has a simple type, so it is a **query parameter**: `/tools/7?details=true`.
- The returned dictionary becomes JSON.

## The two programs

Your `app` is only a Python object. It needs a server that listens on the network. **Uvicorn** does this, and calls your app through a standard interface named **ASGI**. This separation is useful. In tests, and in the editor on this page, we call the app directly, without any network.

## When something is not there

```python
from fastapi import HTTPException

raise HTTPException(status_code=404, detail="Tool not found")
```

`raise` stops the function at once. The client receives status 404 and the JSON `{"detail": "Tool not found"}`.

Without it, `TOOLS[99]` raises `KeyError`, and the client gets 500. That says "our server is broken", and it is not true. The tool just does not exist.
