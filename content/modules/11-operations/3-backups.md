---
id: ops-backups
title: Backups you have restored
minutes: 50
objective: Plan, automate and prove backups, and write a runbook that works at three in the morning.
terms: [Backup, Restore, RPO, RTO, Runbook, Retention]
predict:
  prompt: |
    A job copies the database to `/backups` on the same server every night, and reports "success". The disk of the server breaks. What do you have?
  options:
    - Last night's data
    - Nothing
    - The data since the last restart
  answer: 1
  why: |
    The copies were on the broken disk. A backup protects you only from problems that do not hit the backup too: a broken disk, a closed provider account, a wrong command, an attacker.
exercise:
  title: Decide which backups to keep
  brief: |
    You cannot keep every backup, and you must not delete the wrong ones. Write `to_delete(days, today)`. `days` is a list of dates with one backup each. Return the dates to delete, **oldest first**.

    Keep:
    - every backup of the last 7 days, which means an age of 0 to 6 days
    - for older ones, the **newest** backup of each calendar month, for the 6 most recent months that have backups older than 6 days

    Two safety rules:
    - the newest backup is never deleted, even if it is very old
    - a backup with a date in the future means that the clock is wrong: raise `ValueError`
  starter: |
    from datetime import date, timedelta

    def to_delete(days, today):
        return [day for day in days if (today - day).days > 7]

    today = date(2026, 6, 15)
    days = [today - timedelta(days=n) for n in range(0, 60)]
    print(len(to_delete(days, today)), "of", len(days), "would be deleted")
  checks: |
    from datetime import date, timedelta
    TODAY = date(2026, 6, 15)

    def last(n, start=0):
        return [TODAY - timedelta(days=i) for i in range(start, n)]

    def check_week(ns):
        """The last 7 days are all kept"""
        assert ns["to_delete"](last(7), TODAY) == []

    def check_monthly(ns):
        """Older ones: the newest of each month is kept"""
        days = last(60)
        kept = sorted(set(days) - set(ns["to_delete"](days, TODAY)))
        old = [d for d in kept if (TODAY - d).days > 6]
        assert old == [date(2026, 4, 30), date(2026, 5, 31), date(2026, 6, 8)], f"kept older ones: {[str(d) for d in old]}"

    def check_six_months(ns):
        """Only 6 months are kept, and the result is oldest first"""
        days = [date(2025, m, 1) for m in range(6, 13)] + [date(2026, m, 1) for m in range(1, 6)]
        got = ns["to_delete"](days[::-1], TODAY)
        assert got == [date(2025, m, 1) for m in range(6, 12)], f"got {[str(d) for d in got]}"

    def check_newest(ns):
        """The only backup is kept, even when it is old"""
        assert ns["to_delete"]([date(2020, 1, 1)], TODAY) == []
        assert ns["to_delete"]([], TODAY) == []

    def check_future(ns):
        """A date in the future raises ValueError"""
        try:
            ns["to_delete"]([TODAY + timedelta(days=1)], TODAY)
        except ValueError:
            return
        raise AssertionError("a backup from tomorrow was accepted")

    def check_input(ns):
        """The input list is not changed"""
        days = last(20)
        copy = list(days)
        ns["to_delete"](days, TODAY)
        assert days == copy
  hints:
    - Think about what to **keep**, not about what to delete. Collect the kept dates in a set. Everything else goes.
    - "Go through the older dates from new to old. The first one you meet in a month is the newest of that month. `(day.year, day.month)` is a good key."
    - "`months = {}`, then `for day in sorted(old, reverse=True): months.setdefault((day.year, day.month), day)`. A dictionary keeps its order, so `list(months.values())[:6]` are the six newest. They include the newest backup when there is no recent one."
  solution: |
    from datetime import date, timedelta

    def to_delete(days, today):
        if any(day > today for day in days):
            raise ValueError("a backup has a date in the future, check the clock")
        recent = {day for day in days if (today - day).days <= 6}
        months = {}
        for day in sorted(set(days) - recent, reverse=True):
            months.setdefault((day.year, day.month), day)
        keep = recent | set(list(months.values())[:6])
        return sorted(set(days) - keep)

    today = date(2026, 6, 15)
    days = [today - timedelta(days=n) for n in range(0, 60)]
    print(len(to_delete(days, today)), "of", len(days), "would be deleted")
  solution_note: |
    The starter was dangerous in a quiet way. If the backup job stops, nothing new arrives, and after a week it would delete everything you still have. When you write code that deletes, first ask what it does on the worst day. And begin with a version that only prints.
local: |
  Do a complete exercise with test data. The scripts `scripts/backup.sh` and `scripts/verify_restore.sh` of this website show one way.

  ```bash
  # 1. Back up (custom format, compressed)
  docker compose exec -T db pg_dump -U app -Fc app > toolshed-$(date +%F).dump

  # 2. Create an empty database, never over the real one
  docker compose exec -T db createdb -U app restore_test

  # 3. Restore, and stop at the first error
  docker compose exec -T db pg_restore -U app -d restore_test \
      --no-owner --exit-on-error < toolshed-2026-06-15.dump

  # 4. Prove it: compare the number of rows, and look at the newest loan
  docker compose exec -T db psql -U app -d restore_test -c "SELECT count(*), max(id) FROM loans"
  ```

  Then do it on **another** computer, with only the backup file and your notes. Write down how long it took and what was missing. Usually something is missing.
ai:
  goal: Find the gaps in your runbook before an emergency does.
  prompt: |
    Here is my restore runbook: [paste it, with placeholders instead of real names and secrets]

    You are a careful colleague who has never seen this system. It is 3 a.m. and the server is gone.
    You have only this document and the backup storage.
    Go through it step by step. At each step, tell me exactly what you would type,
    and stop at every place where you have to guess or where something is missing.
    Do not improve the text. Only list the places where you stopped.
  good: |
    It stops at things like "which version of PostgreSQL?", "where is the password for the backup storage?" and "how do I know that the restore worked?". Those passwords must not be on the lost server. If it does not stop anywhere, it is guessing. Ask it to list its assumptions.
  verify:
    - A person, or I myself on another computer, followed the runbook to the end.
    - The secrets I need for a restore are stored outside the server.
    - The date of the last successful restore test is in the runbook.
challenge:
  kind: ai-mistake
  title: A green check mark and an empty file
  intro: The script runs every night. The mail says "Backup successful". On the day you need it, every file has 0 bytes.
  code: |
    #!/bin/bash
    docker compose exec -T db pg_dump -U app app | gzip > /backups/app.sql.gz
    find /backups -mtime +7 -delete
    echo "Backup successful" | mail -s "Backup" me@example.com
  lang: bash
  question: |
    The password was changed three weeks ago, and since then `pg_dump` fails. Why does the mail still say "successful"? List every weakness of this script.
  answer: |
    - A pipe reports the result of its **last** command. `gzip` compresses nothing, successfully. With `set -euo pipefail` at the top, the script would stop.
    - The last line always runs and always says "successful". It reports that the script reached the end, not that a backup exists.
    - Every night it overwrites the same file, so yesterday's good copy was replaced by the empty one.
    - `find ... -delete` runs even after a failure.
    - Everything stays on the same server.
    - Nobody ever tried a restore.

    Write to a temporary name, check it (for example with `pg_restore --list`), then rename it, then copy it away, and only then delete old ones. And alert when a success message is **missing**, because a job that does not run at all sends no errors.
checkpoint:
  questions:
    - prompt: When can you say "we have backups"?
      options:
        - When the job reports success
        - When you restored one recently and checked the data
        - When the files are large enough
      answer: 1
      why: Until then you have files. A restore is the only evidence.
    - prompt: "\"We can lose at most one hour of data.\" What is this called, and is one backup per night enough?"
      options:
        - It is the RPO. A nightly backup is not enough
        - It is the RTO. A nightly backup is enough
        - It is the retention, and it has nothing to do with the schedule
      answer: 0
      why: RPO is how much data you may lose. RTO is how long the recovery may take. With one backup per night you can lose up to 24 hours.
    - prompt: Why should the server not be able to delete its own old backups in the other place?
      options:
        - It saves network traffic
        - Because an attacker or a faulty script on the server could then destroy them too
        - Because the files would get too old
      answer: 1
      why: A backup must survive the worst thing that can happen to the original.
  explain:
    prompt: |
      Write a short backup plan for the workshop. Say what is saved, how often, where, for how long, how you test it, and how much data you could lose in the worst case.
    rubric:
      - I named the data, the schedule and a place outside the server
      - I said how much data can be lost, as a time
      - I have a date or an interval for the restore test
      - I thought of things besides the database, such as settings and secrets
    model: |
      Every night at two, the database is saved with `pg_dump` and copied to storage at another provider, encrypted. We keep 7 daily and 6 monthly copies. In the worst case we lose one day of loans, which the desk can write down again from the paper list. The settings file and the encryption key are in the password manager of two people, because without them the backup is useless. On the first Monday of each month, somebody restores the newest copy into an empty database, compares the number of loans, and writes the date and the duration into the runbook.
recap:
  - A backup on the same machine does not protect you from losing the machine.
  - A restore is the only proof. Put it in the calendar.
  - Code that deletes must be safe on the worst day.
deeper: |
  `pg_dump` saves one moment. For an RPO of minutes, PostgreSQL can also save every change continuously and go back to any point in time. This is called *point-in-time recovery*. It is more work to operate, and tools such as pgBackRest help. Start with a nightly dump that you have really restored. It is better than a perfect system that nobody has tested.
refs:
  - {title: "PostgreSQL: backup and restore", url: "https://www.postgresql.org/docs/current/backup.html"}
  - {title: "PostgreSQL: pg_dump", url: "https://www.postgresql.org/docs/current/app-pgdump.html"}
  - {title: "PostgreSQL: pg_restore", url: "https://www.postgresql.org/docs/current/app-pgrestore.html"}
---
You can write your code again. You cannot write your users' data again. This lesson is the most important of the module, and the one that people skip most often.

Play one bad week in the simulation. Change where the copies are stored and when you test them.

[[sim:backup]]

## Two numbers

- **RPO** (recovery point objective): how much data may we lose, measured in time? "One day" allows a nightly backup. "Five minutes" does not.
- **RTO** (recovery time objective): how long may the recovery take? You know the answer only when you have done it with a clock.

Ask the people who use the system. They often have a better answer than the engineers, for example "we have the paper list for today".

## A good simple plan

1. **Dump** the database every night with `pg_dump`. It gives a consistent picture while the service is running.
2. **Check** the file before you trust it.
3. **Copy** it to another place: another provider, another account. Encrypt it, because it contains everything.
4. **Keep** several generations (**retention**). Some damage is discovered only after weeks.
5. **Restore** one regularly, into an empty database, and compare.
6. **Alert** when the success message is missing.

Do not forget what lives outside the database: uploaded files, the `.env` file, the encryption key of the backups.

## The runbook

A **runbook** is a note for a tired person. It contains commands that can be copied, what you should see after each one, and what to do if you see something else. A good one for a small service has one page each for: *the site does not answer*, *the disk is full*, *go back to the last version*, *restore from backup*.

Write it while you are calm. Then give it to someone else and watch them use it.
