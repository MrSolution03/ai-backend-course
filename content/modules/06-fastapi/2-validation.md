---
id: fa-validation
title: Models that refuse bad data
minutes: 45
objective: Describe request and response bodies with Pydantic, and keep input, storage and output models apart.
terms: [Pydantic, Validation, Request body, Response model, Mass assignment]
predict:
  prompt: |
    The model has no field `is_admin`. A client sends `{"name": "Ada", "is_admin": true}`. What happens with a default Pydantic model?
  options:
    - An error, because the field is unknown
    - The extra field is silently ignored
    - The member becomes an administrator
  answer: 1
  why: |
    By default unknown fields are dropped. That is safe here, but it also hides spelling mistakes: a client that sends `"nmae"` for an optional field gets no warning. With `extra="forbid"` the request is refused with a clear message.
exercise:
  title: Create a tool, carefully
  kind: fastapi
  brief: |
    Write the input model `ToolIn` and use a separate output model.

    - `name`: 1 to 60 characters after removing spaces around it
    - `category`: only `"hand"`, `"power"` or `"garden"`
    - `price_cents`: an integer of 0 or more. Optional, default 0
    - unknown fields are refused

    `POST /tools` answers **201** with `id`, `name` and `category`. The `price_cents` value is private, so it is stored but must **not** appear in the response.
  starter: |
    from typing import Annotated, Literal
    from fastapi import FastAPI
    from pydantic import BaseModel, ConfigDict, Field

    app = FastAPI()
    TOOLS = []

    class ToolIn(BaseModel):
        name: str
        category: str
        price_cents: int = 0

    class ToolOut(BaseModel):
        id: int
        name: str
        category: str

    @app.post("/tools")
    def create_tool(tool: ToolIn):
        stored = {"id": len(TOOLS) + 1, **tool.model_dump()}
        TOOLS.append(stored)
        return stored

    await call(app, "POST", "/tools", json={"name": " drill ", "category": "power", "price_cents": 8900})
    await call(app, "POST", "/tools", json={"name": "", "category": "magic"})
  checks: |
    GOOD = {"name": "drill", "category": "power", "price_cents": 8900}

    async def post(ns, body):
        return await send(ns["app"], "POST", "/tools", body)

    async def check_created(ns):
        """A good tool gives 201"""
        r = await post(ns, GOOD)
        assert r.status_code == 201, f"got {r.status_code}"

    async def check_private(ns):
        """The price is stored but not returned"""
        r = await post(ns, GOOD)
        assert "price_cents" not in r.json(), f"the response shows the price: {r.text}"
        assert ns["TOOLS"][-1]["price_cents"] == 8900, "the price was not stored"

    async def check_name(ns):
        """Names are stripped; empty, blank and very long names are refused"""
        r = await post(ns, GOOD | {"name": "  drill "})
        assert r.json().get("name") == "drill", r.text
        for bad in ("", "   ", "x" * 61):
            r = await post(ns, GOOD | {"name": bad})
            assert r.status_code == 422, f"name {bad[:5]!r} gave {r.status_code}"

    async def check_category(ns):
        """Unknown categories are refused"""
        r = await post(ns, GOOD | {"category": "magic"})
        assert r.status_code == 422, f"got {r.status_code}"

    async def check_price(ns):
        """Negative prices are refused, and the price is optional"""
        assert (await post(ns, GOOD | {"price_cents": -1})).status_code == 422, "-1 was accepted"
        assert (await post(ns, {"name": "rake", "category": "garden"})).status_code == 201

    async def check_extra(ns):
        """Unknown fields are refused"""
        r = await post(ns, GOOD | {"id": 999})
        assert r.status_code == 422, f"an extra field gave {r.status_code}"
  hints:
    - Make the input strict first, then look at the output. They are two different problems.
    - "`Literal[\"hand\", \"power\", \"garden\"]` is a type that allows three values. `ConfigDict(extra=\"forbid\", str_strip_whitespace=True)` sets two rules for the whole model."
    - "In the class: `model_config = ConfigDict(...)`, `name: Annotated[str, Field(min_length=1, max_length=60)]`, `price_cents: Annotated[int, Field(ge=0)] = 0`. On the route: `@app.post(\"/tools\", status_code=201, response_model=ToolOut)`."
  solution: |
    from typing import Annotated, Literal
    from fastapi import FastAPI
    from pydantic import BaseModel, ConfigDict, Field

    app = FastAPI()
    TOOLS = []

    class ToolIn(BaseModel):
        model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

        name: Annotated[str, Field(min_length=1, max_length=60)]
        category: Literal["hand", "power", "garden"]
        price_cents: Annotated[int, Field(ge=0)] = 0

    class ToolOut(BaseModel):
        id: int
        name: str
        category: str

    @app.post("/tools", status_code=201, response_model=ToolOut)
    def create_tool(tool: ToolIn):
        stored = {"id": len(TOOLS) + 1, **tool.model_dump()}
        TOOLS.append(stored)
        return stored

    await call(app, "POST", "/tools", json={"name": " drill ", "category": "power", "price_cents": 8900})
    await call(app, "POST", "/tools", json={"name": "", "category": "magic"})
  solution_note: |
    `ToolOut` is a list of what you *allow* to leave the server. If someone adds a private field to the storage next year, it stays private until a person decides to show it.
ai:
  goal: Use the assistant as an unfriendly client.
  prompt: |
    Here is my Pydantic input model: [paste ToolIn]
    The rules are: name 1 to 60 characters, category is one of three values,
    price in whole cents, 0 or more.

    List ten JSON bodies that a careless or hostile client could send.
    For each, say whether my model accepts or refuses it, and whether that is right.
    Include wrong types, missing fields, extra fields, very large values and empty text.
    If you are not sure how Pydantic treats a case, say "unsure".
  good: |
    The list of bodies is usually good. The *verdicts* are often wrong. Pydantic converts `"5"` to `5` for an integer field by default, and refuses `5.5`. Run all ten. Every surprise becomes a test.
  verify:
    - I ran each body and recorded the real result.
    - For each wrong verdict, I know why the assistant was wrong.
    - I decided on an upper limit for the price, or wrote down why there is none.
challenge:
  kind: review
  title: One model for everything
  intro: "\"To avoid repetition\", an assistant used the database model for input and output."
  code: |
    class Member(BaseModel):
        id: int | None = None
        email: str
        password_hash: str | None = None
        role: str = "member"

    @app.patch("/members/{member_id}")
    def update_member(member_id: int, changes: Member) -> Member:
        stored = MEMBERS[member_id]
        return stored.model_copy(update=changes.model_dump(exclude_unset=True))
  question: |
    Find two serious security problems. What would a member send to use the first one?
  answer: |
    1. **Mass assignment.** A member sends `{"email": "a@b.c", "role": "admin"}` and becomes an administrator, because the input model accepts every stored field.
    2. **Data exposure.** The response contains `password_hash`.

    Use three shapes: `MemberUpdate` (only what a member may change), the stored model, and `MemberOut` (only what may be shown). The repetition is on purpose. These shapes look alike today, but they change for different reasons. Also missing: nobody checks *who* is calling, and the change is never stored.
checkpoint:
  questions:
    - prompt: Why should the output model be different from the stored model?
      options:
        - It makes the JSON smaller and faster
        - So a private field cannot leave by accident when the storage changes
        - FastAPI requires it
      answer: 1
      why: You choose what to show. Everything else stays inside.
    - prompt: "Pydantic checked that `email` is a string of the right length. What do you know now?"
      options:
        - The address exists and belongs to this person
        - The text has an acceptable shape, and nothing more
        - The text is safe to use anywhere, for example in SQL or HTML
      answer: 1
      why: Validation checks the shape. Ownership needs a confirmation message. SQL and HTML have their own protections, which you will meet soon.
  explain:
    prompt: |
      Explain why we validate at the edge of the system, and why a valid request can still be refused by the service layer. Give one example of each.
    rubric:
      - I said that the code inside can then trust the shape of the data
      - I separated "wrong shape" (422) from "breaks a rule in the current state" (for example 409)
      - I gave an example of each
    model: |
      At the edge we check the shape once, so every function inside can trust it. A loan request without a tool id has the wrong shape, and Pydantic refuses it with 422. A request for a tool that is already out has the right shape, but a rule refuses it. Only the service can know this, because it has to look at the current data. That is a 409.
recap:
  - Describe what you accept and refuse the rest.
  - Keep input, storage and output models separate.
  - Validation proves the shape of data, never its truth.
refs:
  - {title: "FastAPI: request body", url: "https://fastapi.tiangolo.com/tutorial/body/"}
  - {title: "FastAPI: response model", url: "https://fastapi.tiangolo.com/tutorial/response-model/"}
  - {title: "Pydantic: fields", url: "https://docs.pydantic.dev/latest/concepts/fields/"}
---
Data from outside is a claim. Maybe it was typed by a tired person, sent by an old version of your app, or written by someone who wants to break in. **Validation** is the gate where you check it, before the rest of the code can see it.

FastAPI uses **Pydantic** for this. You describe the shape as a class:

```python
from typing import Annotated
from pydantic import BaseModel, Field

class LoanIn(BaseModel):
    tool_id: int
    days: Annotated[int, Field(ge=1, le=14)] = 14

@app.post("/loans", status_code=201)
def create_loan(loan: LoanIn):
    ...    # here, loan.days is certainly an integer from 1 to 14
```

A parameter whose type is a Pydantic model is read from the **request body**. `ge` means "greater than or equal", `le` means "less than or equal".

Change the JSON below and look at which rule answers.

[[sim:validator]]

## What comes in is not what goes out

Use one model per direction:

- **In**: only the fields a client may choose. No `id`, no `role`, no `created_at`.
- **Out**: only the fields a client may see. Declare it with `response_model=ToolOut`, or as the return type.

When one model does both jobs, a client can write fields it should only read, or read fields it should never see. The first mistake has a name: **mass assignment**.

## Good error messages

FastAPI's 422 answer says where the problem is and what was expected:

```json
{"detail": [{"loc": ["body", "days"], "msg": "Input should be less than or equal to 14",
             "type": "less_than_equal", "input": 30, "ctx": {"le": 14}}]}
```

Notice the `input` part: the answer repeats what was sent. For a password field that is not what you want, especially if responses are logged. You can change the format with an exception handler.
