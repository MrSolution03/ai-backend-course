---
id: sec-authorization
title: Who may do what
minutes: 45
objective: Enforce access for every object, put the check where it cannot be forgotten, and test it with two users.
terms: [Authentication, Authorization, IDOR, CSRF, XSS, Least privilege]
predict:
  prompt: |
    Ada is signed in and opens `/loans/31`, her own loan. She changes the address to `/loans/32`, which belongs to Ben. The route checks that she is signed in. What does she see?
  options:
    - Her own loan again
    - Ben's loan
    - An error, because the framework protects her from this
  answer: 1
  why: |
    The route asked "are you signed in?" and never "is this yours?". This is one of the most common serious mistakes in web APIs. It needs no tools, only a different number in the address.
exercise:
  title: Close the door between two members
  kind: fastapi
  brief: |
    Sign-in is simulated with the header `X-User`, so we can concentrate on access. (A real service must never trust such a header.) The rules:

    - without `X-User`: **401** on every endpoint
    - members see and change only **their own** loans. A loan of somebody else answers **404**, exactly like a loan that does not exist
    - a user with the role `desk` can read all loans
    - only `desk` can `DELETE`. A member gets **403** for their own loan and **404** for somebody else's

    Put the rule in one dependency, so that it cannot be forgotten in a new route.
  starter: |
    from typing import Annotated
    from fastapi import Depends, FastAPI, Header, HTTPException

    app = FastAPI()
    ROLES = {"ada": "member", "ben": "member", "dora": "desk"}
    LOANS = {
        31: {"id": 31, "owner": "ada", "tool": "drill", "note": ""},
        32: {"id": 32, "owner": "ben", "tool": "saw", "note": ""},
    }

    def current_user(x_user: Annotated[str | None, Header()] = None):
        if x_user not in ROLES:
            raise HTTPException(401, "Sign in first")
        return {"name": x_user, "role": ROLES[x_user]}

    User = Annotated[dict, Depends(current_user)]

    @app.get("/loans")
    def list_loans(user: User):
        return list(LOANS.values())

    @app.get("/loans/{loan_id}")
    def read_loan(loan_id: int, user: User):
        return LOANS[loan_id]

    @app.patch("/loans/{loan_id}")
    def change_note(loan_id: int, note: str, user: User):
        LOANS[loan_id]["note"] = note
        return LOANS[loan_id]

    @app.delete("/loans/{loan_id}", status_code=204)
    def delete_loan(loan_id: int):
        del LOANS[loan_id]

    ada = {"X-User": "ada"}
    await call(app, "GET", "/loans", headers=ada)
    await call(app, "GET", "/loans/31", headers=ada)
    await call(app, "GET", "/loans/32", headers=ada)
  checks: |
    def as_(name):
        return {"X-User": name}

    async def check_401(ns):
        """Without sign-in, every endpoint answers 401"""
        for method, url in (("GET", "/loans"), ("GET", "/loans/31"), ("PATCH", "/loans/31?note=x"), ("DELETE", "/loans/31")):
            r = await send(ns["app"], method, url)
            assert r.status_code == 401, f"{method} {url} gave {r.status_code}"

    async def check_own(ns):
        """Ada can read and change her own loan"""
        assert (await send(ns["app"], "GET", "/loans/31", None, as_("ada"))).json()["tool"] == "drill"
        r = await send(ns["app"], "PATCH", "/loans/31?note=scratched", None, as_("ada"))
        assert r.status_code == 200 and r.json()["note"] == "scratched", repr(r)

    async def check_other(ns):
        """Ben's loan looks to Ada like one that does not exist"""
        for method, tail in (("GET", ""), ("PATCH", "?note=hacked"), ("DELETE", "")):
            other = await send(ns["app"], method, f"/loans/32{tail}", None, as_("ada"))
            none = await send(ns["app"], method, f"/loans/999{tail}", None, as_("ada"))
            assert other.status_code == 404, f"{method} /loans/32 gave {other.status_code}, expected 404"
            assert other.text == none.text, "the two messages differ, so Ada learns that the loan exists"
        assert ns["LOANS"][32]["note"] == "", "Ada changed Ben's loan"

    async def check_list(ns):
        """The list shows only your own loans"""
        r = await send(ns["app"], "GET", "/loans", None, as_("ada"))
        assert [x["id"] for x in r.json()] == [31], f"Ada sees {r.text}"

    async def check_desk(ns):
        """The desk can read all loans and delete"""
        r = await send(ns["app"], "GET", "/loans", None, as_("dora"))
        assert len(r.json()) == 2, f"the desk sees {r.text}"
        assert (await send(ns["app"], "GET", "/loans/32", None, as_("dora"))).status_code == 200
        assert (await send(ns["app"], "DELETE", "/loans/32", None, as_("dora"))).status_code == 204

    async def check_delete(ns):
        """A member cannot delete, not even their own loan"""
        r = await send(ns["app"], "DELETE", "/loans/31", None, as_("ada"))
        assert r.status_code == 403, f"got {r.status_code}"
        assert 31 in ns["LOANS"], "the loan was deleted"
  hints:
    - Write one function that answers "which loan, if this user may see it?". Three routes need it. The list needs the same rule as a filter.
    - "`def visible(loan, user): return user[\"role\"] == \"desk\" or loan[\"owner\"] == user[\"name\"]`. A dependency `get_loan(loan_id: int, user: User)` raises 404 if the loan is `None` **or** not visible."
    - "Delete: use the `get_loan` dependency first, which gives the 404, and then `if user[\"role\"] != \"desk\": raise HTTPException(403, ...)`. The list: `[l for l in LOANS.values() if visible(l, user)]`."
  solution: |
    from typing import Annotated
    from fastapi import Depends, FastAPI, Header, HTTPException

    app = FastAPI()
    ROLES = {"ada": "member", "ben": "member", "dora": "desk"}
    LOANS = {
        31: {"id": 31, "owner": "ada", "tool": "drill", "note": ""},
        32: {"id": 32, "owner": "ben", "tool": "saw", "note": ""},
    }

    def current_user(x_user: Annotated[str | None, Header()] = None):
        if x_user not in ROLES:
            raise HTTPException(401, "Sign in first")
        return {"name": x_user, "role": ROLES[x_user]}

    User = Annotated[dict, Depends(current_user)]

    def visible(loan, user):
        return user["role"] == "desk" or loan["owner"] == user["name"]

    def get_loan(loan_id: int, user: User):
        loan = LOANS.get(loan_id)
        if loan is None or not visible(loan, user):
            raise HTTPException(404, "Loan not found")
        return loan

    Loan = Annotated[dict, Depends(get_loan)]

    @app.get("/loans")
    def list_loans(user: User):
        return [loan for loan in LOANS.values() if visible(loan, user)]

    @app.get("/loans/{loan_id}")
    def read_loan(loan: Loan):
        return loan

    @app.patch("/loans/{loan_id}")
    def change_note(loan: Loan, note: str):
        loan["note"] = note
        return loan

    @app.delete("/loans/{loan_id}", status_code=204)
    def delete_loan(loan: Loan, user: User):
        if user["role"] != "desk":
            raise HTTPException(403, "Only the desk can delete loans")
        del LOANS[loan["id"]]

    ada = {"X-User": "ada"}
    await call(app, "GET", "/loans", headers=ada)
    await call(app, "GET", "/loans/31", headers=ada)
    await call(app, "GET", "/loans/32", headers=ada)
  solution_note: |
    The route receives a loan that was already checked, so a new route that uses `Loan` is safe by default. With a database, put the rule into the query: `WHERE id = %s AND owner_id = %s`. Then another person's row never reaches your Python code.
ai:
  goal: Search for missing access checks, one endpoint at a time.
  prompt: |
    Here are my routes and dependencies: [paste them, without secrets]
    The access rules: [paste the rules]

    Fill a matrix. Rows: every method and path. Columns: not signed in, owner, another member, desk.
    Write the status code that the CODE produces, with the line that decides it.
    Mark every cell that differs from my rules.
    If a line is missing from what I pasted, say so. Do not guess.
  good: |
    The matrix is the important part, because it shows empty places. Check some cells against the running API, especially the ones marked as correct. An assistant can overlook a missing check for the same reason a person does: the code that is not there cannot be seen.
  verify:
    - Every cell of the matrix has an automated test.
    - The tests use two ordinary members, not a member and an administrator.
    - I tried lists and searches too, not only single objects.
challenge:
  kind: review
  title: Hidden in the interface
  intro: The assistant was asked to "make sure that only the desk can delete loans".
  code: |
    // frontend
    {user.role === "desk" && <button onClick={remove}>Delete</button>}

    # backend
    @app.delete("/loans/{loan_id}")
    def delete_loan(loan_id: int, role: str = Header(alias="X-Role")):
        if role == "desk":
            LOANS.pop(loan_id)
        return {"ok": True}
  lang: text
  question: |
    How would an ordinary member delete a loan? What is also wrong with the answer `{"ok": true}`?
  answer: |
    The member sends the request with `curl` and adds the header `X-Role: desk`. The server believes what the client says about itself. Hiding the button is good design, but it is not protection. Everything that runs in the browser belongs to the user.

    The server must find the role itself, from the session and the database.

    The answer says `ok` even when nothing was deleted, so a refused attempt looks like a success. Return 401 or 403. And log refused attempts, because many of them from one account are a warning sign.
checkpoint:
  questions:
    - prompt: What is the difference between 401 and 403?
      options:
        - There is none
        - "401: we do not know who you are. 403: we know, and you may not do this"
        - "401 is for users, 403 is for administrators"
      answer: 1
      why: "Authentication answers *who*. Authorization answers *may they*. For 401, signing in can help. For 403 it cannot."
    - prompt: Do random ids such as UUIDs replace the access check?
      options:
        - Yes, because nobody can guess them
        - No. They are harder to guess, but ids leak through links, logs and screenshots
      answer: 1
      why: Random ids are a useful second layer. The check is the protection.
    - prompt: What is CSRF?
      options:
        - Another website makes your browser send a request to a site where you are signed in
        - Someone reads your traffic on the Wi-Fi
        - A wrong password typed many times
      answer: 0
      why: The browser attaches cookies by itself. `SameSite` cookies, a check of the `Origin` header or a CSRF token stop it.
  explain:
    prompt: |
      Explain to a new colleague where the access check should be, and how you prove that it works for every endpoint.
    rubric:
      - I said that the server must check, and not the interface
      - I put the check in one shared place or in the query
      - I described a test with two ordinary users
    model: |
      The check belongs on the server, as near to the data as possible: in the query, or in one dependency that every route uses to load a loan. If each route has its own copy, one will forget it. To prove it, I make two ordinary members. Ada creates a loan, and Ben tries to read, change and delete it through every endpoint. He must get 404 each time, and the loan must be unchanged afterwards. I also check that his lists and searches do not show it.
recap:
  - Being signed in is not permission. Ask "is this yours?" for every object.
  - Put the rule in one shared place, or directly in the query.
  - Prove it with two ordinary users, for every endpoint.
deeper: |
  **XSS** (cross-site scripting) happens when text from one user runs as code in the browser of another. An API returns JSON and does not display anything, but the page that shows it must treat the text as text. Frameworks do this by default. The danger is in the exceptions, such as `innerHTML`. A Content-Security-Policy header limits the damage if something is missed. You can read the one this site uses in `app/middleware.py`.
refs:
  - {title: "OWASP: authorization cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html"}
  - {title: "OWASP: CSRF prevention cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html"}
  - {title: "OWASP API Security Top 10", url: "https://owasp.org/API-Security/"}
---
**Authentication** answers "who are you?". **Authorization** answers "may you do this, to this thing?". The first is done once, when a person signs in. The second must happen for every request and every object.

The classic mistake has a technical name, **IDOR** (insecure direct object reference). In the OWASP list for APIs it is called "broken object level authorization". The idea is simple: the server uses an id from the client and forgets to ask whose it is.

```python
# Wrong: any signed-in member can read any loan
db.execute("SELECT * FROM loans WHERE id = %s", (loan_id,))

# Right: the owner is part of the question
db.execute("SELECT * FROM loans WHERE id = %s AND member_id = %s", (loan_id, user.id))
```

`user.id` comes from the session on the server. It never comes from the request body, a header or the address.

## 403 or 404?

If Ada asks for Ben's loan, 403 would tell her that the loan exists. For private things, 404 is usually better: "nothing here for you". Use 403 when the person already knows the thing and only the action is forbidden.

## Other common risks

| Risk | What happens | Main protection |
| --- | --- | --- |
| SQL injection | Text becomes part of a query | Parameters |
| **XSS** | Text becomes code in another person's browser | Show text as text, add a content policy |
| **CSRF** | Another site uses your cookies | `SameSite` cookies, `Origin` check |
| Old libraries | Known holes stay open | Regular updates |
| Too much power | One mistake reaches everything | **Least privilege** |

Least privilege applies to your own service too. The app's database user does not need to create databases. The container does not need to run as root. The backup account does not need to delete old backups.
