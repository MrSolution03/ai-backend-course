---
id: fa-async
title: Async, and when to leave it out
minutes: 40
objective: Explain what await does, see how one blocking call stops everyone, and choose between def and async def.
terms: [Async, Event loop, Blocking call, Thread pool]
predict:
  prompt: |
    Two tasks run together with `asyncio.gather`. Each one waits 1 second with `time.sleep(1)`, **not** with `asyncio.sleep(1)`. How long does it take?
  options:
    - About 1 second, because they run together
    - About 2 seconds
    - It is an error
  answer: 1
  why: |
    `time.sleep` is a blocking call. It does not give control back, so the event loop cannot start the second task. The word `async` in front of a function does not make the code inside it cooperative.
exercise:
  title: Wait together, with a limit
  brief: |
    The service asks three suppliers for the price of a tool. Each answer takes some time. Write `cheapest(suppliers, timeout)`.

    - ask all suppliers **at the same time**
    - ignore a supplier that takes longer than `timeout` seconds or that raises `ConnectionError`
    - return the lowest price, or `None` when nobody answered

    Each supplier is an async function without parameters. You can use `await` at the top level of this editor. In a normal file you write `asyncio.run(main())`.
  starter: |
    import asyncio

    def supplier(price, delay):
        async def ask():
            await asyncio.sleep(delay)
            return price
        return ask

    async def cheapest(suppliers, timeout):
        prices = []
        for ask in suppliers:
            prices.append(await ask())
        return min(prices)

    print(await cheapest([supplier(120, 0.1), supplier(90, 0.1), supplier(50, 0.9)], timeout=0.3))
  checks: |
    import asyncio
    import time

    def make(price, delay=0.02):
        async def ask():
            await asyncio.sleep(delay)
            if price is None:
                raise ConnectionError("supplier is down")
            return price
        return ask

    async def check_lowest(ns):
        """It returns the lowest price"""
        assert await ns["cheapest"]([make(120), make(90)], 0.5) == 90

    async def check_together(ns):
        """Suppliers are asked at the same time"""
        start = time.perf_counter()
        await ns["cheapest"]([make(i, 0.3) for i in range(5)], 2)
        took = time.perf_counter() - start
        assert took < 1.0, f"five waits of 0.3 s took {took:.2f} s, so they ran one after another"

    async def check_timeout(ns):
        """A slow supplier is ignored and does not delay the answer"""
        start = time.perf_counter()
        got = await ns["cheapest"]([make(90), make(10, 2)], 0.2)
        took = time.perf_counter() - start
        assert got == 90, f"got {got}"
        assert took < 1.5, f"it waited {took:.2f} s"

    async def check_error(ns):
        """A supplier that fails does not break the others"""
        assert await ns["cheapest"]([make(None), make(90)], 0.5) == 90

    async def check_nobody(ns):
        """None when nobody answered"""
        assert await ns["cheapest"]([make(None)], 0.5) is None
        assert await ns["cheapest"]([], 0.5) is None
  hints:
    - Solve it for one supplier first. Write a small async function that returns a price, or `None` if it fails or takes too long.
    - "`await asyncio.wait_for(ask(), timeout)` raises `TimeoutError` when the time is over. `await asyncio.gather(*tasks)` waits for all of them together."
    - "`async def ask_safely(ask)` has a `try` with `wait_for` and returns `None` for `(TimeoutError, ConnectionError)`. Then gather `ask_safely(ask) for ask in suppliers`, remove the `None` values, and return `min(prices, default=None)`."
  solution: |
    import asyncio

    def supplier(price, delay):
        async def ask():
            await asyncio.sleep(delay)
            return price
        return ask

    async def cheapest(suppliers, timeout):
        async def ask_safely(ask):
            try:
                return await asyncio.wait_for(ask(), timeout)
            except (TimeoutError, ConnectionError):
                return None

        answers = await asyncio.gather(*(ask_safely(ask) for ask in suppliers))
        return min((price for price in answers if price is not None), default=None)

    print(await cheapest([supplier(120, 0.1), supplier(90, 0.1), supplier(50, 0.9)], timeout=0.3))
  solution_note: |
    We catch two errors that we expect from a network, not every `Exception`. A bug in our own code should stay visible. In a real service you would also log which supplier failed. Otherwise you might compare one price with itself for months.
ai:
  goal: Check a performance claim with a measurement.
  prompt: |
    I was told: "Change all your FastAPI routes to async def, it is faster."
    My routes use SQLAlchemy with a normal (synchronous) PostgreSQL driver.

    1. What exactly happens in FastAPI when a route is def, and when it is async def?
    2. What would happen to other requests if I follow the advice?
    3. Describe a small experiment, under 30 lines, that shows the difference.
    Separate what you know from what you assume about my setup.
  good: |
    It explains that FastAPI runs `def` routes in a thread pool and `async def` routes directly on the event loop. So a synchronous database call inside `async def` blocks every other request. The experiment uses `time.sleep` in both kinds of routes with several requests at once.
  verify:
    - I ran the experiment on my computer and wrote down the times.
    - The result fits the explanation.
    - I did not change a working route without a measured reason.
challenge:
  kind: ai-mistake
  title: Made async, made worse
  intro: |
    You asked to "make this endpoint async for better performance". In a test with one user it feels the same. With twenty users, even `/health` takes seconds.
  code: |
    import requests

    @app.get("/price/{tool_id}")
    async def read_price(tool_id: int):
        answer = requests.get(f"https://supplier.example/{tool_id}")
        return answer.json()

    @app.get("/health")
    async def health():
        return {"status": "ok"}
  question: |
    Why is `/health` slow, although it does almost nothing? Name two correct versions. There is also one more problem that has nothing to do with async.
  answer: |
    `requests.get` is a blocking call inside `async def`. While it waits for the supplier, the event loop stands still and nobody else is served.

    - Version 1: write `def read_price(...)`. FastAPI runs it in a thread and the loop stays free.
    - Version 2: keep `async def`, and use an async client such as `httpx.AsyncClient` with `await`.

    The other problem: there is **no timeout**. `requests` waits without limit by default. If the supplier hangs, your service hangs too.
checkpoint:
  questions:
    - prompt: What kind of work benefits from async?
      options:
        - Heavy calculations
        - Many tasks that spend most of their time waiting for the network
        - Any work at all
      answer: 1
      why: While one task waits, another can run. A calculation never waits, so it only blocks the loop.
    - prompt: Your route uses a synchronous database driver. Which is the safe choice in FastAPI?
      options: ["`def`", "`async def`", "It makes no difference"]
      answer: 0
      why: FastAPI runs a `def` route in a thread pool, so a blocking call holds one thread and not the whole server. This course website does the same.
  explain:
    prompt: |
      Use a comparison from daily life to explain the event loop. Then explain what a blocking call does to it, and when you would choose a simple `def`.
    rubric:
      - In my comparison, one person handles many waiting tasks
      - I explained that a blocking call stops all the others
      - I said when `def` is the better choice
    model: |
      One waiter serves ten tables. He takes an order, gives it to the kitchen, and goes to the next table while the food is cooking. That is the event loop. A blocking call is a waiter who stands in the kitchen and stares at the pan. All ten tables wait. With a synchronous driver I choose `def`, because FastAPI then uses a separate thread, like a second waiter for that table.
recap:
  - "`await` means: I am waiting, let others run."
  - One blocking call inside `async def` stops every request.
  - With synchronous libraries, use `def`. Choose async when the whole path supports it and you have a reason.
refs:
  - {title: "FastAPI: concurrency and async / await", url: "https://fastapi.tiangolo.com/async/"}
  - {title: "Python: asyncio tasks", url: "https://docs.python.org/3/library/asyncio-task.html"}
---
A backend service spends most of its time waiting: for the database, for another service, for a slow phone. **Async** code uses this waiting time to serve someone else.

```python
import asyncio

async def fetch(name, seconds):
    await asyncio.sleep(seconds)     # waiting, and others may run
    return name

results = await asyncio.gather(fetch("a", 1), fetch("b", 1))    # about 1 second, not 2
```

An **event loop** is one worker that switches between tasks. It can switch only at an `await`. Between two `await`s, your code has the loop for itself.

Compare three ways to handle the same three requests.

[[sim:event-loop]]

## What FastAPI does

| You write | FastAPI runs it | Good for |
| --- | --- | --- |
| `def` | in a **thread pool** | Normal, synchronous libraries. Most beginners' code |
| `async def` | directly on the event loop | Libraries that you can `await` |

The dangerous combination is `async def` with a **blocking call** inside: `time.sleep`, `requests.get`, a synchronous database driver, or a long calculation. The code works in every test with one user. It fails under load, and the symptom appears in *other* endpoints.

## A sensible default

Start with `def`. It is easy to reason about, and the thread pool handles a small service well. The pool has a limited number of threads, so very many slow requests at once will still have to wait. Move to async when you can name the problem it solves, such as hundreds of open connections that mostly wait.
