"""Runs learner code and its checks. Used by the browser worker and by tests/test_content.py.

This is a teaching harness, not a security boundary. In the browser, the boundary is the
browser's own sandbox (WebAssembly in a worker).
"""

import ast
import contextlib
import inspect
import io
import json
import linecache
import sys
import traceback
from urllib.parse import urlsplit

FILE = "main.py"


class Response:
    def __init__(self, status_code, headers, content):
        self.status_code = status_code
        self.headers = headers
        self.content = content

    @property
    def text(self):
        return self.content.decode("utf-8", "replace")

    def json(self):
        return json.loads(self.content)

    def __repr__(self):
        return f"{self.status_code} {self.text}"


async def send(app, method, url, json_body=None, headers=None):
    """Call an ASGI app directly, with no network. Returns a Response."""
    parts = urlsplit(url)
    body = b"" if json_body is None else json.dumps(json_body).encode()
    raw_headers = [(b"host", b"testserver"), (b"content-length", str(len(body)).encode())]
    if json_body is not None:
        raw_headers.append((b"content-type", b"application/json"))
    raw_headers += [(k.lower().encode(), str(v).encode()) for k, v in (headers or {}).items()]
    messages = []
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def collect(message):
        messages.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "method": method.upper(), "path": parts.path, "raw_path": parts.path.encode(),
        "query_string": parts.query.encode(), "headers": raw_headers, "scheme": "http",
        "server": ("testserver", 80), "client": ("127.0.0.1", 50000), "root_path": "",
    }  # fmt: skip
    try:
        await app(scope, receive, collect)
    except Exception:
        # Starlette re-raises after sending a 500, so a server logs it. Show it, keep the 500.
        print(clean_traceback(), file=sys.stderr)
        if not messages:
            raise
    start = next(m for m in messages if m["type"] == "http.response.start")
    content = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
    out = {k.decode().lower(): v.decode() for k, v in start["headers"]}
    return Response(start["status"], out, content)


async def call(app, method, url, json=None, headers=None):
    """Course helper: send a request to your app, print the exchange, return the response."""
    response = await send(app, method, url, json, headers)
    print(f"{method.upper()} {url}  ->  {response!r}")
    return response


def use_direct_calls_instead_of_threads():
    """FastAPI runs plain `def` endpoints in a thread pool. Browsers give Python no threads,
    so here they run directly. Results are the same; timing is not."""
    import anyio.to_thread

    async def run_sync(func, *args, **_options):
        return func(*args)

    anyio.to_thread.run_sync = run_sync


def clean_traceback():
    """The traceback with the course's own frames removed."""
    kind, error, tb = sys.exc_info()
    frames = [f for f in traceback.extract_tb(tb) if f.filename == FILE]
    lines = ["Traceback (most recent call last):\n"] if frames else []
    lines += traceback.format_list(frames)
    lines += traceback.format_exception_only(kind, error)
    return "".join(lines).rstrip()


def _no_input(_prompt=""):
    raise RuntimeError("input() is not available here. Put the value in a variable instead.")


async def execute(source):
    linecache.cache[FILE] = (len(source), None, source.splitlines(keepends=True), FILE)
    namespace = {"__name__": "__main__", "call": call, "input": _no_input}
    code = compile(source, FILE, "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
    result = eval(code, namespace)  # noqa: S307 - running the learner's code is the point
    if inspect.isawaitable(result):
        await result
    return namespace


async def run(source):
    """Run once; output goes to stdout. Returns True if it finished without an error."""
    try:
        await execute(source)
        return True
    except BaseException:
        print(clean_traceback(), file=sys.stderr)
        return False


async def check(source, checks):
    """Run every check_* function against a fresh copy of the learner's module.

    Fresh each time, so one check cannot leave state behind that makes the next one pass."""
    checks_ns = {"send": send}
    exec(compile(checks, "checks.py", "exec"), checks_ns)
    results = []
    for name, function in list(checks_ns.items()):
        if not name.startswith("check_"):
            continue
        result = {"name": inspect.getdoc(function) or name, "ok": True, "message": ""}
        printed = io.StringIO()
        try:
            with contextlib.redirect_stdout(printed), contextlib.redirect_stderr(io.StringIO()):
                namespace = await execute(source)
                checks_ns["output"] = printed.getvalue()
                outcome = function(namespace)
                if inspect.isawaitable(outcome):
                    await outcome
        except KeyError as exc:
            missing = exc.args[0] if exc.args else ""
            known = "namespace" in locals() and missing not in namespace
            result |= {
                "ok": False,
                "message": f"`{missing}` was not found." if known else repr(exc),
            }
        except AssertionError as exc:
            result |= {"ok": False, "message": str(exc) or "This is not true yet."}
        except BaseException:
            result |= {"ok": False, "message": clean_traceback()}
        results.append(result)
    return results
