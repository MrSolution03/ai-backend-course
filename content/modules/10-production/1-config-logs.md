---
id: prod-observe
title: Configuration, logs and health
minutes: 45
objective: Move settings out of the code, write logs that answer questions, and build honest health checks.
terms: [Environment variable, Structured logging, Health check, Observability, Request ID]
predict:
  prompt: What does this print?
  code: |
    settings = {"DEBUG": "False"}      # environment variables are always text

    if settings["DEBUG"]:
        print("debug is on")
    else:
        print("debug is off")
  options: ["debug is off", "debug is on", "An error"]
  answer: 1
  verify: true
  why: |
    `"False"` is a text that is not empty, so Python treats it as true. This exact mistake has turned on debug pages in production. Convert and check settings once, at startup.
exercise:
  title: Settings that refuse to start
  brief: |
    Write `load_settings(env)`. It receives a dictionary of text values, like `os.environ`, and returns a dictionary with:

    - `debug`: a real boolean. Accept `true`/`false` in any letter case. Default `False`. Anything else is an error
    - `port`: an integer from 1 to 65535. Default 8000
    - `database_url`: required

    Collect **all** problems and raise **one** `ValueError` that names each bad setting. The message must **not** contain the value of `DATABASE_URL`, because it holds a password.

    Then write `log_line(event, **fields)` that returns one line of JSON with `event` and the fields, and replaces the values of `password`, `token` and `cookie` with `"[hidden]"`.
  starter: |
    import json

    def load_settings(env):
        return {
            "debug": bool(env.get("DEBUG", "")),
            "port": int(env.get("PORT", 8000)),
            "database_url": env["DATABASE_URL"],
        }

    def log_line(event, **fields):
        return f"{event}: {fields}"

    print(load_settings({"DEBUG": "False", "DATABASE_URL": "postgresql://app:pw@db/app"}))
    print(log_line("login failed", email="a@b.c", password="hunter2"))
  checks: |
    import json
    URL = "postgresql://app:s3cret@db/app"

    def errors(ns, env):
        try:
            got = ns["load_settings"](env)
        except ValueError as e:
            return str(e)
        raise AssertionError(f"accepted: {got}")

    def check_debug(ns):
        """DEBUG is a real boolean"""
        f = ns["load_settings"]
        assert f({"DATABASE_URL": URL, "DEBUG": "False"})["debug"] is False
        assert f({"DATABASE_URL": URL, "DEBUG": "TRUE"})["debug"] is True
        assert f({"DATABASE_URL": URL})["debug"] is False, "the default should be False"

    def check_port(ns):
        """PORT is an integer with a default"""
        f = ns["load_settings"]
        assert f({"DATABASE_URL": URL})["port"] == 8000
        assert f({"DATABASE_URL": URL, "PORT": "9000"})["port"] == 9000

    def check_all_errors(ns):
        """One error names all bad settings"""
        message = errors(ns, {"DEBUG": "maybe", "PORT": "70000"})
        for name in ("DEBUG", "PORT", "DATABASE_URL"):
            assert name in message, f"{name} is not mentioned in: {message}"

    def check_no_secret(ns):
        """The error does not contain the database password"""
        message = errors(ns, {"DATABASE_URL": URL, "PORT": "abc"})
        assert "PORT" in message and "s3cret" not in message, message

    def check_log(ns):
        """Logs are one line of JSON and hide secrets"""
        line = ns["log_line"]("login failed", email="a@b.c", password="hunter2", token="t1", ms=12)
        data = json.loads(line)
        assert "\n" not in line
        assert data["event"] == "login failed" and data["ms"] == 12, f"got {data}"
        assert data["password"] == data["token"] == "[hidden]", f"got {data}"

    def check_log_injection(ns):
        """A line break in a value cannot create a fake log line"""
        line = ns["log_line"]("search", text="x\n{\"event\": \"admin login\"}")
        assert len(line.splitlines()) == 1, "the value created a second line"
  hints:
    - Start with an empty list `problems`. Each check adds a text to it. At the end, raise one error if the list is not empty.
    - "For debug, use a dictionary: `{\"true\": True, \"false\": False}.get(text.lower())`. It gives `None` for anything else. For the port, put `int(...)` in a `try`."
    - "`raise ValueError(\"; \".join(problems))`. For the log: `safe = {k: \"[hidden]\" if k in SECRET else v for k, v in fields.items()}` and `json.dumps({\"event\": event, **safe})`. JSON writes a line break as `\\n` inside the text."
  solution: |
    import json

    def load_settings(env):
        problems = []

        debug = {"true": True, "false": False}.get(env.get("DEBUG", "false").lower())
        if debug is None:
            problems.append("DEBUG must be true or false")

        try:
            port = int(env.get("PORT", "8000"))
        except ValueError:
            port = 0
        if not 1 <= port <= 65535:
            problems.append("PORT must be a number from 1 to 65535")

        database_url = env.get("DATABASE_URL", "")
        if not database_url:
            problems.append("DATABASE_URL is missing")

        if problems:
            raise ValueError("; ".join(problems))
        return {"debug": debug, "port": port, "database_url": database_url}

    SECRET = {"password", "token", "cookie"}

    def log_line(event, **fields):
        safe = {name: "[hidden]" if name in SECRET else value for name, value in fields.items()}
        return json.dumps({"event": event, **safe})

    print(load_settings({"DEBUG": "False", "DATABASE_URL": "postgresql://app:pw@db/app"}))
    print(log_line("login failed", email="a@b.c", password="hunter2"))
  solution_note: |
    In a FastAPI project, `pydantic-settings` does the first half for you. The service should stop at startup when a setting is wrong. A service that starts with a bad setting fails later, at a worse moment. The example still logs an email address. Is that necessary? Often an internal user id is enough.
ai:
  goal: Check if your logs can answer real questions.
  prompt: |
    Here are twenty log lines from my API during a problem: [paste them, with invented emails and ids]
    What I know: some users said that "saving was slow" at about 14:00.

    1. What can you conclude from these lines? Quote the line for each conclusion.
    2. What can you NOT conclude?
    3. Which one field, added to each line, would have helped most?
  good: |
    Each conclusion points to a line. The list of things that cannot be known is the useful part. If it tells a complete story about the cause, look for the line that proves it. Stories are easy to write, and logs often show only that two things happened near each other.
  verify:
    - I checked each quoted line in the original log.
    - No real personal data was in the paste.
    - I added the missing field and saw it in a new log line.
challenge:
  kind: debug
  title: The health check that made it worse
  intro: |
    The platform restarts a container when `/health` fails. One evening the database was slow for two minutes. After that, all three containers restarted again and again for half an hour.
  code: |
    @app.get("/health")
    def health(db = Depends(get_session)):
        db.execute(text("SELECT count(*) FROM loans"))
        return {"status": "ok"}
  question: |
    How did a slow database become an outage of the app? How would you divide this check?
  answer: |
    The platform asked "is the process alive?" and the answer depended on the database. It restarted healthy containers. After each restart they opened new connections and made the slow database slower. Also, `count(*)` reads the whole table at every check.

    Use two checks. **Live**: the process answers, without any dependency. Only this one may cause a restart. **Ready**: the app can do its work, with a cheap query and a short timeout. If it fails, do not send traffic and alert a person, but do not restart.
checkpoint:
  questions:
    - prompt: Where does the production database password belong?
      options:
        - In the code, because the repository is private
        - In the environment or a secret store, given to the app when it starts
        - In the README, so that nobody loses it
      answer: 1
      why: Private repositories are copied, shared and sometimes made public. A value outside the code can also be changed without a new version.
    - prompt: What is a request id good for?
      options:
        - It makes requests faster
        - It connects all log lines of one request, and the user can send it to you with a problem
        - It identifies the user
      answer: 1
      why: "\"It failed at about two\" becomes one search. This site adds an `X-Request-ID` header to every response."
  explain:
    prompt: |
      A user writes: "It did not work this morning." Explain which information your logs need so that you can find out what happened, and what you must never log.
    rubric:
      - I named time, path, status, duration and a request id
      - I named an internal user id, and not personal data
      - I named things that must not be in logs
    model: |
      I need one line per request with the time, method, path, status, duration, a request id, and the internal id of the user. Then I can search this morning's requests of that user and find the one with status 500. With the same request id I find the error and its traceback. I never log passwords, cookies, tokens or the full request body. Logs are copied to many places and read by many people, so personal data should not be there.
recap:
  - Settings come from the environment, are checked at startup, and stop the service when they are wrong.
  - One JSON line per event, with a request id and without secrets.
  - "\"Live\" and \"ready\" are two different questions."
refs:
  - {title: "FastAPI: settings and environment variables", url: "https://fastapi.tiangolo.com/advanced/settings/"}
  - {title: "Python: logging how-to", url: "https://docs.python.org/3/howto/logging.html"}
  - {title: "OWASP: logging cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html"}
---
On your computer, you watch the program. In production nobody does. This module is about a service that can explain itself while you are asleep.

## Configuration

The same code runs on your computer, in the tests and in production. What changes is the **configuration**: the database address, the domain, the secrets. Pass it in through **environment variables**.

```python
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str            # required: without it the app refuses to start
    debug: bool = False          # safe by default
    session_days: int = 30
```

For development, keep the values in a file named `.env` that Git ignores. Commit a file `.env.example` with the names and harmless values, so that the next person knows what is needed.

## Logs that answer questions

```text
something went wrong!!
```

```json
{"time": "2026-03-10T14:02:11Z", "level": "ERROR", "request_id": "7f3a", "path": "/loans", "status": 500, "duration_ms": 5012}
```

The second line is **structured logging**. A computer can filter it: all errors, all requests slower than a second, everything that belongs to request `7f3a`. Write to standard output and let the platform collect it.

Use levels with meaning. `INFO` is for normal events, `WARNING` for something unusual that was handled, `ERROR` for something a person should look at. If `ERROR` appears a hundred times a day and nobody reacts, it is not an error.

## Observability in a small system

**Observability** means that you can understand the inside of the system from the outside. For a small service, four numbers go a long way: requests per minute, the share of errors, the response time of the slowest 5%, and free disk space. Add one check from *outside* your server that opens the site every few minutes and writes to you when it fails. If the whole server is down, nothing inside it can tell you.

## Health checks

- **Live**: "the process is running." No database, no network.
- **Ready**: "I can do my job." A quick query with a short timeout.
