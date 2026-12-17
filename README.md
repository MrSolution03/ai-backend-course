# AI-Assisted Backend Engineering with Python and FastAPI

An interactive course website: 12 modules, 31 lessons, a capstone in 8 milestones. The learner does the thinking. ChatGPT and Codex are tools to question, not answer machines.

- Every lesson has an explanation, a prediction, a coding task with automatic checks, three levels of hints, an AI workflow, a "find the problem" challenge, a checkpoint and a recap.
- Python, SQLite and **real FastAPI** run inside the learner's browser (WebAssembly). The server never runs learner code.
- Progress is kept in an account, in PostgreSQL. Without a database, it is kept in the browser.

## Run it

You need Python 3.12 or newer.

### Quick look, without accounts

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
python scripts/fetch_runtime.py        # once: 16 MB for the exercises and the fonts
uvicorn app.main:create_app --factory --reload
```

Open <http://127.0.0.1:8000>. Progress stays in this browser. "Show sample progress" on the start page fills in example data.

### Complete, with accounts

You need Docker with Compose.

```bash
cp .env.example .env                   # then set the two passwords in it
docker compose up --build
docker compose exec app python -m app.cli seed-demo     # optional demo account
```

The demo account is `demo@example.com` with the password `demo-learner-password`. It is public, so the command refuses to run in production. Remove the account with `remove-demo`.

### Static copy, for GitHub Pages

```bash
python scripts/build_static.py         # writes dist-static/
```

Any web host can serve this folder. There are no accounts, and progress stays in each visitor's browser.

## Check it

```bash
createdb course_test                   # any PostgreSQL; the name must end in _test
export TEST_DATABASE_URL=postgresql+psycopg://USER:PASSWORD@localhost:5432/course_test
pytest                                 # API, access, migrations, and all 31 exercises
node --test tests/completion.test.mjs  # the browser and the server agree on "complete"
ruff check . && ruff format --check .
python tests/browser/check_site.py http://localhost:8000     # needs Playwright
```

The tests delete everything in the test database. Run the browser check after you change an exercise: the Python in the browser lacks a few modules that your own Python has.

## Where things are

| Folder | Content |
| --- | --- |
| `content/` | The course: one Markdown file per lesson, plus capstone, prompts, glossary. No program code |
| `app/` | FastAPI: accounts, progress, health, and the loader that checks the content |
| `web/` | The website: plain JavaScript modules and one stylesheet, no build step |
| `web/runtime/` | The Python harness that runs and checks exercises in the browser |
| `migrations/` | Database changes (Alembic) |
| `scripts/` | Backup, restore, deployment, downloads |
| `deploy/` | Caddy and database setup |

## More

- [Architecture and tradeoffs](docs/ARCHITECTURE.md)
- [Deploy to a VPS](docs/DEPLOYMENT.md)
- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Runbook for problems](docs/RUNBOOK.md)
- [Write or change lessons](docs/CONTENT_GUIDE.md)
