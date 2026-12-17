# Runbook

Short steps for a bad moment. Run them in the project folder on the server.

| Fill in | |
| --- | --- |
| Address of the site | |
| Provider console, for when SSH fails | |
| Where the backups are | |
| Last successful restore test (date, duration) | |

## Look first

```bash
docker compose ps                                  # what runs, what is healthy
curl -s localhost:8000/api/health/live             # does the app answer?
curl -s localhost:8000/api/health/ready            # does it reach the database?
docker compose logs --since 15m app | tail -50
df -h / ; free -m
```

| You see | Go to |
| --- | --- |
| No answer from outside, "ready" is ok here | The proxy |
| "live" ok, "ready" 503 | The database |
| No answer at all | The app |
| Disk over 90% | The disk is full |

## One failed request

Every answer has the header `X-Request-ID`, and every error shows it. Ask the user for it, then:

```bash
docker compose logs app | grep REQUEST_ID
```

## The app

```bash
docker compose logs --tail 50 migrate app
docker compose up -d app
```

If it began with a new version, go back first and search later: "Go back by hand" in [DEPLOYMENT.md](DEPLOYMENT.md).

## The database

```bash
docker compose logs --tail 50 db
docker compose up -d db
```

The app recovers without a restart when the database is back. **Never** run `docker compose down -v`, and never delete the volume to "clean up". If the data is damaged, read [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## The proxy

```bash
docker compose logs --tail 50 proxy
dig +short YOUR_DOMAIN                             # still this server?
```

Certificate errors usually mean wrong DNS, or that port 80 or 443 is closed, also in the provider's firewall.

## The disk is full

```bash
sudo du -xh / --max-depth=2 | sort -h | tail -20
docker system df
docker image prune -a --filter "until=720h"        # unused images older than 30 days
```

## Someone forgot a password

```bash
docker compose exec app python -m app.cli reset-password EMAIL
```

First make sure that the request really comes from that person.

## Something looks like an attack

1. Take the site offline: `docker compose stop proxy`.
2. Keep evidence: `docker compose logs --timestamps > incident.log`, and copy it to your computer.
3. From another computer, change the passwords of the provider, the domain, the repository and the backup storage.
4. Build a **new** server. Do not repair this one. Use new passwords in `.env`.
5. Restore a backup from before the attack. Delete all sessions.
6. Tell the people whose data may be affected. The law may give you a deadline.
7. Write down what happened and what you will change.
