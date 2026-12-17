---
id: sql-basics
title: Ask questions with SQL
minutes: 45
objective: Create tables, query and join them, and pass values safely with parameters.
terms: [SQL, PostgreSQL, Row, Join, SQL injection, Primary key]
predict:
  prompt: |
    A search box puts your text directly into the query with an f-string. Somebody types `' OR '1'='1`. What does the query return?
  code: |
    query = f"SELECT name FROM members WHERE name = '{text}'"
  options:
    - Nothing, because nobody has that name
    - Every member
    - A syntax error, always
  answer: 1
  why: |
    The query becomes `WHERE name = '' OR '1'='1'`. The last part is always true, so every row matches. The text stopped being data and became part of the program. This is SQL injection. Parameters prevent it.
exercise:
  title: Late loans, safely
  brief: |
    The browser has SQLite, a small SQL database. The SQL in this exercise also works in PostgreSQL, except for the placeholder: SQLite uses `?`, and the PostgreSQL driver psycopg uses `%s`.

    1. `late_loans(db, today)` returns a list of `(member, tool, due)` for loans that are not returned and whose `due` is before `today`. Oldest due date first.
    2. `find_member(db, name)` returns a list of `(id, name)`. It must be safe against injection.
  starter: |
    import sqlite3

    def make_db():
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE tools   (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE loans (
                id INTEGER PRIMARY KEY,
                member_id INTEGER NOT NULL REFERENCES members(id),
                tool_id   INTEGER NOT NULL REFERENCES tools(id),
                due TEXT NOT NULL,
                returned_on TEXT
            );
            INSERT INTO members VALUES (1, 'Ada'), (2, 'Ben');
            INSERT INTO tools VALUES (1, 'drill'), (2, 'saw'), (3, 'ladder');
            INSERT INTO loans VALUES
                (1, 1, 1, '2026-03-10', NULL),
                (2, 2, 2, '2026-03-01', NULL),
                (3, 1, 3, '2026-03-02', '2026-03-02'),
                (4, 2, 3, '2026-03-30', NULL);
        """)
        return db

    def late_loans(db, today):
        return db.execute("SELECT member_id, tool_id, due FROM loans").fetchall()

    def find_member(db, name):
        return db.execute(f"SELECT id, name FROM members WHERE name = '{name}'").fetchall()

    db = make_db()
    print(late_loans(db, "2026-03-15"))
    print(find_member(db, "' OR '1'='1"))
  checks: |
    def check_late(ns):
        """Late loans show names, oldest first"""
        got = ns["late_loans"](ns["make_db"](), "2026-03-15")
        assert got == [("Ben", "saw", "2026-03-01"), ("Ada", "drill", "2026-03-10")], f"got {got}"

    def check_boundary(ns):
        """A loan that is due today is not late"""
        got = ns["late_loans"](ns["make_db"](), "2026-03-10")
        assert got == [("Ben", "saw", "2026-03-01")], f"got {got}"

    def check_find(ns):
        """find_member finds a member by name"""
        assert ns["find_member"](ns["make_db"](), "Ada") == [(1, "Ada")]

    def check_injection(ns):
        """Injected text is treated as a name and finds nobody"""
        got = ns["find_member"](ns["make_db"](), "' OR '1'='1")
        assert got == [], f"the query returned {got}"

    def check_quote(ns):
        """A name with an apostrophe works"""
        db = ns["make_db"]()
        db.execute("INSERT INTO members VALUES (3, ?)", ("O'Brien",))
        got = ns["find_member"](db, "O'Brien")
        assert got == [(3, "O'Brien")], f"got {got}"
  hints:
    - "Fix `find_member` first: put `?` where the value goes, *without quotes around it*, and pass the value separately."
    - "`db.execute(\"... WHERE name = ?\", (name,))`. The comma makes a tuple with one item. For the names you need two joins, one to `members` and one to `tools`."
    - "`SELECT m.name, t.name, l.due FROM loans l JOIN members m ON m.id = l.member_id JOIN tools t ON t.id = l.tool_id WHERE l.returned_on IS NULL AND l.due < ? ORDER BY l.due`"
  solution: |
    import sqlite3

    def make_db():
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE tools   (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE loans (
                id INTEGER PRIMARY KEY,
                member_id INTEGER NOT NULL REFERENCES members(id),
                tool_id   INTEGER NOT NULL REFERENCES tools(id),
                due TEXT NOT NULL,
                returned_on TEXT
            );
            INSERT INTO members VALUES (1, 'Ada'), (2, 'Ben');
            INSERT INTO tools VALUES (1, 'drill'), (2, 'saw'), (3, 'ladder');
            INSERT INTO loans VALUES
                (1, 1, 1, '2026-03-10', NULL),
                (2, 2, 2, '2026-03-01', NULL),
                (3, 1, 3, '2026-03-02', '2026-03-02'),
                (4, 2, 3, '2026-03-30', NULL);
        """)
        return db

    def late_loans(db, today):
        return db.execute(
            """
            SELECT m.name, t.name, l.due
            FROM loans l
            JOIN members m ON m.id = l.member_id
            JOIN tools t ON t.id = l.tool_id
            WHERE l.returned_on IS NULL AND l.due < ?
            ORDER BY l.due
            """,
            (today,),
        ).fetchall()

    def find_member(db, name):
        return db.execute("SELECT id, name FROM members WHERE name = ?", (name,)).fetchall()

    db = make_db()
    print(late_loans(db, "2026-03-15"))
    print(find_member(db, "' OR '1'='1"))
  solution_note: |
    The apostrophe in O'Brien is not an attack, and the unsafe version still crashes on it. Safe code is also more correct code. SQLite stores dates as text here. In PostgreSQL use the `DATE` type, which refuses the 31st of February.
local: |
  Start a PostgreSQL database for your project. With Docker installed, this is the quickest way. Port 5432 is opened **only for your own computer**, because of `127.0.0.1`.

  ```bash
  docker run --name toolshed-db -d \
    -e POSTGRES_PASSWORD=local-only \
    -p 127.0.0.1:5432:5432 \
    -v toolshed-data:/var/lib/postgresql \
    postgres:18

  docker exec -it toolshed-db psql -U postgres
  ```

  Create the three tables. Use `BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY` for the ids, and `DATE` for the dates. Then run your query for late loans with `CURRENT_DATE`.

  The volume path above is for version 18 and newer. Version 17 and older use `/var/lib/postgresql/data`.
ai:
  goal: Get a query explained and tested, not only written.
  prompt: |
    Tables (PostgreSQL):
    members(id, name), tools(id, name), loans(id, member_id, tool_id, due DATE, returned_on DATE NULL)

    Question to answer: how many open loans does each member have, including members with none?

    1. Explain in words how you would build this query, step by step.
    2. Then write it.
    3. Give me five rows of test data and the exact expected result, so I can check it.
    Point out where a beginner would get a wrong number.
  good: |
    The trap is "including members with none". It needs a `LEFT JOIN`, the condition `returned_on IS NULL` inside the `ON` part, and `COUNT(loans.id)` instead of `COUNT(*)`. If the answer uses a normal `JOIN`, members without loans disappear. Your test data must contain such a member.
  verify:
    - My test data contains a member with no loans, and one whose loans are all returned.
    - I worked out the expected result by hand.
    - I can say why `COUNT(*)` would give 1 instead of 0.
challenge:
  kind: ai-mistake
  title: Escaped by hand
  intro: You asked for protection against SQL injection. This came back, "with proper sanitization".
  code: |
    def find_tools(db, text, sort):
        safe = text.replace("'", "''").replace(";", "")
        return db.execute(
            f"SELECT * FROM tools WHERE name LIKE '%{safe}%' ORDER BY {sort}"
        ).fetchall()
  question: |
    Why is cleaning text by hand the wrong approach? And which parameter is completely open?
  answer: |
    `sort` goes into the query without any check, so an attacker can write SQL there. For `text`, the function tries to guess every dangerous character. It also damages good data, because semicolons disappear.

    Use a parameter for the value: `WHERE name LIKE ?` with `(f"%{text}%",)`. Parameters work only for *values*, not for column names. For the sort column, use a fixed list:

    ```python
    SORTS = {"name": "name", "newest": "id DESC"}
    order = SORTS[sort]        # KeyError for anything else
    ```

    And `SELECT *` returns every column, including the ones you add later and want to keep private.
checkpoint:
  questions:
    - prompt: Why do parameters stop SQL injection?
      options:
        - They remove dangerous characters
        - The query and the values stay separate, so a value is never read as SQL
        - They encrypt the query
      answer: 1
      why: Nothing needs to be cleaned, because the database already knows which part is the query.
    - prompt: "`WHERE returned_on = NULL` finds nothing. Why?"
      options:
        - "NULL means \"unknown\", and comparing with unknown is never true. Use `IS NULL`"
        - NULL must be written in quotes
        - The column needs an index
      answer: 0
      why: Even `NULL = NULL` is not true in SQL. It is one of the most common mistakes.
  explain:
    prompt: |
      Explain what a join does, using members and loans. Then explain why we store `member_id` in `loans` and not the member's name.
    rubric:
      - I described how rows from two tables are matched by a key
      - I explained what happens to copied names when a name changes
      - I mentioned that two members can have the same name
    model: |
      A join puts each loan next to the member whose id it contains, so I can read the name and the due date in one row. If I copied the name into every loan, a member who changes their name would have old loans under the old name, and I would have to fix many rows. Two members can both be called Ada Martin. The id is unique and never changes.
recap:
  - Describe the result you want, and the database finds the way.
  - Always pass values as parameters. Never build SQL from text.
  - "`NULL` means unknown. Test it with `IS NULL`."
refs:
  - {title: "PostgreSQL tutorial: the SQL language", url: "https://www.postgresql.org/docs/current/tutorial-sql.html"}
  - {title: "psycopg: passing parameters to SQL queries", url: "https://www.psycopg.org/psycopg3/docs/basic/params.html"}
---
Until now, your data disappeared when the program stopped. A **database** keeps it, protects it, and lets many requests use it together. We use **PostgreSQL**, a free relational database. Relational means that data lives in tables with **rows** and columns, and tables refer to each other.

```sql
CREATE TABLE tools (
    id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL
);
```

The **primary key** identifies one row forever. `NOT NULL` means that the value must be present.

## Four sentences you use every day

```sql
INSERT INTO tools (name) VALUES ('drill');
SELECT id, name FROM tools WHERE name = 'drill' ORDER BY id LIMIT 20;
UPDATE tools SET name = 'hammer drill' WHERE id = 1;
DELETE FROM tools WHERE id = 1;
```

`UPDATE` and `DELETE` without `WHERE` change **every row**. Make it a habit to write the `WHERE` first, and to run it as a `SELECT` before you change anything.

## Join tables

A loan stores the ids of the member and the tool. A **join** brings the names back:

```sql
SELECT m.name, l.due
FROM loans l
JOIN members m ON m.id = l.member_id
WHERE l.returned_on IS NULL;
```

Read it as: take each loan, find the member with the matching id, keep the open ones, show two columns. A `LEFT JOIN` also keeps rows on the left that have no partner.

## From Python, always with parameters

```python
db.execute("SELECT id FROM tools WHERE name = %s", (name,))     # correct
db.execute(f"SELECT id FROM tools WHERE name = '{name}'")       # never
```

They look almost the same. In the second one, a user can write part of your program.
