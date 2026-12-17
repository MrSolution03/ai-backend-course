---
id: sql-migrations
title: Change the schema without losing data
minutes: 45
objective: Evolve a live schema with ordered migrations, and split a risky change into safe steps.
terms: [Migration, Alembic, ORM, Backfill]
predict:
  prompt: |
    The table `members` has 80 rows. You run `ALTER TABLE members ADD COLUMN phone TEXT NOT NULL`. What happens in PostgreSQL?
  options:
    - The column is added, and the old rows get an empty text
    - It fails, because the 80 existing rows would have no value
    - The old rows are deleted
  answer: 1
  why: |
    PostgreSQL would have to put NULL in the old rows, and the rule forbids it. On your own empty database the same command works. That is why migrations should be tested with data in the tables.
exercise:
  title: A tiny migration runner
  brief: |
    Tools such as Alembic remember which changes a database already has. Build the core of it. `migrate(db, migrations)` receives a list of `(version, sql)` in order.

    - the table `schema_version` stores the versions that were applied
    - run only migrations that were not applied yet, in order
    - run each migration **and** its record in one transaction. If one fails, undo it, stop and let the error out. The earlier ones stay
    - return the list of versions applied now
  starter: |
    import sqlite3

    MIGRATIONS = [
        (1, "CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL)"),
        (2, "ALTER TABLE members ADD COLUMN phone TEXT"),
    ]

    def connect():
        return sqlite3.connect(":memory:", isolation_level=None)

    def migrate(db, migrations):
        db.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)")
        applied = []
        for version, sql in migrations:
            db.execute(sql)
            applied.append(version)
        return applied

    db = connect()
    print(migrate(db, MIGRATIONS))
    print(migrate(db, MIGRATIONS))      # should print []
  checks: |
    ONE = (1, "CREATE TABLE a (id INTEGER PRIMARY KEY)")
    TWO = (2, "ALTER TABLE a ADD COLUMN x TEXT")
    BAD = (3, "ALTER TABLE missing ADD COLUMN y TEXT")
    FOUR = (4, "CREATE TABLE d (id INTEGER)")

    def versions(db):
        return [v for (v,) in db.execute("SELECT version FROM schema_version ORDER BY version")]

    def check_first(ns):
        """All migrations run on an empty database and are recorded"""
        db = ns["connect"]()
        assert ns["migrate"](db, [ONE, TWO]) == [1, 2]
        assert versions(db) == [1, 2], f"recorded: {versions(db)}"

    def check_again(ns):
        """Running again does nothing"""
        db = ns["connect"]()
        ns["migrate"](db, [ONE, TWO])
        got = ns["migrate"](db, [ONE, TWO])
        assert got == [], f"the second run applied {got}"

    def check_only_new(ns):
        """Only the new migration runs"""
        db = ns["connect"]()
        ns["migrate"](db, [ONE])
        assert ns["migrate"](db, [ONE, TWO]) == [2]

    def check_failure(ns):
        """A failing migration raises, stops, and is not recorded"""
        db = ns["connect"]()
        try:
            ns["migrate"](db, [ONE, BAD, FOUR])
        except Exception:
            pass
        else:
            raise AssertionError("the error was hidden")
        assert versions(db) == [1], f"recorded: {versions(db)}"
        assert not db.in_transaction, "a transaction was left open"
        tables = [n for (n,) in db.execute("SELECT name FROM sqlite_master")]
        assert "d" not in tables, "it continued after the failure"
  hints:
    - Read the versions that are already in the table before the loop. Which collection is good for "is it in there?"
    - "`done = {v for (v,) in db.execute(\"SELECT version FROM schema_version\")}`, then `if version in done: continue`."
    - "For each new one: `BEGIN`, run the SQL, `INSERT INTO schema_version VALUES (?)`, `COMMIT`. In `except`: `ROLLBACK` and `raise`. It is the same frame as in the last lesson."
  solution: |
    import sqlite3

    MIGRATIONS = [
        (1, "CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL)"),
        (2, "ALTER TABLE members ADD COLUMN phone TEXT"),
    ]

    def connect():
        return sqlite3.connect(":memory:", isolation_level=None)

    def migrate(db, migrations):
        db.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)")
        done = {version for (version,) in db.execute("SELECT version FROM schema_version")}
        applied = []
        for version, sql in migrations:
            if version in done:
                continue
            db.execute("BEGIN")
            try:
                db.execute(sql)
                db.execute("INSERT INTO schema_version VALUES (?)", (version,))
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise
            applied.append(version)
        return applied

    db = connect()
    print(migrate(db, MIGRATIONS))
    print(migrate(db, MIGRATIONS))
  solution_note: |
    It works because PostgreSQL and SQLite can roll back schema changes. Some databases cannot. Alembic adds much more: downgrade steps, branches, and a comparison between your models and the database. But the idea is these twenty lines.
local: |
  Use Alembic in your project. In this course site's own source code, the folder `migrations/` is a working example.

  ```bash
  pip install sqlalchemy alembic "psycopg[binary]"
  alembic init migrations
  ```

  1. In `migrations/env.py`, read the database address from an environment variable and set `target_metadata` to your models.
  2. `alembic revision --autogenerate -m "create tools and loans"`
  3. **Read the new file.** Autogenerate does not notice everything. A renamed column, for example, looks like "drop one, add another", and that deletes data.
  4. `alembic upgrade head`, then `alembic downgrade -1`, then upgrade again.
ai:
  goal: Plan a risky change in safe steps.
  prompt: |
    PostgreSQL table members (id, name) with real data. The API runs while I deploy.
    I want to split name into first_name and last_name.

    Do not write SQL yet. Give me a plan in separate deployments, so that the old version and
    the new version of the app can both run at every step.
    For each step: what changes, how I check it, how I go back.
    Which data will NOT split cleanly, and who should decide about it?
  good: |
    It follows "add, fill, switch, remove": new optional columns, write to both, fill old rows, read from the new ones, and remove the old column much later. It should say that names such as "Maria da Silva" have no correct automatic split. Perhaps the honest answer is to keep one `name` field.
  verify:
    - At each step, the old app version still works.
    - I tested the steps on a copy with realistic data.
    - I have a fresh backup, and I have restored it once.
challenge:
  kind: ai-mistake
  title: The rename that deletes
  intro: |
    You renamed the column `name` to `full_name` in your model and ran autogenerate. You asked an assistant whether the migration was fine. "Looks good!"
  code: |
    def upgrade():
        op.add_column("members", sa.Column("full_name", sa.Text(), nullable=True))
        op.drop_column("members", "name")

    def downgrade():
        op.add_column("members", sa.Column("name", sa.Text(), nullable=True))
        op.drop_column("members", "full_name")
  question: |
    What happens to the 80 names? Does `downgrade` bring them back? Write the correct upgrade.
  answer: |
    All 80 names are deleted. The new column is empty, and the migration reports success. `downgrade` creates an empty `name` column. It restores the *shape*, never the data.

    ```python
    def upgrade():
        op.alter_column("members", "name", new_column_name="full_name")
    ```

    Also think about the app. The old version still asks for `name` during the deployment. For a service that must not stop, use the steps "add, fill, switch, remove".

    Read every migration as if it could delete something, because some can.
checkpoint:
  questions:
    - prompt: A migration has already run in production. You find a mistake in it. What do you do?
      options:
        - Edit the file and deploy again
        - Write a new migration that corrects it
        - Change the production table by hand
      answer: 1
      why: Databases that already applied the old file will not run it again. Editing it means that two databases with the same version have different schemas.
    - prompt: What does an ORM such as SQLAlchemy do?
      options:
        - It makes knowledge of SQL unnecessary
        - It maps tables to Python classes and creates the SQL for you
        - It replaces the database
      answer: 1
      why: You still need to understand the SQL, because slow or wrong queries are still yours.
  explain:
    prompt: |
      You must add a required `phone` column to a table with real data, while the API keeps running. Describe your steps in order and say why the order matters.
    rubric:
      - I first added the column as optional
      - I filled the old rows, or decided what to do with unknown values, before making it required
      - I considered the app version that is running during the change
      - I mentioned a backup or a test on a copy
    model: |
      First I test on a copy and take a backup. Step one: add `phone` as optional, so the running app is not affected. Step two: deploy the app version that asks for a phone number for new members. Step three: collect the missing numbers, which takes time because only the members know them. Only when no NULL is left, add `NOT NULL`. If I began with `NOT NULL`, the migration would fail on the existing rows.
recap:
  - Schema changes are code. They are ordered, reviewed and recorded.
  - Autogenerated migrations are proposals. Read them for deleted columns.
  - Add, fill, switch, remove. One step per deployment.
refs:
  - {title: "Alembic tutorial", url: "https://alembic.sqlalchemy.org/en/latest/tutorial.html"}
  - {title: "What autogenerate detects, and what it does not", url: "https://alembic.sqlalchemy.org/en/latest/autogenerate.html#what-does-autogenerate-detect-and-what-does-it-not-detect"}
  - {title: "SQLAlchemy: ORM quick start", url: "https://docs.sqlalchemy.org/en/20/orm/quickstart.html"}
---
Your schema will change. If you change it by hand, soon nobody knows which database has which changes: yours, the test one, or production. A **migration** is a small file with one change, kept in Git next to the code that needs it. The database remembers which ones it already has.

```text
migrations/versions/
  0001_create_tools_and_loans.py
  0002_add_member_phone.py
```

**Alembic** is the usual tool in Python projects. It works with **SQLAlchemy**, a library that can map tables to classes. Such a library is called an **ORM**:

```python
class Tool(Base):
    __tablename__ = "tools"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
```

## Safe and dangerous changes

| Change | Risk |
| --- | --- |
| Add an optional column, add a table | Low |
| Add an index | Blocks writing while it is built, which matters for large tables |
| Make a column required | Fails if a row has no value |
| Rename or delete a column | The running app may still use it. Deleted data is gone |

## Add, fill, switch, remove

During a deployment, the old and the new version of your app can run at the same time, against the same database. So both must work at every moment:

1. **Add** the new column as optional. Deploy.
2. **Fill** it: the app writes to both, and a script fills the old rows. The script is called a *backfill*.
3. **Switch** reading to the new column. Watch it for some time.
4. **Remove** the old column in a later deployment.

It is slower than one big step. But before the last step you can always go back, and that is worth much more than speed when the data is real.
