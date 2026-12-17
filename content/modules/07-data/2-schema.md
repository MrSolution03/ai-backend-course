---
id: sql-schema
title: A schema that protects itself
minutes: 45
objective: Design tables whose constraints make wrong data impossible, and add indexes for real queries.
terms: [Schema, Foreign key, Constraint, Index, Unique constraint]
predict:
  prompt: |
    Your Python code checks "is this tool free?" and then inserts the loan. Two requests arrive at the same moment for the same tool. Can both succeed?
  options:
    - No, because Python runs one line at a time
    - Yes. Both can check before either one inserts
    - No, because the database allows only one request at a time
  answer: 1
  why: |
    Between the check and the insert there is a small gap, and another request can fit into it. This is a *race condition*. Only the database sees all requests, so the final guard must be there.
exercise:
  title: Make wrong loans impossible
  brief: |
    Change `SCHEMA` so the **database** refuses bad data, whatever the Python code does.

    1. `tools.name` is never empty (`NULL` or `''`).
    2. A loan must refer to an existing tool.
    3. `due` cannot be before `borrowed_on`.
    4. A tool can have many old loans, but only **one open loan** (`returned_on IS NULL`).

    Rule 4 needs a *partial unique index*. It works the same in SQLite and PostgreSQL.
  starter: |
    import sqlite3

    SCHEMA = """
    CREATE TABLE tools (
        id INTEGER PRIMARY KEY,
        name TEXT
    );
    CREATE TABLE loans (
        id INTEGER PRIMARY KEY,
        tool_id INTEGER,
        borrowed_on TEXT NOT NULL,
        due TEXT NOT NULL,
        returned_on TEXT
    );
    """

    def make_db():
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys = ON")     # SQLite needs this; PostgreSQL always checks
        db.executescript(SCHEMA)
        db.execute("INSERT INTO tools (id, name) VALUES (1, 'drill')")
        return db

    db = make_db()
    add = "INSERT INTO loans (tool_id, borrowed_on, due) VALUES (?, ?, ?)"
    for attempt in (1, 2):                         # the second one should be refused
        try:
            db.execute(add, (1, "2026-03-01", "2026-03-15"))
            print("attempt", attempt, "accepted")
        except sqlite3.IntegrityError as error:
            print("attempt", attempt, "refused:", error)
  checks: |
    import sqlite3
    ADD = "INSERT INTO loans (tool_id, borrowed_on, due, returned_on) VALUES (?, ?, ?, ?)"

    def fresh(ns):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(ns["SCHEMA"])
        db.execute("INSERT INTO tools (id, name) VALUES (1, 'drill'), (2, 'saw')")
        return db

    def refused(db, sql, args, why):
        try:
            db.execute(sql, args)
        except sqlite3.IntegrityError:
            return
        raise AssertionError(why)

    def check_names(ns):
        """Tools without a name are refused"""
        db = fresh(ns)
        refused(db, "INSERT INTO tools (name) VALUES (?)", (None,), "a tool with no name was accepted")
        refused(db, "INSERT INTO tools (name) VALUES (?)", ("",), "an empty name was accepted")

    def check_foreign(ns):
        """A loan for a tool that does not exist is refused"""
        db = fresh(ns)
        refused(db, ADD, (99, "2026-03-01", "2026-03-15", None), "a loan for tool 99 was accepted")
        refused(db, ADD, (None, "2026-03-01", "2026-03-15", None), "a loan without a tool was accepted")

    def check_dates(ns):
        """due before borrowed_on is refused, the same day is fine"""
        db = fresh(ns)
        db.execute(ADD, (2, "2026-03-01", "2026-03-01", None))
        refused(db, ADD, (1, "2026-03-10", "2026-03-01", None), "due before borrowed_on was accepted")

    def check_one_open(ns):
        """A second open loan for the same tool is refused"""
        db = fresh(ns)
        db.execute(ADD, (1, "2026-03-01", "2026-03-15", None))
        refused(db, ADD, (1, "2026-03-02", "2026-03-16", None), "two open loans for one tool were accepted")

    def check_history(ns):
        """Many returned loans and one open loan are fine"""
        db = fresh(ns)
        for day in ("03", "04", "05"):
            db.execute(ADD, (1, f"2026-03-{day}", "2026-03-15", f"2026-03-{day}"))
        db.execute(ADD, (1, "2026-03-06", "2026-03-20", None))
        db.execute(ADD, (2, "2026-03-06", "2026-03-20", None))
  hints:
    - Do rules 1 to 3 first. They are all small additions to a column or to the table.
    - "`NOT NULL CHECK (name <> '')`, then `NOT NULL REFERENCES tools(id)`, then a separate line `CHECK (due >= borrowed_on)`."
    - "After the tables: `CREATE UNIQUE INDEX one_open_loan_per_tool ON loans (tool_id) WHERE returned_on IS NULL;`. Only rows that fit the `WHERE` are in the index, so only open loans must be unique."
  solution: |
    import sqlite3

    SCHEMA = """
    CREATE TABLE tools (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL CHECK (name <> '')
    );
    CREATE TABLE loans (
        id INTEGER PRIMARY KEY,
        tool_id INTEGER NOT NULL REFERENCES tools(id),
        borrowed_on TEXT NOT NULL,
        due TEXT NOT NULL,
        returned_on TEXT,
        CHECK (due >= borrowed_on)
    );
    CREATE UNIQUE INDEX one_open_loan_per_tool
        ON loans (tool_id) WHERE returned_on IS NULL;
    """

    def make_db():
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys = ON")     # SQLite needs this; PostgreSQL always checks
        db.executescript(SCHEMA)
        db.execute("INSERT INTO tools (id, name) VALUES (1, 'drill')")
        return db

    db = make_db()
    add = "INSERT INTO loans (tool_id, borrowed_on, due) VALUES (?, ?, ?)"
    for attempt in (1, 2):                         # the second one should be refused
        try:
            db.execute(add, (1, "2026-03-01", "2026-03-15"))
            print("attempt", attempt, "accepted")
        except sqlite3.IntegrityError as error:
            print("attempt", attempt, "refused:", error)
  solution_note: |
    The service should still check first, to give a friendly message. The constraint handles the rare case where two requests pass the check together. Catch that database error and answer 409 as well.
ai:
  goal: Have a schema attacked before real data depends on it.
  prompt: |
    Here is my PostgreSQL schema for a tool-lending workshop: [paste the CREATE statements]
    The rules: one open loan per tool, a loan needs a member and a tool, due is not before borrowed_on.

    Try to break it. Write INSERT or UPDATE statements that put the data in a state
    that breaks a rule or makes no sense, and say which rule each one breaks.
    Do not change the schema yet.
  good: |
    You want statements that you can run. It may find things you missed, such as `returned_on` before `borrowed_on`, or deleting a tool that has loans. Some of its "attacks" will be refused by your schema. Run them all. Only the ones that succeed are findings.
  verify:
    - I ran every statement in a test database, never in the real one.
    - I sorted the results into real gaps and wrong claims.
    - For each gap, I decided between a constraint and a check in the service.
challenge:
  kind: review
  title: An index on everything
  intro: |
    Asked to "make the database fast", an assistant proposed this for a table with 50 sensor readings per second.
  code: |
    CREATE INDEX ON readings (id);            -- id is the primary key
    CREATE INDEX ON readings (sensor_id);
    CREATE INDEX ON readings (sensor_id, taken_at);
    CREATE INDEX ON readings (taken_at);
    CREATE INDEX ON readings (value);
    CREATE INDEX ON readings (unit);          -- three different units exist
  lang: sql
  question: |
    What does each index cost? Which ones are probably useless, and what do you need to know before judging the others?
  answer: |
    Each index must be updated at **every insert** and takes disk space. With 50 inserts per second, that is a constant cost.

    - `(id)`: useless, because the primary key already has an index.
    - `(sensor_id)`: mostly covered by `(sensor_id, taken_at)`, which can also find by its first column.
    - `(unit)`: probably useless. With three different units, an index hardly narrows anything.
    - The others depend on the queries. If the only question is "last readings of sensor 12", then `(sensor_id, taken_at)` is enough.

    You need the real queries, and the output of `EXPLAIN ANALYZE`. An index without a query is only a cost.
checkpoint:
  questions:
    - prompt: The Python code already checks a rule. Why add a database constraint as well?
      options:
        - The database is faster than Python
        - Because of simultaneous requests, scripts and future code that skip the Python check
        - It replaces the need for tests
      answer: 1
      why: The constraint protects the data from every path, including the manual fix somebody runs at 2 in the morning.
    - prompt: "Which query is the index on `(member_id, due)` made for?"
      options:
        - "`WHERE member_id = 5 ORDER BY due`"
        - "`WHERE due < '2026-03-01'` alone"
        - Every query on the table
      answer: 0
      why: A phone book sorted by family name and then first name helps you to find "Martin, Ada". It helps little when you know only "Ada".
  explain:
    prompt: |
      Explain the race condition when two people borrow the same tool at the same moment. Say why a check in Python is not enough, and what the database does instead.
    rubric:
      - I described the gap between checking and inserting, with both requests in it
      - I said what the unique index does to the second insert
      - I said what the second person should see
    model: |
      Ada and Ben both ask for the drill. Both requests read "the drill is free", because neither has inserted yet. Then both insert, and one drill has two open loans. With a unique index on open loans the database accepts the first insert and refuses the second with an error, even if they are a millisecond apart. My code catches this error and tells Ben: "This tool was just borrowed."
recap:
  - Rules that must never break belong in the database.
  - A check before an insert gives a friendly message. A constraint gives a guarantee.
  - Add an index for a query you have, and measure it.
refs:
  - {title: "PostgreSQL: constraints", url: "https://www.postgresql.org/docs/current/ddl-constraints.html"}
  - {title: "PostgreSQL: partial indexes", url: "https://www.postgresql.org/docs/current/indexes-partial.html"}
  - {title: "PostgreSQL: using EXPLAIN", url: "https://www.postgresql.org/docs/current/using-explain.html"}
---
A **schema** is the description of your tables. Application code is rewritten often. Data stays for many years, and bad data stays with it. So ask of every table: *what must never be true?* Then make it impossible.

| Rule | Tool |
| --- | --- |
| The value must be present | `NOT NULL` |
| It must refer to a real row | `REFERENCES tools(id)`, a **foreign key** |
| No duplicates | `UNIQUE` |
| It must fulfil a condition | `CHECK (due >= borrowed_on)` |
| No duplicates *among some rows* | `CREATE UNIQUE INDEX ... WHERE ...` |

## Relationships

- **One to many**: one member has many loans. Put `member_id` in `loans`.
- **Many to many**: a tool has many tags, and a tag has many tools. Add a table in the middle, `tool_tags (tool_id, tag_id)`, with both columns as its primary key.

Decide what happens when the parent row is deleted. The default refuses the deletion, which is usually right for records such as loans. `ON DELETE CASCADE` deletes the children too, and fits things that have no meaning alone, such as the sign-in sessions of a deleted account.

## Indexes

Without help, the database reads the whole table to find your rows. An **index** is a sorted structure that leads almost directly to them.

[[sim:index]]

An index makes reading faster and writing slower. PostgreSQL creates one for primary keys and unique constraints. It does **not** create one for foreign keys, so `loans.member_id` is a good first candidate. For the rest, look at your real queries and measure:

```sql
EXPLAIN ANALYZE SELECT * FROM loans WHERE member_id = 5;
```

`Seq Scan` means that it read the whole table. For a small table that is normal and fast. Do not add an index only to make the words disappear.
