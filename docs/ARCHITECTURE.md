# Architecture and tradeoffs

```text
browser ──HTTPS──> Caddy ──> FastAPI (one process) ──> PostgreSQL ──> nightly dump ──> other place
   │                            │
   │                            ├─ /            web/ files
   │                            ├─ /content.json  course, built from content/ at startup
   │                            └─ /api/...     accounts, progress, health
   └─ worker: Python + FastAPI in WebAssembly, runs the exercises
```

## Three things kept apart

1. **Course content** lives in `content/`, in files. `app/content.py` validates it. A mistake stops the start with the name of the file.
2. **Learner state** lives in PostgreSQL. It refers to lessons by id only, without a foreign key. A lesson can be rewritten without a migration. If an id disappears, its old progress is simply not shown.
3. **Application code** knows neither lesson texts nor ids.

## How progress is stored

| Table | Content |
| --- | --- |
| `users` | email, name, Argon2id hash |
| `auth_sessions` | SHA-256 of the session token, expiry |
| `lesson_progress` | one row per user and lesson: code, answers, explanation, note, marks |
| `milestone_progress` | one row per user and milestone: criteria, evidence |

The browser sends only changed fields (`PATCH`). The server locks the row, so two devices that save different fields at once both succeed. For the same field, the last one wins. Unsent changes wait in the browser's storage and are sent again when the network returns.

**What "complete" means is decided by the server**: exercise passed, all answers right, an explanation of at least 80 characters, every rubric point ticked. The same rule exists in `web/js/completion.js` for use without an account. One file of cases tests both.

**Limit:** the exercise runs in the learner's browser, so "passed" is the browser's word. The correct quiz answers are also in `content.json`. That is fine for learning on your own. It is not an exam system.

## Decisions

**Learner code runs in the browser (Pyodide), not on the server.** Running strangers' code on a small VPS needs a serious sandbox. The cost: a first download of about 16 MB, no threads, no network, and a few missing modules. FastAPI's `def` routes are called directly instead of in a thread, so timing differs from a real server. A program that runs longer than 15 seconds is stopped.

**Plain JavaScript modules, no framework and no build step.** There are few pages, and one person maintains them. The cost: no component library, and a small helper (`web/js/dom.js`) to understand. A framework would pay off if the interface grew a lot.

**Server-side sessions, not JWT.** One service and one database. A session can be ended at once. The cost is one indexed query per request.

**PostgreSQL only, no SQLite mode for accounts.** The code uses `JSONB`, row locks and `ON CONFLICT`. Tests run on the real thing. Without a database, the site works in browser-only mode.

**Synchronous SQLAlchemy with `def` routes.** Easier to reason about, and enough for this size. Routes run in FastAPI's thread pool.

**One app process, rate limits in memory.** Sign-in: 10 attempts per account and 20 per address in 15 minutes. Registration: 5 per address per hour. Writes: 240 per user per minute. The counters reset at a restart. If you start several processes, move them to PostgreSQL or Redis first. Someone can also lock another person out for 15 minutes by guessing at their account. We accept that in exchange for protection against password guessing.

**No email.** So there is no "forgot password" link and no proof that an address is real. The owner resets a password with `python -m app.cli reset-password EMAIL`. Registration tells you if an email is already used. Add email before you open the site to people you do not know.

**A deployment has a short interruption**, usually some seconds, because one container is replaced.

## Security measures, and what they do not cover

In place: Argon2id, hashed session tokens, `HttpOnly`/`Secure`/`SameSite=Lax` cookies, `Origin` check for changes, every query limited to the signed-in user, unknown fields refused, size limits, a strict Content-Security-Policy without inline scripts, no input repeated in validation errors, no secrets in logs, a database role without admin rights, a container without root, capabilities or a writable file system, downloads checked against checksums.

Not covered: an independent security review, two-factor sign-in, alerts about attacks, protection against large denial-of-service attacks, and the state of your server and provider account. Check those yourself.
