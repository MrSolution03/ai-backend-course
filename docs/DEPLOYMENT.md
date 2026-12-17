# Deploy to a VPS

For any provider that gives you a Linux server with a public address. The commands are for Ubuntu LTS or Debian. Plan two hours for the first time.

You decide and run every step. Nothing in this project changes a server by itself.

**You need**

- a VPS with at least 1 GB of memory (2 GB is more comfortable) and 15 GB of disk. These are estimates: watch the real use
- a domain name whose DNS you can change
- an SSH key on your computer
- storage in another place, for backups

## 1. Secure the way in

Keep your first SSH session open until step 1 is finished. Find out now how to open the server's console at your provider. You need it if you lock yourself out.

```bash
# on the server, as root
adduser deploy
usermod -aG sudo deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
install -m 600 -o deploy -g deploy ~/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
```

From a **second terminal** on your computer, check `ssh deploy@SERVER` and then `sudo true`. Only if both work, continue:

```bash
printf 'PermitRootLogin no\nPasswordAuthentication no\n' | sudo tee /etc/ssh/sshd_config.d/00-course.conf
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication'     # both must say no
```

Open a third session to prove that you can still get in.

## 2. Updates and firewall

```bash
sudo apt update && sudo apt upgrade
sudo apt install unattended-upgrades git curl age rclone
sudo dpkg-reconfigure -plow unattended-upgrades

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw enable
```

**Docker goes around `ufw`** for ports that a container publishes ([documentation](https://docs.docker.com/engine/network/packet-filtering-firewalls/)). This project publishes only 80 and 443 to the world, and the app to `127.0.0.1`. If your provider has a firewall in its control panel, open the same three ports there and close everything else.

## 3. Docker

Install Docker Engine and the Compose plugin from the [official instructions](https://docs.docker.com/engine/install/). Do not use a script you have not read.

```bash
sudo usermod -aG docker deploy      # then sign in again
```

A member of the group `docker` can become root. Give it only to this account.

## 4. Domain

Create an `A` record, and an `AAAA` record only if the server really uses IPv6, that points to the server. Wait until `dig +short your-domain.example` shows the right address. Caddy can get a certificate only after that.

## 5. First deployment

```bash
git clone YOUR_REPOSITORY course && cd course
cp .env.example .env && chmod 600 .env
python3 -c "import secrets; print(secrets.token_urlsafe(32))"      # run twice, for the two passwords
nano .env
```

Set in `.env`:

```bash
POSTGRES_PASSWORD=...
COURSE_DB_PASSWORD=...
COMPOSE_FILE=compose.yml:compose.prod.yml
SITE_DOMAIN=your-domain.example
ALLOWED_HOSTS=your-domain.example,localhost
ALLOW_REGISTRATION=true
```

Put a copy of these values in your password manager, not only on the server.

```bash
scripts/deploy.sh
docker compose ps
```

Create your account on the site. Then set `ALLOW_REGISTRATION=false`, unless you want other people to sign up, and run `docker compose up -d app`.

### If the server already has a web server

Only one program can use ports 80 and 443. See who does: `sudo ss -ltnp | grep -E ':80 |:443 '`. If the answer is not empty, do not start our Caddy. Use these lines in `.env` instead, with a port that is free. `curl -I localhost:8010` must say "refused"; if something answers, choose another number:

```bash
COMPOSE_FILE=compose.yml:compose.shared.yml
APP_PORT=8010
```

With Nginx on the server, after `scripts/deploy.sh`:

```bash
sed -e 's/course.example.com/YOUR-DOMAIN/' -e 's/:8000/:8010/' deploy/nginx-site.conf | sudo tee /etc/nginx/sites-available/course
sudo ln -s /etc/nginx/sites-available/course /etc/nginx/sites-enabled/course
sudo nginx -t && sudo systemctl reload nginx      # -t first: a mistake would stop your other sites too
sudo certbot --nginx -d YOUR-DOMAIN
```

**Cloudflare:** set the record to "DNS only" (grey cloud) for a name with two levels, such as `course.api.example.com`. The free certificate at Cloudflare covers `*.example.com`, not deeper names.

## 6. Check from outside

From **another** computer:

```bash
curl -I https://your-domain.example                        # 200, and no certificate warning
curl -I http://your-domain.example                         # goes to https
curl https://your-domain.example/api/health/ready          # {"status":"ok"}
nmap -Pn -p 22,80,443,5432,8000 your-domain.example        # 5432 and 8000 must not be open
```

- [ ] Only 22, 80 and 443 are open
- [ ] Root and password sign-in over SSH are refused
- [ ] `https://your-domain.example/docs` answers 404
- [ ] Progress is still there after `docker compose down` and `docker compose up -d`
- [ ] A backup is in the other place, and **you have restored one** ([how](BACKUP_RESTORE.md))
- [ ] A service outside this server checks `/api/health/ready` and writes to you when it fails
- [ ] The date of this check is written in the runbook

A successful deployment does not prove that the server is secure. This list covers the known basics.

## New versions

```bash
git pull                     # or: git checkout v1.2
scripts/deploy.sh
```

The script refuses to run with uncommitted changes. It builds an image with the commit as its tag, takes a backup, runs the migrations, starts the new version and asks `/api/health/ready`. If there is no good answer within two minutes, it starts the previous image again.

Go back by hand:

```bash
docker image ls course-site                      # the versions on this server
nano .env                                        # set RELEASE=OLD_COMMIT
docker compose up -d --no-deps app
```

Going back does **not** undo migrations. Write them so that the previous version still works: add first, remove in a later release. If a migration damaged data, restore the backup.

## Regular work

| When | What |
| --- | --- |
| Automatic | Security updates of the system, nightly backup |
| Every month | `docker compose build --pull app && docker compose pull db proxy && scripts/deploy.sh`, then restart the server if it asks for it. Restore a backup as a test |
| Every three months | Update Python packages: `uv pip compile pyproject.toml --universal --python-version 3.12 --generate-hashes --upgrade -o requirements.lock`, run the tests, deploy. Repeat the list in step 6 |
| When the disk fills | `docker image prune` removes unused images. Never use `down -v`: it deletes the database |

**PostgreSQL major versions.** Updates within version 18 are simple. Going from 18 to 19 is not: the data files are different. Make a backup, read the notes of the [image](https://hub.docker.com/_/postgres), start the new version with a new volume, and restore into it.
