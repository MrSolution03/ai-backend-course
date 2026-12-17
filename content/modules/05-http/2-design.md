---
id: http-design
title: Resources, retries and pages
minutes: 45
objective: Design predictable endpoints, make retries safe, and return long lists in pages.
terms: [REST, Resource, Idempotent, Pagination, API contract, Endpoint]
predict:
  prompt: |
    A phone sends `POST /loans`. The server saves the loan, but the mobile network drops the answer. The phone sends the same request again. What is the result if nobody thought about this?
  options:
    - The server sees that it is the same request and ignores it
    - Two loans, or a confusing error for a loan that did work
    - Nothing is saved, because the answer was lost
  answer: 1
  why: |
    The server did its work before the answer was lost. The client cannot tell "the request was lost" from "the answer was lost". On weak networks this happens every day, so you must decide what a repeated request should do.
exercise:
  title: Safe retries and stable pages
  brief: |
    Complete two functions.

    **`create_loan(body, key)`**: the client sends a unique *idempotency key* with each new loan. If the same key comes again **with the same body**, return the first result again and store nothing. If the key comes again with a **different body**, return `(422, {"detail": "key reused"})`. A new loan returns `(201, loan)`.

    **`list_loans(after_id, limit)`**: return at most `limit` loans with an id greater than `after_id`, as `{"items": [...], "next": ...}`. `next` is the last id on the page if more loans exist, otherwise `None`.
  starter: |
    LOANS = []
    SEEN = {}

    def create_loan(body, key):
        loan = {"id": len(LOANS) + 1, **body}
        LOANS.append(loan)
        return 201, loan

    def list_loans(after_id=0, limit=2):
        return {"items": LOANS[:limit], "next": None}

    print(create_loan({"tool": "drill"}, "key-1"))
    print(create_loan({"tool": "drill"}, "key-1"))
    print(list_loans())
  checks: |
    def fill(ns, n):
        ns["LOANS"].clear()
        ns["SEEN"].clear()
        for i in range(n):
            ns["create_loan"]({"tool": f"t{i}"}, f"k{i}")

    def check_retry(ns):
        """The same key and body gives the same answer and one loan"""
        fill(ns, 0)
        first = ns["create_loan"]({"tool": "drill"}, "a")
        second = ns["create_loan"]({"tool": "drill"}, "a")
        assert first == second, f"first {first}, second {second}"
        assert len(ns["LOANS"]) == 1, f"{len(ns['LOANS'])} loans were stored"

    def check_new_key(ns):
        """A different key creates another loan"""
        fill(ns, 0)
        ns["create_loan"]({"tool": "drill"}, "a")
        ns["create_loan"]({"tool": "drill"}, "b")
        assert len(ns["LOANS"]) == 2

    def check_reused(ns):
        """The same key with another body gives 422 and stores nothing"""
        fill(ns, 0)
        ns["create_loan"]({"tool": "drill"}, "a")
        got = ns["create_loan"]({"tool": "saw"}, "a")
        assert got[0] == 422, f"got {got}"
        assert len(ns["LOANS"]) == 1

    def check_pages(ns):
        """Following 'next' visits every loan once"""
        fill(ns, 5)
        seen, after, rounds = [], 0, 0
        while True:
            page = ns["list_loans"](after, 2)
            assert len(page["items"]) <= 2, "a page was too long"
            seen += [x["id"] for x in page["items"]]
            rounds += 1
            assert rounds < 10, "the pages never end"
            if page["next"] is None:
                break
            after = page["next"]
        assert seen == [1, 2, 3, 4, 5], f"visited {seen}"

    def check_exact(ns):
        """No extra empty page when the last page is exactly full"""
        fill(ns, 2)
        assert ns["list_loans"](0, 2)["next"] is None, "nothing follows, so next must be None"
  hints:
    - "For retries: what must you remember about a key, so that you can answer both questions, 'same body?' and 'what did I answer?'"
    - "Store `SEEN[key] = (body, result)`. For pages, select one item more than the limit. If you get it, there is a next page."
    - "`rows = [x for x in LOANS if x[\"id\"] > after_id][: limit + 1]`. Then `items = rows[:limit]`, and `next` is `items[-1][\"id\"]` if `len(rows) > limit`, otherwise `None`."
  solution: |
    LOANS = []
    SEEN = {}

    def create_loan(body, key):
        if key in SEEN:
            old_body, result = SEEN[key]
            if old_body != body:
                return 422, {"detail": "key reused"}
            return result
        loan = {"id": len(LOANS) + 1, **body}
        LOANS.append(loan)
        SEEN[key] = (body, (201, loan))
        return 201, loan

    def list_loans(after_id=0, limit=2):
        rows = [loan for loan in LOANS if loan["id"] > after_id][: limit + 1]
        items = rows[:limit]
        more = len(rows) > limit
        return {"items": items, "next": items[-1]["id"] if more else None}

    print(create_loan({"tool": "drill"}, "key-1"))
    print(create_loan({"tool": "drill"}, "key-1"))
    print(list_loans())
  solution_note: |
    In a real service the key and the loan must be saved **in the same database transaction**. Otherwise a crash between the two brings the problem back. Keys should also belong to one user and expire after some time. Our dictionary loses everything at a restart.
ai:
  goal: Test an API design by having it read by a stranger.
  prompt: |
    Here are my endpoints, with no explanation:

    GET /tools, GET /tools/{id}, POST /loans, POST /loans/{id}/return, GET /members/{id}/loans

    You are a developer who has never seen this API. For each endpoint:
    1. Guess what it does, what it returns, and which error codes you expect.
    2. Say what happens if the call is sent twice.
    Then list the places where you had to guess. Do not propose new endpoints.
  good: |
    The guesses are the test. If it expects `POST /loans/{id}/return` to fail the second time and you planned that it succeeds, your contract needs a sentence about it. If it starts to redesign everything, return to the question.
  verify:
    - I wrote down the real behaviour for each wrong guess.
    - I decided, for each POST, what a repeated call does.
    - I changed a name only when it misled a reader.
challenge:
  kind: review
  title: Verbs in the path
  intro: An assistant produced this list of endpoints for the workshop.
  code: |
    GET  /getTools
    GET  /deleteTool?id=7
    POST /createLoan
    POST /loans/list
    GET  /tools?page=3            (returns all 200 tools on one page)
  lang: text
  question: |
    Which one is dangerous, and why? Propose a better list.
  answer: |
    `GET /deleteTool?id=7` is dangerous. `GET` promises that nothing changes, so browsers, search engines and link previews may open it at any time. A crawler could delete the whole list.

    Better:

    ```text
    GET    /tools?after=20&limit=20
    DELETE /tools/7
    POST   /loans
    GET    /loans
    ```

    The method already is the verb. And a `page` parameter that does nothing is worse than none, because clients will trust it.
checkpoint:
  questions:
    - prompt: Which methods are idempotent by definition?
      options: ["GET, PUT and DELETE", "Only POST", "All methods"]
      answer: 0
      why: Repeating them leaves the server in the same state as doing it once. POST gives no such promise, so you must add protection.
    - prompt: Deleting loan 31 twice gives 204 and then 404. Is DELETE still idempotent?
      options:
        - No, because the answers are different
        - Yes, because the state is the same after one call or two. The loan is gone
      answer: 1
      why: Idempotent describes the effect on the server, not the response.
    - prompt: Why can `?page=2` show an item twice when new loans are added at the top?
      options:
        - Because of a bug in the database
        - Every new row pushes older rows down, so the last item of page 1 moves to page 2
        - Because pages are cached
      answer: 1
      why: Page numbers count positions, and positions move. "After id 40" names a fixed point.
  explain:
    prompt: |
      Explain idempotency to a colleague who does not program. Then describe how an idempotency key protects `POST /loans` on a weak network.
    rubric:
      - My explanation uses an everyday comparison
      - I described the moment when the answer is lost after the work was done
      - I said what the server remembers and what it answers the second time
    model: |
      Pressing the lift button five times still brings one lift. That is idempotent. Pressing "pay" five times should not pay five times, so it needs protection. The phone creates a unique key for the loan before it sends it. If the answer is lost, it sends the same request with the same key. The server finds the key, sees that the work is done, and sends the first answer again.
recap:
  - Name things in the path and let the method be the verb.
  - Assume that every request can arrive twice. Decide what happens then.
  - Never return an unlimited list. Continue from the last id, not from a page number.
refs:
  - {title: "RFC 9110: idempotent methods", url: "https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods"}
  - {title: "MDN: HTTP request methods", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods"}
---
**REST** is a style for web APIs. The main idea is simple: the path names a thing, called a **resource**, and the method says what you want to do with it. Once people learn one part of your API, they can guess the rest.

| Request | Meaning | Repeat it? |
| --- | --- | --- |
| `GET /tools` | List tools | Safe, changes nothing |
| `GET /tools/7` | One tool | Safe |
| `POST /loans` | Create a loan | **Creates another one** |
| `PUT /tools/7` | Replace tool 7 completely | Same result |
| `PATCH /tools/7` | Change some fields | Depends on the change |
| `DELETE /tools/7` | Remove it | Same result |

A request is **idempotent** when doing it twice has the same effect as doing it once. Clients retry. Proxies retry. People click twice. So this column is as important as the others.

## The path is matched in order

When a request arrives, the framework compares it with your routes from top to bottom and takes the first that fits. Try `GET /tools/search` in both orders.

[[sim:router]]

## Long lists need pages

`GET /loans` with ten rows is easy. After two years it has ten thousand. Set a default and a maximum size from the first day, because adding one later breaks your clients.

**Pagination** by number (`?page=2`) is simple, but items move when new rows arrive. Pagination by position (`?after=40&limit=20`) continues from the last item the client saw. It stays correct, and it is faster for the database.

## The contract

The list of **endpoints** with their inputs, outputs and errors is your **API contract**. Clients depend on it. Adding an optional field is safe. Removing a field, renaming it or changing its type breaks somebody. FastAPI will write the contract down for you, in a format called OpenAPI, but you decide what it promises.
