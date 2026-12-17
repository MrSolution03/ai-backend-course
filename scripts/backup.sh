#!/usr/bin/env bash
# Saves the database, checks the file, copies it to another place, and only then removes old ones.
# Prints "BACKUP OK" at the end. Alert yourself when that line is missing.
set -euo pipefail
umask 077 # the file holds email addresses and password hashes
. "$(dirname "$0")/lib.sh"

DIR=$(setting BACKUP_DIR backups)
KEEP=$(setting BACKUP_KEEP 14)
REMOTE=$(setting BACKUP_REMOTE "")
RECIPIENT=$(setting BACKUP_AGE_RECIPIENT "")
[[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || fail "BACKUP_KEEP must be a number of 1 or more"

mkdir -p "$DIR"
FILE="$DIR/course-$(date -u +%Y%m%dT%H%M%SZ).dump"
PART="$FILE.part"
trap 'rm -f "$PART"' EXIT

db pg_dump -U postgres -Fc course > "$PART" || fail "pg_dump stopped with an error"
# Reading the table of contents proves that the file is a complete archive with our tables.
LIST=$(db pg_restore --list < "$PART") || fail "the new file cannot be read"
for table in users lesson_progress milestone_progress alembic_version; do
  grep -q "TABLE DATA public $table " <<< "$LIST" || fail "the new file has no table $table"
done
mv "$PART" "$FILE"
(cd "$DIR" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256")
say "saved $FILE ($(du -h "$FILE" | cut -f1))"

if [ -n "$REMOTE" ]; then
  [ -n "$RECIPIENT" ] || fail "BACKUP_AGE_RECIPIENT is empty. A backup must not leave the server unencrypted"
  age -r "$RECIPIENT" -o "$FILE.age" "$FILE"
  rclone copyto "$FILE.age" "$REMOTE/$(basename "$FILE").age" || fail "the copy to $REMOTE did not work"
  rm "$FILE.age"
  say "copied to $REMOTE"
else
  say "WARNING: BACKUP_REMOTE is not set. This copy does not survive the loss of this server."
fi

# Counts files, not days: if backups stop, the last good ones are never deleted.
ls -1 "$DIR"/course-*.dump | sort -r | tail -n "+$((KEEP + 1))" | while read -r old; do
  rm -f "$old" "$old.sha256"
  say "removed $old"
done
say "BACKUP OK"
