# Stage 1: download the browser files, each compared with a checksum.
FROM python:3.13-slim AS browser
WORKDIR /src
COPY scripts/fetch_runtime.py scripts/browser-requirements.lock scripts/
RUN python scripts/fetch_runtime.py

# Stage 2: the app.
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv
COPY requirements.lock .
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
COPY content ./content
COPY web ./web
COPY --from=browser /src/web/vendor ./web/vendor
RUN useradd --system --uid 10001 --no-create-home course
USER course
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/api/health/ready', timeout=4)"]
# One process on purpose: the rate limiter counts in memory. See docs/ARCHITECTURE.md.
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
