# Backup and restore

All learner data is in one PostgreSQL database, in the Docker volume `course_db-data`. A volume is not a backup: it is on the same disk.

With the nightly schedule below, you can lose up to **24 hours** of progress. How long a restore takes is something you must measure.

## What you need besides the database

Keep these in a password manager, outside the server:

- the values in `.env`
- the **private** key for the backups
- the access to the backup storage, the domain and the provider

Without the private key, the encrypted copies are worthless.

## Set it up once

**1. A key, made on your own computer:**

```bash
age-keygen -o course-backup-key.txt      # prints the public key: age1...
```

Store the file in your password manager. Only the public key goes to the server.

**2. Another place.** Use storage at another provider, or at least in another account. Run `rclone config` on the server and create a target, for example `offsite`. Give it the right to **write but not to delete or overwrite**, or turn on versioning or a lock for the storage. Otherwise someone who takes over the server can also destroy the copies. Let the storage itself delete copies after some months.

**3. In `.env`:**

```bash
BACKUP_REMOTE=offsite:course-backups
BACKUP_AGE_RECIPIENT=age1...
BACKUP_KEEP=14
```

**4. Try it, then schedule it:**

```bash
scripts/backup.sh
crontab -e
```

```cron
15 2 * * * cd /home/deploy/course && scripts/backup.sh >> backups/backup.log 2>&1 && curl -fsS -m 10 https://YOUR-MONITOR/ping/ID > /dev/null
```

The last part tells a monitoring service that the backup worked. Choose a service that alerts you when the message is **missing**. A job that does not run at all cannot report an error.

## What backup.sh does

1. `pg_dump` in the custom format, into a temporary file that only you can read.
2. Reads the table of contents and looks for the important tables.
3. Renames the file and writes a checksum.
4. Encrypts a copy and sends it to the other place. It refuses to send an unencrypted one.
5. Only after all this, removes old files, and always keeps the newest 14.

If any step fails, it stops with `FAILED` and deletes nothing.

## Prove it, every month

```bash
scripts/verify_restore.sh                        # the newest local file
```

It restores into a temporary database, shows the number of rows next to the live ones, and removes the temporary database. The live data is only read.

This does not test the copy in the other place. At least twice a year, do the complete exercise on **another computer**:

```bash
rclone copy offsite:course-backups/course-DATE.dump.age .
age -d -i course-backup-key.txt -o course.dump course-DATE.dump.age
git clone YOUR_REPOSITORY course-test && cd course-test
cp .env.example .env                             # any passwords
docker compose up -d --build
scripts/restore.sh ../course.dump
```

Sign in with your account and look for your newest note. Then write down:

| Date | Backup from | Duration | What was missing in this guide |
| --- | --- | --- | --- |
| | | | |

**Until this table has a line, you do not have a tested backup.**

## Restore for real

First stop and think: is a restore necessary? If one person deleted something, you can restore into a temporary database and copy only those rows.

```bash
scripts/backup.sh                                # if the database still answers: keep the current state too
scripts/restore.sh backups/course-DATE.dump
```

You must type `restore`. The script loads the backup next to the live database. Only if that works does it stop the app and swap the two. The old one stays as `course_before_DATE`, so you can go back:

```bash
docker compose stop app
docker compose exec db psql -U postgres -c 'ALTER DATABASE course RENAME TO course_bad' \
                                        -c 'ALTER DATABASE course_before_DATE RENAME TO course'
docker compose start app
```

Sessions are part of a backup. After a restore because of an **attack**, sign everyone out:

```bash
docker compose exec db psql -U postgres -d course -c 'DELETE FROM auth_sessions'
```

## The server is gone

1. New server: steps 1 to 4 of [DEPLOYMENT.md](DEPLOYMENT.md).
2. `.env` from your password manager. `scripts/deploy.sh`.
3. Download and decrypt the newest copy, as above. `scripts/restore.sh`.
4. Check the site, and turn the nightly job on again.
