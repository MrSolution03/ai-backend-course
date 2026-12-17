#!/usr/bin/env bash
# Run on the server, inside the project folder, after  git pull  or  git checkout TAG.
# Backup, build, migrate, start, check. If the new version is not healthy, the old one returns.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "there are changes that are not committed"
NEW=$(git rev-parse --short=12 HEAD)
[ -f .env ] || fail "there is no .env. See docs/DEPLOYMENT.md"
OLD=$(sed -n 's/^RELEASE=//p' .env | tail -n 1)
export RELEASE="$NEW"

say "building $NEW (running now: ${OLD:-nothing})"
docker compose build app
if [ -n "$OLD" ]; then scripts/backup.sh; fi

if docker compose up -d && wait_ready; then
  # Kept in .env, so every later "docker compose" command uses this version too.
  if grep -q '^RELEASE=' .env; then sed -i "s/^RELEASE=.*/RELEASE=$NEW/" .env; else printf '\nRELEASE=%s\n' "$NEW" >> .env; fi
  say "DEPLOYED $NEW"
  exit 0
fi

docker compose logs --tail 40 migrate app >&2 || true
[ -n "$OLD" ] || fail "the first deployment did not become healthy. Read the log above"
say "not healthy, going back to $OLD"
# Only the app goes back. The schema stays: that is why migrations must work with the old code too.
{ RELEASE="$OLD" docker compose up -d --no-deps app && wait_ready; } || fail "the old version is not healthy either. See docs/RUNBOOK.md"
fail "rolled back to $OLD"
