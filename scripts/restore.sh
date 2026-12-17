#!/usr/bin/env bash
# Replaces the live database with a backup. The old database is kept under another name.
# Usage: scripts/restore.sh backups/course-....dump
set -euo pipefail
. "$(dirname "$0")/lib.sh"

FILE=${1:?Usage: scripts/restore.sh FILE}
[ -f "$FILE" ] || fail "$FILE does not exist"
if [ -f "$FILE.sha256" ]; then
  (cd "$(dirname "$FILE")" && sha256sum --quiet -c "$(basename "$FILE").sha256") || fail "the file has changed since it was written"
fi
STAMP=$(date -u +%Y%m%d_%H%M%S)

echo "This replaces the live data with $FILE."
echo "Everything that learners saved after that backup will no longer be visible."
read -r -p "Type  restore  to continue: " answer
[ "$answer" = restore ] || fail "nothing was changed"

# Restore next to the live database first. If this fails, nothing has happened.
sql -qc "CREATE DATABASE course_new_$STAMP OWNER course ENCODING 'UTF8' TEMPLATE template0"
if ! db pg_restore -U postgres -d "course_new_$STAMP" --no-owner --role=course --exit-on-error < "$FILE"; then
  sql -qc "DROP DATABASE course_new_$STAMP"
  fail "the backup could not be restored. The live database was not touched"
fi
sql -qc "REVOKE ALL ON DATABASE course_new_$STAMP FROM PUBLIC"

docker compose stop app
sql -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'course'" > /dev/null
if [ "$(sql -c "SELECT count(*) FROM pg_database WHERE datname = 'course'")" = 1 ]; then
  sql -qc "ALTER DATABASE course RENAME TO course_before_$STAMP"
fi
sql -qc "ALTER DATABASE course_new_$STAMP RENAME TO course"

docker compose up -d app # also runs migrations, if the backup is older than the code
wait_ready || fail "the data is restored, but the app is not healthy. Look at: docker compose logs app"
echo "RESTORED from $FILE."
echo "The previous data is in the database course_before_$STAMP. When you are sure, remove it with:"
echo "  docker compose exec db dropdb -U postgres course_before_$STAMP"
