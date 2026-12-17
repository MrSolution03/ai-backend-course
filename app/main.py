"""Application factory: wires settings, content, routes and the static site together."""

import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.config import get_settings
from app.content import bundle_json, load_course
from app.db import get_engine
from app.logging_setup import configure_logging
from app.middleware import RequestMiddleware
from app.routers import auth, progress
from app.schemas import ConfigOut

log = logging.getLogger("course.app")


def _error(request: Request, status: int, detail: str, **extra: object) -> JSONResponse:
    """Every error has the same shape, with the id that finds it in the logs."""
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse({"detail": detail, "request_id": request_id, **extra}, status_code=status)


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="AI-Assisted Backend Engineering: progress API",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
    )

    course = load_course(settings.content_dir)
    app.state.lessons = {le["id"]: le for m in course["modules"] for le in m["lessons"]}
    app.state.milestones = {m["id"]: m for m in course["capstone"]["milestones"]}
    bundle, etag = bundle_json(course)

    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(
        RequestMiddleware,
        max_body_bytes=settings.max_body_bytes,
        production=settings.is_production,
    )
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.host_list)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        response = _error(request, exc.status_code, str(exc.detail))
        response.headers.update(exc.headers or {})
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        # Field names and messages only. FastAPI's default also echoes the input,
        # which here could be a password.
        fields = [
            {"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]}
            for e in exc.errors()
        ]
        return _error(request, 422, "Some fields are not valid.", fields=fields)

    @app.exception_handler(OperationalError)
    async def database_down(request: Request, exc: OperationalError) -> JSONResponse:
        log.error("database unavailable", extra={"path": request.url.path})
        return _error(request, 503, "The database is not reachable. Try again shortly.")

    @app.get("/api/health/live", tags=["health"])
    def live() -> dict[str, str]:
        """The process answers. Says nothing about the database."""
        return {"status": "ok"}

    @app.get("/api/health/ready", tags=["health"])
    def ready() -> dict[str, str]:
        """The app can do its job, including reaching the database when one is configured."""
        if settings.accounts_enabled:
            try:
                with get_engine().connect() as connection:
                    connection.execute(text("SELECT 1 FROM users LIMIT 1"))
            except Exception as exc:
                log.error("readiness check failed: %s", type(exc).__name__)
                raise HTTPException(503, "The database is not ready.") from None
        return {"status": "ok"}

    @app.get("/api/config", tags=["site"])
    def config(request: Request) -> ConfigOut:
        return ConfigOut(
            accounts=settings.accounts_enabled,
            registration=settings.accounts_enabled and settings.allow_registration,
            has_session=auth.COOKIE in request.cookies,
        )

    @app.get("/content.json", include_in_schema=False)
    def content(request: Request) -> Response:
        headers = {"ETag": etag, "Cache-Control": "no-cache"}
        if request.headers.get("if-none-match") == etag:
            return Response(status_code=304, headers=headers)
        return Response(bundle, media_type="application/json", headers=headers)

    app.include_router(auth.router)
    app.include_router(progress.router)
    app.mount("/", StaticFiles(directory=settings.web_dir, html=True), name="web")
    return app
