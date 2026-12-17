---
id: sql-transactions
title: All or nothing
minutes: 45
objective: Group changes in a transaction, and protect a calculation when two requests run at the same time.
terms: [Transaction, Commit, Rollback, Race condition, Lock]
predict:
  prompt: |
    The workshop moves 5 boxes of screws from shelf A to shelf B with two `UPDATE` statements. The server loses power between them. There was no transaction. What does the database contain afterwards?
  options:
    - Nothing changed
    - 5 boxes left shelf A and arrived nowhere
    - The database finishes the second update after the restart
  answer: 1
  why: |
    Without a transaction, each statement is saved by itself. The first is permanent, and the second never happened. The database cannot know that they belonged together, because nobody told it.
exercise:
  title: Move stock without losing it
  brief: |
    Write `move(db, source, target, count)`:

    - it moves `count` boxes from one shelf to another
    - it raises `ValueError` if `count` is less than 1, if the source has too few boxes, or if a shelf does not exist
    - after any error, **both shelves are unchanged**

    The connection is in a mode where nothing happens automatically, so use `BEGIN`, `COMMIT` and `ROLLBACK` yourself. `cursor.rowcount` tells you how many rows an `UPDATE` changed.
  starter: |
    import sqlite3

    def make_db():
        db = sqlite3.connect(":memory:", isolation_level=None)
        db.execute("CREATE TABLE stock (shelf TEXT PRIMARY KEY, boxes INTEGER NOT NULL CHECK (boxes >= 0))")
        db.execute("INSERT INTO stock VALUES ('A', 10), ('B', 0)")
        return db

    def stock(db):
        return dict(db.execute("SELECT shelf, boxes FROM stock").fetchall())

    def move(db, source, target, count):
        db.execute("UPDATE stock SET boxes = boxes - ? WHERE shelf = ?", (count, source))
        db.execute("UPDATE stock SET boxes = boxes + ? WHERE shelf = ?", (count, target))

    db = make_db()
    move(db, "A", "B", 4)
    print(stock(db))
    move(db, "A", "Z", 4)       # shelf Z does not exist
    print(stock(db))
  checks: |
    def check_move(ns):
        """Boxes move from A to B"""
        db = ns["make_db"]()
        ns["move"](db, "A", "B", 4)
        assert ns["stock"](db) == {"A": 6, "B": 4}, f"got {ns['stock'](db)}"
        assert not db.in_transaction, "the transaction is still open, COMMIT is missing"

    def fails(ns, *args):
        db = ns["make_db"]()
        try:
            ns["move"](db, *args)
        except ValueError:
            pass
        except Exception as e:
            raise AssertionError(f"expected ValueError, got {type(e).__name__}: {e}")
        else:
            raise AssertionError(f"move{args} did not raise; stock is now {ns['stock'](db)}")
        assert ns["stock"](db) == {"A": 10, "B": 0}, f"stock changed to {ns['stock'](db)}"
        assert not db.in_transaction, "the transaction is still open, ROLLBACK is missing"

    def check_target(ns):
        """An unknown target raises ValueError, and A keeps its boxes"""
        fails(ns, "A", "Z", 4)

    def check_source(ns):
        """An unknown source raises ValueError"""
        fails(ns, "Z", "B", 4)

    def check_too_many(ns):
        """Moving more than there is raises ValueError"""
        fails(ns, "A", "B", 11)

    def check_negative(ns):
        """Zero and negative counts raise ValueError"""
        fails(ns, "B", "A", -3)
        fails(ns, "A", "B", 0)
  hints:
    - Write the frame first. `BEGIN`, the two updates in `try`, `COMMIT` at the end, and `ROLLBACK` when anything fails.
    - "To refuse a move that is too large, add a condition to the update: `WHERE shelf = ? AND boxes >= ?`. If `rowcount` is 0, the shelf is unknown or has too few boxes."
    - "Use `except BaseException: db.execute(\"ROLLBACK\"); raise`. A bare `raise` passes the same error on. Check `count < 1` before `BEGIN`."
  solution: |
    import sqlite3

    def make_db():
        db = sqlite3.connect(":memory:", isolation_level=None)
        db.execute("CREATE TABLE stock (shelf TEXT PRIMARY KEY, boxes INTEGER NOT NULL CHECK (boxes >= 0))")
        db.execute("INSERT INTO stock VALUES ('A', 10), ('B', 0)")
        return db

    def stock(db):
        return dict(db.execute("SELECT shelf, boxes FROM stock").fetchall())

    def move(db, source, target, count):
        if count < 1:
            raise ValueError("count must be 1 or more")
        db.execute("BEGIN")
        try:
            taken = db.execute(
                "UPDATE stock SET boxes = boxes - ? WHERE shelf = ? AND boxes >= ?",
                (count, source, count),
            )
            if taken.rowcount != 1:
                raise ValueError(f"shelf {source} is unknown or has fewer than {count} boxes")
            added = db.execute(
                "UPDATE stock SET boxes = boxes + ? WHERE shelf = ?", (count, target)
            )
            if added.rowcount != 1:
                raise ValueError(f"shelf {target} does not exist")
            db.execute("COMMIT")
        except BaseException:
            db.execute("ROLLBACK")
            raise

    db = make_db()
    move(db, "A", "B", 4)
    print(stock(db))
    try:
        move(db, "A", "Z", 4)
    except ValueError as error:
        print("refused:", error)
    print(stock(db))
  solution_note: |
    The condition `boxes >= ?` is inside the `UPDATE`. So checking and changing happen in one step, with no gap for another request. In daily work you write `with connection.transaction():` (psycopg) or `with session.begin():` (SQLAlchemy), and the frame is done for you.
ai:
  goal: Ask about simultaneous requests, where assistants are often too confident.
  prompt: |
    PostgreSQL, default isolation level (read committed). Two requests run this at the same time
    for the same row:

    1. SELECT boxes FROM stock WHERE shelf = 'A'   -> both read 10
    2. Python calculates 10 - 4
    3. UPDATE stock SET boxes = 6 WHERE shelf = 'A'

    Show the timeline of both requests in a table, step by step, and the final value.
    Then do the same for: UPDATE stock SET boxes = boxes - 4 WHERE shelf = 'A' AND boxes >= 4.
    Tell me how to reproduce both with two psql windows.
  good: |
    The first timeline ends at 6, although 8 boxes were taken. One change was lost. The second ends at 2, because the second update waits for the first and then reads the new value. The instructions for two windows are the real value here. Follow them.
  verify:
    - I reproduced both cases with two psql windows.
    - I saw the second window wait until the first one committed.
    - The final numbers match the table.
challenge:
  kind: ai-mistake
  title: The transaction that waits for an email
  intro: The assistant was asked to make sure that "the loan and the email are always consistent".
  code: |
    with session.begin():
        tool = session.get(Tool, tool_id, with_for_update=True)
        session.add(Loan(tool_id=tool.id, member_id=member.id))
        email.send(member.email, "Your loan is confirmed")   # 2 to 30 seconds
  question: |
    The code looks tidy. What happens to other requests during `email.send`? What happens if the commit fails after the email was sent?
  answer: |
    The row is locked for up to 30 seconds, and every other request that wants to lock this tool waits. The connection is also blocked. A slow email provider can stop your whole service.

    And it is not consistent. If the commit fails, the member has an email for a loan that does not exist. An email cannot be rolled back.

    Keep transactions short: save the loan, commit, *then* send. To be sure that the email goes out, save a row in a table such as `outbox` in the same transaction, and let a background job send it and retry.
checkpoint:
  questions:
    - prompt: What does a transaction guarantee?
      options:
        - That the code inside has no bugs
        - That all of its changes are saved, or none of them
        - That it runs faster
      answer: 1
      why: It also keeps other requests from seeing the half-finished state. Correct logic is still your job.
    - prompt: When should you lock a row with `SELECT ... FOR UPDATE`?
      options:
        - For every SELECT, to be safe
        - When you read a value, decide something in Python, and then write based on it
        - Never
      answer: 1
      why: The lock closes the gap between reading and writing. Use it only there, because locks make others wait.
  explain:
    prompt: |
      Describe a situation from your own work or life where "half done" is worse than "not done". Say which steps belong in one transaction, and what must stay outside.
    rubric:
      - My example has at least two changes that belong together
      - I said what a crash between them would cause
      - I named something slow or external that must stay outside
    model: |
      At a shift change we close the old log and open the new one. If the power fails in between, there is no open log and an alarm has nowhere to go. Closing and opening belong in one transaction. Printing the report must stay outside. The printer may be slow, and a printed page cannot be rolled back.
recap:
  - Changes that belong together go in one transaction.
  - Let the database calculate (`boxes = boxes - 4`), or lock the row first.
  - Keep transactions short. No network calls inside.
refs:
  - {title: "PostgreSQL tutorial: transactions", url: "https://www.postgresql.org/docs/current/tutorial-transactions.html"}
  - {title: "PostgreSQL: transaction isolation", url: "https://www.postgresql.org/docs/current/transaction-iso.html"}
---
Some changes make sense only together. Take from one shelf and add to another. Create a loan and mark the tool as out. A **transaction** tells the database: *treat these as one change*.

```sql
BEGIN;
UPDATE stock SET boxes = boxes - 4 WHERE shelf = 'A';
UPDATE stock SET boxes = boxes + 4 WHERE shelf = 'B';
COMMIT;
```

Until the **commit**, nobody else sees the changes. If anything goes wrong, a **rollback** makes it as if nothing had happened. If the server loses power before the commit, the result is the same.

Make the server crash in both modes, and look at what another reader sees.

[[sim:transaction]]

## Two at the same time

A transaction protects you from *half-finished* work. It does not automatically protect you from *simultaneous* work. This pattern is dangerous, even inside a transaction:

```python
boxes = read("SELECT boxes FROM stock WHERE shelf = 'A'")            # two requests both read 10
write("UPDATE stock SET boxes = %s WHERE shelf = 'A'", boxes - 4)    # both write 6
```

Eight boxes are gone and the database says four. Three ways out:

1. **Let the database calculate**: `SET boxes = boxes - 4 WHERE boxes >= 4`. The simplest, when it fits.
2. **Lock the row** while you think: `SELECT ... FOR UPDATE`. Others wait until you commit.
3. **Add a constraint**, like the unique index from the last lesson, and handle the error.

## In your service

One request, one transaction, is a good default. Open it in the service layer, where you know which changes belong together. The repository runs the queries and does not commit. Otherwise two repository calls can never be part of one transaction.
