---
id: prod-failure
title: Slow, broken and busy
minutes: 45
objective: Plan for dependencies that fail, using timeouts, careful retries, background work and caching.
terms: [Timeout, Retry, Backoff, Cache, Background job, Graceful degradation]
predict:
  prompt: |
    A supplier's API is overloaded. Each of your 100 clients tries 3 more times, at once, as soon as a request fails. How many requests does the overloaded supplier get?
  options:
    - "100"
    - "300"
    - Up to 400
  answer: 2
  why: |
    One first attempt and three more, for each client: up to four times the traffic, at the worst moment. Retries help with short problems and make overload worse. That is why we wait longer each time, add some randomness, and stop early.
exercise:
  title: Retry with care
  brief: |
    Write `with_retry(action, sleep, attempts=3)`:

    - call `action()` and return its result
    - on `TemporaryError`, wait and try again, at most `attempts` calls in total
    - wait 1 second before the second call, 2 before the third, 4 before the fourth: `sleep(1)`, `sleep(2)`, `sleep(4)`
    - after the last failure, raise the last error. Do **not** sleep after it
    - every other exception goes out immediately, without a retry

    `sleep` is passed in, so that tests do not have to wait.

    Then finish the class `Cache`. `get(key, load, now)` returns the stored value if it is younger than `ttl` seconds, and otherwise calls `load()` and stores the result. If `load()` raises `TemporaryError` and an old value exists, return the **old** value.
  starter: |
    class TemporaryError(Exception):
        pass

    def with_retry(action, sleep, attempts=3):
        while True:
            try:
                return action()
            except Exception:
                sleep(1)

    class Cache:
        def __init__(self, ttl):
            self.ttl = ttl
            self.data = {}              # key -> (saved_at, value)

        def get(self, key, load, now):
            if key not in self.data:
                self.data[key] = (now, load())
            return self.data[key][1]

    calls = []
    def flaky():
        calls.append("call")
        if len(calls) < 3:
            raise TemporaryError("busy")
        return "price list"

    print(with_retry(flaky, sleep=lambda s: print("wait", s)))
  checks: |
    class Stop(BaseException):
        pass

    def runner(ns, fail_times, error=None, **options):
        error = error or ns["TemporaryError"]("busy")
        log = {"calls": 0, "sleeps": []}
        def action():
            log["calls"] += 1
            if log["calls"] > 20:
                raise Stop("it never stops retrying")
            if log["calls"] <= fail_times:
                raise error
            return "done"
        try:
            log["result"] = ns["with_retry"](action, log["sleeps"].append, **options)
        except Stop as e:
            raise AssertionError(str(e))
        except Exception as e:
            log["error"] = e
        return log

    def check_success(ns):
        """Success at once means one call and no waiting"""
        log = runner(ns, 0)
        assert log.get("result") == "done" and log["sleeps"] == [], f"{log}"

    def check_backoff(ns):
        """The waiting time doubles: 1, 2, 4"""
        log = runner(ns, 3, attempts=4)
        assert log.get("result") == "done", f"{log}"
        assert log["sleeps"] == [1, 2, 4], f"it waited {log['sleeps']}"

    def check_gives_up(ns):
        """After 3 calls it raises the error, without a last wait"""
        log = runner(ns, 99)
        assert isinstance(log.get("error"), ns["TemporaryError"]), f"{log}"
        assert log["calls"] == 3, f"it made {log['calls']} calls"
        assert log["sleeps"] == [1, 2], f"it waited {log['sleeps']}"

    def check_other(ns):
        """Other errors are not retried"""
        log = runner(ns, 99, ValueError("bad input"))
        assert isinstance(log.get("error"), ValueError) and log["calls"] == 1, f"{log}"

    def check_cache(ns):
        """The cache keeps a value for ttl seconds and then loads again"""
        cache, loads = ns["Cache"](60), []
        def load():
            loads.append(1)
            return len(loads)
        got = [cache.get("a", load, now) for now in (0, 59, 60, 61)]
        assert got == [1, 1, 2, 2], f"values at 0, 59, 60 and 61 seconds: {got}"

    def check_stale(ns):
        """When loading fails, an old value is better than an error"""
        cache = ns["Cache"](60)
        cache.get("a", lambda: "old", 0)
        def broken():
            raise ns["TemporaryError"]("down")
        assert cache.get("a", broken, 100) == "old"
        try:
            cache.get("b", broken, 100)
        except ns["TemporaryError"]:
            return
        raise AssertionError("without an old value, the error must come out")
  hints:
    - "Use `for number in range(attempts)`. What is special about the last round?"
    - "`except TemporaryError: if number == attempts - 1: raise`, and otherwise `sleep(2 ** number)`. For the cache: the value is fresh when `now - saved_at < self.ttl`."
    - "Cache: `saved = self.data.get(key)`. If it is fresh, return it. Then `try: value = load()`, `except TemporaryError: if saved is None: raise`, otherwise `return saved[1]`. At the end, store and return the new value."
  solution: |
    class TemporaryError(Exception):
        pass

    def with_retry(action, sleep, attempts=3):
        for number in range(attempts):
            try:
                return action()
            except TemporaryError:
                if number == attempts - 1:
                    raise
                sleep(2 ** number)

    class Cache:
        def __init__(self, ttl):
            self.ttl = ttl
            self.data = {}              # key -> (saved_at, value)

        def get(self, key, load, now):
            saved = self.data.get(key)
            if saved is not None and now - saved[0] < self.ttl:
                return saved[1]
            try:
                value = load()
            except TemporaryError:
                if saved is None:
                    raise
                return saved[1]
            self.data[key] = (now, value)
            return value

    calls = []
    def flaky():
        calls.append("call")
        if len(calls) < 3:
            raise TemporaryError("busy")
        return "price list"

    print(with_retry(flaky, sleep=lambda s: print("wait", s)))
  solution_note: |
    Two things are missing for real use. Add a random part to each wait (*jitter*), so that a hundred clients do not come back in the same second. And retry only actions that are safe to repeat, such as GET, or a POST with an idempotency key. The cache also grows without limit, and it lives in one process.
ai:
  goal: Plan for failure, one arrow at a time.
  prompt: |
    My system: browser -> proxy -> FastAPI -> PostgreSQL, and FastAPI -> email provider.
    One small server. 80 users.

    For each arrow, describe three failures: no answer, slow answer, wrong answer.
    For each: what the user sees TODAY with no special handling, the simplest improvement,
    and how I can cause this failure on purpose in a test environment.
    Do not suggest new infrastructure.
  good: |
    The way to cause the failure is what makes the list useful: stop the database container, or point the email address to a port where nobody answers. If it suggests queues, service meshes or a second server, remind it of the 80 users.
  verify:
    - I caused at least three of the failures and wrote down what happened.
    - Every network call in my code has a timeout.
    - After the failure ended, the service recovered without a restart.
challenge:
  kind: ai-mistake
  title: The cache that mixes people up
  intro: The endpoint for "my loans" was slow. The assistant added a cache, and it became very fast.
  code: |
    cache = {}

    @app.get("/me/loans")
    def my_loans(user: CurrentUser, db: Db):
        if "loans" in cache:
            return cache["loans"]
        rows = load_loans(db, user.id)
        cache["loans"] = rows
        return rows
  question: |
    What does the second user see? Name two more problems. What should have been done before adding a cache?
  answer: |
    The second user sees the loans of the first one. The key `"loans"` does not contain the user. This is a data leak, and it passes every test that uses one user.

    Also: the entry never expires, so a new loan never appears until the restart. And with several processes, each has its own cache, so the answers change from one request to the next.

    Before caching, find out *why* it is slow. Here an index on `loans.member_id` would probably solve it without any of these risks. A cache is a copy, and a copy can be wrong.
checkpoint:
  questions:
    - prompt: Which call must have a timeout?
      options:
        - Only calls to external companies
        - Every call over a network, including the database
        - None, because the libraries handle it
      answer: 1
      why: Without a timeout, one silent partner can hold all your threads, one after another, until nothing works.
    - prompt: "Creating a report takes 40 seconds. What is a good design?"
      options:
        - Keep the request open and tell users to be patient
        - Answer 202 at once, do the work in a background job, and let the client ask for the result
        - Raise all timeouts to 60 seconds
      answer: 1
      why: Long requests break at proxies and mobile networks, and people press the button again.
  explain:
    prompt: |
      Your email provider does not answer for one hour. Describe what a member should experience when borrowing a tool during that time, and what your system does so that no confirmation is lost.
    rubric:
      - The loan itself still works
      - I mentioned a timeout
      - The email is stored and sent later, with a limited number of retries
      - Someone is informed if it continues
    model: |
      Borrowing works as always, because the email is not part of it. The service saves the loan and a row "send confirmation" in the same transaction. A background job reads these rows and tries to send, with a timeout of a few seconds. If it fails, it waits longer each time. After the hour, the emails go out. If rows are still waiting after several hours, I get an alert. The page says "you will receive a confirmation by email", and not "email sent".
recap:
  - Every network call gets a timeout.
  - Retry only what is safe to repeat, wait longer each time, and stop.
  - Measure before you cache, and put everything that changes the answer into the key.
deeper: |
  FastAPI has `BackgroundTasks`, which runs a function after the response was sent. It is fine for work that may be lost, because it lives in the memory of the process. When work must not be lost, store the job in the database first. For a small service, a table plus a loop in a second container is enough for a long time. `SELECT ... FOR UPDATE SKIP LOCKED` lets several workers share such a table.
refs:
  - {title: "FastAPI: background tasks", url: "https://fastapi.tiangolo.com/tutorial/background-tasks/"}
  - {title: "PostgreSQL: the locking clause (SKIP LOCKED)", url: "https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE"}
  - {title: "HTTPX: timeouts", url: "https://www.python-httpx.org/advanced/timeouts/"}
---
Everything your service depends on will fail one day: the network, the disk, the email provider, your own last deployment. Reliability does not mean that nothing breaks. It means that a small problem stays small.

## Timeouts

A dead service refuses quickly. A **slow** service is worse, because it takes your threads with it while they wait. So every call over the network gets a limit:

```python
httpx.get(url, timeout=3.0)
create_engine(url, connect_args={"connect_timeout": 5})
```

How long? Longer than the normal slow case, and shorter than the patience of your user.

## Retries

A **retry** helps with short problems. Follow three rules:

1. Retry only temporary errors. A 422 will be a 422 again.
2. Wait longer each time (**backoff**), with some randomness.
3. Retry only what is safe to repeat. Remember idempotency.

## Do less when something is broken

If prices cannot be loaded, show the tools without prices. If the search is down, the list still works. This is **graceful degradation**: decide which parts are essential, and let the others fail quietly and visibly.

## Work that can wait

Emails, reports and image processing do not belong in the request. Answer first, and let a **background job** do the rest. If the job must not be lost, store it in the database before you answer.

## Performance, in this order

1. **Measure.** Find the slow request in your logs.
2. Look at the database. Is an index missing? Does a list of 50 loans run 51 queries? This is the "N+1" problem, and it is very common with an ORM.
3. Return less data. Use pages.
4. Only then, **cache**: keep a copy of a result for a short time. Decide how old it may be, and what belongs in the key.
