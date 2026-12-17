---
id: ops-compose
title: Containers and Compose
minutes: 50
objective: Package a service as an image, run it with a database through Docker Compose, and know where the data lives.
terms: [Image, Container, Docker Compose, Volume, Port]
predict:
  prompt: |
    A PostgreSQL container has no volume. You run `docker compose down` and then `docker compose up -d`. What happened to the data?
  options:
    - It is still there, because the image is the same
    - It is gone, because it lived inside the container that was removed
    - It was saved in the image
  answer: 1
  why: |
    `down` removes containers. Whatever was written only inside a container goes with it. Data that must survive belongs in a named volume. And `down -v` removes the volumes as well, so read that flag twice.
exercise:
  title: Inspect a Compose file
  brief: |
    Reviewing configuration is a skill you can automate. Write `review(config)`. It receives a Compose file as a Python dictionary and returns a **sorted** list of findings in the form `"service: problem"`.

    - `"db: port open to the internet"` when an entry in `ports` does not begin with `127.0.0.1:`. The service named `proxy` is allowed to be public
    - `"api: secret in file"` when an `environment` value whose name contains `PASSWORD` or `SECRET` does not begin with `${`
    - `"db: no volume"` when the image name begins with `postgres` and the service has no `volumes`
    - `"api: no fixed version"` when the image has no tag or the tag is `latest`. Services without `image` are built locally, so skip them
  starter: |
    CONFIG = {
        "services": {
            "proxy": {"image": "caddy:2.10", "ports": ["80:80", "443:443"]},
            "api": {
                "image": "toolshed",
                "ports": ["127.0.0.1:8000:8000"],
                "environment": {"SECRET_KEY": "abc123", "LOG_LEVEL": "info"},
            },
            "db": {
                "image": "postgres:latest",
                "ports": ["5432:5432"],
                "environment": {"POSTGRES_PASSWORD": "${POSTGRES_PASSWORD}"},
            },
        }
    }

    def review(config):
        findings = []
        for name, service in config["services"].items():
            if "volumes" not in service:
                findings.append(name + ": no volume")
        return findings

    for finding in review(CONFIG):
        print(finding)
  checks: |
    def one(ns, name, **service):
        return ns["review"]({"services": {name: service}})

    def check_ports(ns):
        """Open ports are found, local ones and the proxy are fine"""
        assert one(ns, "db", image="x:1", ports=["5432:5432"]) == ["db: port open to the internet"]
        assert one(ns, "db", image="x:1", ports=["127.0.0.1:5432:5432"]) == []
        assert one(ns, "proxy", image="x:1", ports=["80:80"]) == []

    def check_secrets(ns):
        """Passwords in the file are found, references to variables are fine"""
        assert one(ns, "api", image="x:1", environment={"DB_PASSWORD": "hunter2"}) == ["api: secret in file"]
        assert one(ns, "api", image="x:1", environment={"DB_PASSWORD": "${DB_PASSWORD}", "PORT": "1"}) == []

    def check_volume(ns):
        """Only a postgres service needs a volume"""
        assert one(ns, "db", image="postgres:18") == ["db: no volume"]
        assert one(ns, "db", image="postgres:18", volumes=["data:/var/lib/postgresql"]) == []
        assert one(ns, "api", image="x:1") == []

    def check_version(ns):
        """Missing tags and 'latest' are found, local builds are skipped"""
        assert one(ns, "api", image="toolshed") == ["api: no fixed version"]
        assert one(ns, "api", image="toolshed:latest") == ["api: no fixed version"]
        assert one(ns, "api", build=".") == []
        assert one(ns, "api", image="registry.example:5000/toolshed") == ["api: no fixed version"], "the colon here belongs to the port of the registry, not to a tag"

    def check_example(ns):
        """The example has five findings, sorted"""
        got = ns["review"](ns["CONFIG"])
        assert got == ["api: no fixed version", "api: secret in file", "db: no fixed version", "db: no volume", "db: port open to the internet"], f"got {got}"
  hints:
    - Write one rule at a time and run the checks after each. `service.get("ports", [])` gives an empty list when there are no ports.
    - "The tag is the part after `:`, but only in the last part of the name: `image.rsplit(\"/\", 1)[-1]`. Then `.partition(\":\")` gives the name and the tag."
    - "`any(not p.startswith(\"127.0.0.1:\") for p in service.get(\"ports\", []))` with `name != \"proxy\"`. For secrets, loop over `service.get(\"environment\", {}).items()`. At the end `return sorted(findings)`."
  solution: |
    CONFIG = {
        "services": {
            "proxy": {"image": "caddy:2.10", "ports": ["80:80", "443:443"]},
            "api": {
                "image": "toolshed",
                "ports": ["127.0.0.1:8000:8000"],
                "environment": {"SECRET_KEY": "abc123", "LOG_LEVEL": "info"},
            },
            "db": {
                "image": "postgres:latest",
                "ports": ["5432:5432"],
                "environment": {"POSTGRES_PASSWORD": "${POSTGRES_PASSWORD}"},
            },
        }
    }

    def review(config):
        findings = []
        for name, service in config["services"].items():
            ports = service.get("ports", [])
            if name != "proxy" and any(not p.startswith("127.0.0.1:") for p in ports):
                findings.append(f"{name}: port open to the internet")

            for key, value in service.get("environment", {}).items():
                if ("PASSWORD" in key or "SECRET" in key) and not str(value).startswith("${"):
                    findings.append(f"{name}: secret in file")

            image = service.get("image", "")
            if image.startswith("postgres") and not service.get("volumes"):
                findings.append(f"{name}: no volume")
            if image:
                tag = image.rsplit("/", 1)[-1].partition(":")[2]
                if tag in ("", "latest"):
                    findings.append(f"{name}: no fixed version")
        return sorted(findings)

    for finding in review(CONFIG):
        print(finding)
  solution_note: |
    A checker finds only what it was told to look for. This one would miss a password inside a `DATABASE_URL`, for example. An empty result means "none of my four rules matched". It does not mean "this file is safe".
local: |
  Package your `toolshed` project. The `Dockerfile` and `compose.yml` of this website are complete examples you can compare with.

  ```dockerfile
  FROM python:3.13-slim
  WORKDIR /srv
  COPY requirements.lock .
  RUN pip install --no-cache-dir -r requirements.lock
  COPY toolshed ./toolshed
  RUN useradd --system --no-create-home app
  USER app
  CMD ["uvicorn", "toolshed.main:app", "--host", "0.0.0.0", "--port", "8000"]
  ```

  Then prove where the data lives:

  1. Start everything, and create a tool through the API.
  2. `docker compose down`, then `up -d`. The tool is still there.
  3. `docker compose down -v`, then `up -d`. It is gone. Do this only with test data.
ai:
  goal: Understand a file line by line before you run it.
  prompt: |
    Explain this Compose file to me: [paste it, without secrets]

    For each service, in a table: what it does, which ports are reachable from where
    (the internet, this computer only, other containers only), where its data is stored,
    and what is lost with "down" and with "down -v".
    Then list the settings whose effect depends on the Docker version or on the image,
    so that I can check the documentation.
  good: |
    The column "reachable from where" is the important one. `"5432:5432"` is reachable from other machines, and `"127.0.0.1:5432:5432"` only from this one. The mount path of the PostgreSQL image is a good example of "depends on the version". It changed with version 18, so older examples can be wrong for new images.
  verify:
    - I checked the open ports with `docker compose ps`.
    - I tested both `down` and `down -v` with test data.
    - I checked the volume path on the official page of the image.
challenge:
  kind: debug
  title: The API that cannot find its database
  intro: Both containers are running. The API stops with "connection refused" on localhost, port 5432.
  code: |
    services:
      api:
        build: .
        environment:
          DATABASE_URL: postgresql+psycopg://app:${DB_PASSWORD}@localhost:5432/app
      db:
        image: postgres:18
        environment:
          POSTGRES_USER: app
          POSTGRES_PASSWORD: ${DB_PASSWORD}
        volumes:
          - data:/var/lib/postgresql
    volumes:
      data:
  lang: yaml
  question: |
    Why is `localhost` wrong here? After you correct it, the API still fails sometimes, but only at the very first start. Why?
  answer: |
    Inside a container, `localhost` is the container itself. Compose gives each service a name on a private network, so the address is `@db:5432`. No `ports` entry is needed for that.

    The second problem: the first start of PostgreSQL takes a few seconds, and "container started" does not mean "database ready". Add a health check and wait for it:

    ```yaml
      db:
        healthcheck:
          test: ["CMD-SHELL", "pg_isready -U app"]
          interval: 5s
          retries: 10
      api:
        depends_on:
          db:
            condition: service_healthy
    ```
checkpoint:
  questions:
    - prompt: What is the relation between an image and a container?
      options:
        - They are two words for the same thing
        - An image is the packaged template. A container is a running instance of it
        - A container is stored inside an image
      answer: 1
      why: You can start many containers from one image. Changes inside a container do not change the image.
    - prompt: Your API talks to the database through the Compose network. Does the database need `ports`?
      options: ["Yes, always", "No. `ports` is only for access from outside the network"]
      answer: 1
      why: Every open port is an additional door. A database on the open internet is found by bots quickly.
  explain:
    prompt: |
      Explain to someone new what `docker compose down`, `docker compose down -v` and deleting the server each do to the data. Then say what protects you in the last case.
    rubric:
      - I said that a named volume survives `down`
      - I said that `-v` deletes the volume
      - I said that a volume is not a backup, because it is on the same machine
    model: |
      `down` stops and removes the containers, but the named volume stays, so the data is there at the next start. With `-v` the volume is deleted too, and the data is gone. If the server is deleted or its disk breaks, the volume is lost with it, because it is only a folder on that disk. Only a backup in another place helps then, and only if I have tested that I can restore it.
recap:
  - Containers are replaceable. Data belongs in named volumes.
  - Publish only the ports that must be public. Between services, use the service name.
  - Fix the versions of your images, and run your app as an ordinary user.
refs:
  - {title: "Docker Compose: how it works", url: "https://docs.docker.com/compose/intro/compose-application-model/"}
  - {title: "Docker: volumes", url: "https://docs.docker.com/engine/storage/volumes/"}
  - {title: "PostgreSQL official image (read the PGDATA section)", url: "https://hub.docker.com/_/postgres"}
  - {title: "FastAPI in containers", url: "https://fastapi.tiangolo.com/deployment/docker/"}
---
"It works on my computer" means that your computer has something the server does not have: a Python version, a library, a setting you forgot. A **container** packages the program together with everything it needs.

- An **image** is a template: files plus a start command. You build it from a `Dockerfile`.
- A **container** is a running copy of an image. You can delete it and start a new one at any time.
- A **volume** is storage outside the container. It stays when the container is deleted.

**Docker Compose** describes several containers in one file:

```yaml
services:
  api:
    build: .
    environment:
      DATABASE_URL: postgresql+psycopg://app:${DB_PASSWORD}@db:5432/app
    ports:
      - "127.0.0.1:8000:8000"        # reachable only from this computer
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:18
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - data:/var/lib/postgresql      # this path is for version 18 and newer
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app"]
      interval: 5s
      retries: 10

volumes:
  data:
```

`${DB_PASSWORD}` is read from the environment or from a local `.env` file, so the password is not in Git.

Try the commands below before you use them on something you care about.

[[sim:compose]]

## Ports

`"8000:8000"` opens the port on **all** network addresses of the machine. `"127.0.0.1:8000:8000"` opens it only for the machine itself. No `ports` at all means that only the other containers can reach the service. For a database, that is usually what you want.

## Containers are not a wall

A container separates programs. It is not a perfect security barrier. Run your app as an ordinary user and not as root, use current base images, and do not give a container access to the Docker socket without a very good reason.
