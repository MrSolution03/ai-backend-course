# Shared by the operation scripts. Reads .env without running it as a program.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

setting() { # setting NAME DEFAULT: the environment wins, then .env, then the default
  local value="${!1:-}"
  if [ -z "$value" ] && [ -f .env ]; then
    value=$(sed -n "s/^$1=//p" .env | tail -n 1)
  fi
  printf '%s' "${value:-$2}"
}

db() { docker compose exec -T db "$@"; }
sql() { db psql -U postgres -v ON_ERROR_STOP=1 -At "$@"; }
say() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
fail() { printf 'FAILED: %s\n' "$*" >&2; exit 1; }

wait_ready() { # up to 2 minutes; asks the app itself, so it also proves that the database answers
  local port; port=$(setting APP_PORT 8000)
  for _ in $(seq 1 "${WAIT_TRIES:-60}"); do
    curl -fsS -m 3 "http://localhost:$port/api/health/ready" 2> /dev/null | grep -qxF '{"status":"ok"}' && return 0 # another site on this port may also answer 200
    sleep 2
  done
  return 1
}
