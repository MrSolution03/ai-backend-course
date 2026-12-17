#!/usr/bin/env bash
# Restores a backup into a new, temporary database, compares it with the live one, and removes it.
# The live database is only read. Usage: scripts/verify_restore.sh [backups/course-....dump]
set -euo pipefail
. "$(dirname "$0")/lib.sh"

FILE=${1:-$(ls -1 "$(setting BACKUP_DIR backups)"/course-*.dump 2>/dev/null | sort | tail -n 1 || true)}
[ -f "$FILE" ] || fail "no backup file found. Run scripts/backup.sh first"
if [ -f "$FILE.sha256" ]; then
  (cd "$(dirname "$FILE")" && sha256sum --quiet -c "$(basename "$FILE").sha256") || fail "the file has changed since it was written"
fi

TEMP="restore_check_$(date +%s)"
START=$(date +%s)
trap 'sql -qc "DROP DATABASE IF EXISTS $TEMP"' EXIT
sql -qc "CREATE DATABASE $TEMP OWNER course ENCODING 'UTF8' TEMPLATE template0"
db pg_restore -U postgres -d "$TEMP" --no-owner --role=course --exit-on-error < "$FILE" || fail "pg_restore stopped with an error"

Q="SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM lesson_progress), (SELECT count(*) FROM milestone_progress),
   (SELECT version_num FROM alembic_version), (SELECT max(updated_at) FROM lesson_progress)"
RESTORED=$(sql -F ' | ' -d "$TEMP" -c "$Q")
LIVE=$(sql -F ' | ' -d course -c "$Q")
[ "$(sql -d "$TEMP" -c 'SELECT count(*) FROM users')" -gt 0 ] || echo "Note: this backup has no accounts. Is that what you expect?"
echo "              users | lessons | milestones | schema | newest change"
echo "in the backup: $RESTORED"
echo "live now:      $LIVE"
echo "RESTORE OK: $FILE in $(($(date +%s) - START)) s. The numbers may differ only by what changed since the backup."
echo "Write the date and the duration into your runbook."
