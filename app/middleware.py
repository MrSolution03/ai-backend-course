"""Request id, request log, size limit, cross-site check and security headers."""

import logging
import re
import time
import uuid
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger("course.request")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")

# 'wasm-unsafe-eval' lets the in-browser Python runtime start. Inline scripts stay blocked.
CSP = (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; "
    "object-src 'none'"
)


class RequestMiddleware:
    def __init__(self, app: ASGIApp, max_body_bytes: int, production: bool) -> None:
        self.app = app
        self.max_body = max_body_bytes
        self.production = production

    def _refusal(self, scope: Scope, headers: Headers) -> tuple[int, str] | None:
        if scope["method"] in SAFE_METHODS:
            return None
        origin = headers.get("origin")
        if origin and urlsplit(origin).netloc != headers.get("host"):
            return 403, "This request came from another site."
        length = headers.get("content-length", "0" if "transfer-encoding" not in headers else "")
        if not length.isdigit():
            return 411, "Send a Content-Length header."
        if int(length) > self.max_body:
            return 413, "The request is too large."
        return None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        given = headers.get("x-request-id", "")
        request_id = given if REQUEST_ID.fullmatch(given) else uuid.uuid4().hex
        started = time.perf_counter()
        status = 500

        async def send_with_headers(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                out = MutableHeaders(scope=message)
                out["X-Request-ID"] = request_id
                out["X-Content-Type-Options"] = "nosniff"
                out["Referrer-Policy"] = "same-origin"
                if not scope["path"].startswith("/docs"):
                    out["Content-Security-Policy"] = CSP
                if self.production:
                    out["Strict-Transport-Security"] = "max-age=31536000"
                if scope["path"].startswith("/api/"):
                    out["Cache-Control"] = "no-store"
            await send(message)

        try:
            refusal = self._refusal(scope, headers)
            if refusal:
                code, detail = refusal
                response = JSONResponse(
                    {"detail": detail, "request_id": request_id}, status_code=code
                )
                await response(scope, receive, send_with_headers)
            else:
                scope.setdefault("state", {})["request_id"] = request_id
                await self.app(scope, receive, send_with_headers)
        finally:
            level = logging.DEBUG if scope["path"].startswith("/api/health") else logging.INFO
            log.log(
                level,
                "request",
                extra={
                    "request_id": request_id,
                    "method": scope["method"],
                    "path": scope["path"],  # no query string, body, email or cookie in logs
                    "status": status,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
