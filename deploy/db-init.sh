#!/bin/bash
# Runs once, when the database volume is empty. The app gets its own role, which owns one
# database and nothing else. The superuser password is never given to the app.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -U postgres -v password="$COURSE_DB_PASSWORD" <<'SQL'
CREATE ROLE course LOGIN PASSWORD :'password';
CREATE DATABASE course OWNER course ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE course FROM PUBLIC;
SQL
