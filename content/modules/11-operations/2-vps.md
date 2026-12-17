---
id: ops-vps
title: Your server on the internet
minutes: 60
objective: Deploy to a VPS with a reverse proxy, TLS and a firewall, and go back to the last version when something breaks.
terms: [VPS, Reverse proxy, TLS, Firewall, Rollback, SSH]
predict:
  prompt: |
    Your server has the firewall `ufw`, which blocks everything except ports 22, 80 and 443. Your Compose file contains `ports: ["5432:5432"]` for the database. Can a stranger reach port 5432?
  options:
    - No, the firewall blocks it
    - Yes, probably. Docker sets its own network rules, and ufw does not filter published ports
    - Only if they know the password
  answer: 1
  why: |
    Docker forwards published ports before `ufw` sees the traffic. Its documentation says that the two are not compatible. `ufw status` looks safe while the port is open. So do not publish the port at all, and check from *another* machine.
exercise:
  title: Deploy with a way back
  brief: |
    A deployment script is a list of steps and a decision after each one. Write `deploy(new, current, steps)`. `steps` is an object with the functions `backup()`, `migrate(version)`, `start(version)` and `healthy()`. Each returns `True` or `False`.

    1. `backup()` comes first. If it fails, return `"stopped: no backup"` and touch nothing.
    2. Then `migrate(new)`. If it fails, return `"stopped: migration failed"`. The old version is still running.
    3. Then `start(new)`, and ask `healthy()` up to **3 times**. One `True` is enough: return `"deployed NEW"`, for example `"deployed v2"`.
    4. If it does not become healthy, call `start(current)` and return `"rolled back to v1"`.
  starter: |
    class Practice:
        """Records the steps, so you can see what your script did."""
        def __init__(self, **answers):
            self.log, self.answers = [], answers
        def _do(self, name, *args):
            self.log.append(" ".join([name, *args]))
            answer = self.answers.get(name, True)
            return answer.pop(0) if isinstance(answer, list) else answer
        def backup(self): return self._do("backup")
        def migrate(self, version): return self._do("migrate", version)
        def start(self, version): return self._do("start", version)
        def healthy(self): return self._do("healthy")

    def deploy(new, current, steps):
        steps.start(new)
        return f"deployed {new}"

    steps = Practice(healthy=[False, False, True])
    print(deploy("v2", "v1", steps))
    print(steps.log)
  checks: |
    def run(ns, **answers):
        steps = ns["Practice"](**answers)
        return ns["deploy"]("v2", "v1", steps), steps.log

    def check_good(ns):
        """A good deployment runs the steps in order"""
        result, log = run(ns)
        assert result == "deployed v2", result
        assert log == ["backup", "migrate v2", "start v2", "healthy"], f"steps: {log}"

    def check_backup(ns):
        """Without a backup nothing else happens"""
        result, log = run(ns, backup=False)
        assert result == "stopped: no backup" and log == ["backup"], f"{result}, steps: {log}"

    def check_migration(ns):
        """After a failed migration the new version is not started"""
        result, log = run(ns, migrate=False)
        assert result == "stopped: migration failed" and log == ["backup", "migrate v2"], f"{result}, steps: {log}"

    def check_slow(ns):
        """A slow start is accepted at the third health check"""
        result, log = run(ns, healthy=[False, False, True])
        assert result == "deployed v2" and log.count("healthy") == 3, f"{result}, steps: {log}"

    def check_rollback(ns):
        """An unhealthy version is replaced by the old one"""
        result, log = run(ns, healthy=[False, False, False, False, False])
        assert result == "rolled back to v1", result
        assert log.count("healthy") == 3, f"asked {log.count('healthy')} times"
        assert log[-1] == "start v1", f"the last step was {log[-1]}"
  hints:
    - Write the good case first, as four plain lines. Then add the decisions.
    - "`if not steps.backup(): return \"stopped: no backup\"`. Returning early keeps the code flat and easy to read."
    - "`for _ in range(3): if steps.healthy(): return f\"deployed {new}\"`. After the loop: `steps.start(current)` and return the rollback text."
  solution: |
    class Practice:
        """Records the steps, so you can see what your script did."""
        def __init__(self, **answers):
            self.log, self.answers = [], answers
        def _do(self, name, *args):
            self.log.append(" ".join([name, *args]))
            answer = self.answers.get(name, True)
            return answer.pop(0) if isinstance(answer, list) else answer
        def backup(self): return self._do("backup")
        def migrate(self, version): return self._do("migrate", version)
        def start(self, version): return self._do("start", version)
        def healthy(self): return self._do("healthy")

    def deploy(new, current, steps):
        if not steps.backup():
            return "stopped: no backup"
        if not steps.migrate(new):
            return "stopped: migration failed"
        steps.start(new)
        for _ in range(3):
            if steps.healthy():
                return f"deployed {new}"
        steps.start(current)
        return f"rolled back to {current}"

    steps = Practice(healthy=[False, False, True])
    print(deploy("v2", "v1", steps))
    print(steps.log)
  solution_note: |
    After a rollback, the *old* code runs with the *new* schema. This works only if the migration did not remove something the old version needs. That is the reason for "add, fill, switch, remove". A real script would also wait a few seconds between the health checks.
local: |
  You need a small VPS, a domain name, and about two hours. `docs/DEPLOYMENT.md` in the source code of this website is a complete guide with every command. The order:

  1. Create the server with a supported Linux version and your SSH key.
  2. Create an ordinary user with `sudo`. **Open a second terminal and test the new login** before you turn off password login and root login.
  3. Update the system and turn on automatic security updates.
  4. Set the firewall: allow SSH, 80 and 443. If your provider has a firewall in its control panel, use it too.
  5. Point the DNS record of your domain to the server.
  6. Install Docker from its official instructions. Copy the project, and create `.env` on the server.
  7. Start it. From **another** machine, check the certificate and the open ports.

  ```bash
  curl -I https://your-domain.example
  nmap -Pn your-domain.example        # scan only machines that belong to you
  ```
ai:
  goal: Use an assistant with a server without giving it the keys.
  prompt: |
    I am preparing a deployment to my own VPS (Ubuntu LTS, Docker Compose, Caddy, PostgreSQL).
    I will run every command myself.

    Review this plan: [paste your numbered plan, without IP addresses, domains or secrets]
    For each step: how do I check that it worked, how do I undo it, and could it lock me out?
    Put the steps that can lock me out or delete data at the top of your answer.
    Tell me which commands depend on the Ubuntu or Docker version.
  good: |
    It puts the SSH and firewall steps at the top, because a mistake there locks you out. It suggests keeping a second session open. If it gives you a one-line script from the internet to run as root, do not use it. You cannot review what you have not read.
  verify:
    - I can explain every command before I run it.
    - I know how to reach the server's console at my provider if SSH stops working.
    - I checked the result from outside, not only on the server.
challenge:
  kind: ai-mistake
  title: Just turn it off
  intro: The certificate did not work. After three messages, the assistant had "solved" it.
  code: |
    # 1. Firewall off, so the certificate check can get through
    sudo ufw disable

    # 2. Permissions
    sudo chmod -R 777 /srv/toolshed

    # 3. Accept the certificate on the client side
    curl -k https://tools.example.com/health      # works now
  lang: bash
  question: |
    What does each step really do? What would you check to find the actual cause?
  answer: |
    1. The whole server is open. Caddy needs only ports 80 and 443.
    2. Every user and program on the server can now read and change everything there, including `.env` with the passwords.
    3. `-k` tells curl to ignore certificate errors. The certificate is still broken, and only the message is gone.

    Find the cause: does the DNS record point to this server (`dig +short tools.example.com`)? Are ports 80 and 443 reachable from outside, also in the provider's firewall? What does the log say (`docker compose logs proxy`)? Usually it is the DNS record or a closed port.

    Undo all three steps. A fix that works by removing a protection is not a fix.
checkpoint:
  questions:
    - prompt: What does the reverse proxy do in this setup?
      options:
        - It stores the data
        - It receives traffic from the internet, handles HTTPS, and passes requests to the app
        - It replaces the firewall
      answer: 1
      why: Only the proxy is public. The app and the database stay on the private network.
    - prompt: You turn off SSH password login. What do you do first?
      options:
        - Restart the server
        - Open a second session and check that login with the key works
        - Delete the old key
      answer: 1
      why: If the key does not work and your only session closes, you are locked out.
    - prompt: How often should the server be updated?
      options:
        - Never, if it works
        - Security updates automatically, and the images and libraries on a regular day
        - Only after an attack
      answer: 1
      why: Most attacks use holes that were fixed long ago. A fixed day turns updates into routine.
  explain:
    prompt: |
      Describe the way of a request from a browser to your database on the VPS. For each part, say whether it is reachable from the internet, and how you checked it.
    rubric:
      - I named DNS, the proxy, the app and the database in order
      - I said where HTTPS ends
      - I said which ports are public, and that I checked from another machine
    model: |
      The browser asks DNS for the address of my domain and connects to port 443. There the proxy answers, shows the certificate and decrypts the request. It passes it on to the app over the private Docker network, and the app talks to the database on the same network. Only 80 and 443 are public, and SSH for me. I scanned my server from my laptop, not from the server itself, and saw only these ports. Port 5432 did not appear.
recap:
  - Only the proxy is public. Check this from another machine.
  - Never change SSH or firewall rules without a second way in.
  - A deployment has a backup before it, a health check after it, and a way back.
deeper: |
  **When something is wrong** (incident response), work in this order. Stop the damage: block access or take the service offline. Keep evidence: copy the logs before you restart things. Change every secret the server knew. Build a new server and restore the data, because a server that was broken into cannot be trusted again. Tell the people whose data may be affected. The law may give you a deadline. At the end, write down what happened and what you will change, without blaming anyone.
refs:
  - {title: "Docker: packet filtering and firewalls (read the ufw part)", url: "https://docs.docker.com/engine/network/packet-filtering-firewalls/"}
  - {title: "Docker: install the engine on Ubuntu", url: "https://docs.docker.com/engine/install/ubuntu/"}
  - {title: "Caddy: automatic HTTPS", url: "https://caddyserver.com/docs/automatic-https"}
  - {title: "Ubuntu Server: OpenSSH", url: "https://documentation.ubuntu.com/server/how-to/security/openssh-server/"}
---
A **VPS** (virtual private server) is a rented computer on the internet. You get an address, an administrator account, and full responsibility. Bots begin to try passwords within the first hours. That is normal, and a few basic steps handle it.

```text
internet --> firewall --> proxy (80, 443) --> app (private) --> database (private)
```

## The parts

- **SSH** is how you control the server. Use keys and not passwords, and an ordinary user with `sudo` and not root.
- The **firewall** closes every port you do not need. Remember that Docker goes around `ufw` for published ports.
- The **reverse proxy** is the only public program. We use Caddy, because it gets and renews TLS certificates by itself when your domain points to the server.
- The app and the database have **no** public ports.

## A deployment is a small ritual

1. Run the tests.
2. Take a backup.
3. Run the migrations.
4. Start the new version.
5. Check its health, and look at the logs for a few minutes.
6. If something is wrong, go back first and think later.

Going back (**rollback**) needs the old version. Give each version of your image its own tag, such as the Git commit, and write down which one is running.

```bash
docker compose ps
docker compose logs --since 10m app
```

## Be honest about the limits

One VPS is one machine. If it stops, your service stops. For a workshop with 80 members that is a reasonable choice. Write it down: "We accept some hours of downtime. We do not accept the loss of more than one day of data." The second sentence leads to the next lesson.
