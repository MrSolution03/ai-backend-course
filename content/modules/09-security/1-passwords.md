---
id: sec-passwords
title: Threats, passwords and sessions
minutes: 50
objective: Find the main threats to a service, store passwords so that a leak does less harm, and manage sign-in sessions.
terms: [Threat model, Password hash, Salt, Session, Token, Rate limiting]
predict:
  prompt: |
    A site stores passwords as plain SHA-256 values. The database leaks. Two members have the same stored value. What does the attacker learn?
  options:
    - Nothing, because SHA-256 cannot be reversed
    - That both have the same password. Fast guessing will probably reveal it
    - Only the length of the passwords
  answer: 1
  why: |
    Nobody needs to reverse the hash. The attacker hashes millions of common passwords per second and compares. A password hash must be *slow*, and *salted*, so that equal passwords give different values.
exercise:
  title: Store and check a password
  brief: |
    The Python in your browser has no real password hash, so `slow_hash` is a **stand-in for practice**. It shows the idea: slow on purpose, and with a salt. Never use it in a real project. There you will use **Argon2id** from a library.

    1. `hash_password(password)` returns text in the form `salt$hash`, both as hex. Use a **new random salt** of 16 bytes each time.
    2. `verify(password, stored)` returns `True` or `False`. Compare with `hmac.compare_digest`. Return `False` for damaged stored values. Never crash.
    3. `login(users, email, password)` returns the **same** text, `"Email or password is wrong"`, for an unknown email and for a wrong password, and `"welcome"` when both are right.
  starter: |
    import hashlib
    import hmac
    import secrets

    def slow_hash(password, salt):
        """Practice only: repeats a fast hash 20,000 times. Real projects use Argon2id."""
        value = password.encode()
        for _ in range(20_000):
            value = hashlib.sha256(salt + value).digest()
        return value

    def hash_password(password):
        return hashlib.sha256(password.encode()).hexdigest()

    def verify(password, stored):
        return hash_password(password) == stored

    def login(users, email, password):
        if email not in users:
            return "No account with this email"
        if not verify(password, users[email]):
            return "Wrong password"
        return "welcome"

    users = {"ada@example.com": hash_password("correct horse")}
    print(users)
    print(login(users, "ada@example.com", "correct horse"))
    print(login(users, "bob@example.com", "x"))
  checks: |
    def check_salt(ns):
        """The same password gives a different value each time"""
        a, b = ns["hash_password"]("secret"), ns["hash_password"]("secret")
        assert a != b, "both values are equal, so the salt is missing or fixed"

    def check_format(ns):
        """The value is salt$hash, with a salt of 16 bytes"""
        value = ns["hash_password"]("secret")
        assert value.count("$") == 1, f"expected one $ in {value!r}"
        salt, digest = value.split("$")
        assert len(bytes.fromhex(salt)) == 16, "the salt should have 16 bytes"
        assert len(bytes.fromhex(digest)) >= 32, "the hash is too short"

    def check_slow(ns):
        """It uses slow_hash and not a fast hash"""
        salt, digest = ns["hash_password"]("secret").split("$")
        assert bytes.fromhex(digest) == ns["slow_hash"]("secret", bytes.fromhex(salt)), "the hash does not come from slow_hash"

    def check_verify(ns):
        """The right password is accepted and a wrong one refused"""
        stored = ns["hash_password"]("secret")
        assert ns["verify"]("secret", stored) is True
        assert ns["verify"]("Secret", stored) is False

    def check_damaged(ns):
        """Damaged stored values give False, not a crash"""
        for bad in ("", "abc", "zz$zz", "$"):
            assert ns["verify"]("secret", bad) is False, f"{bad!r} was not refused"

    def check_message(ns):
        """Unknown email and wrong password look the same"""
        users = {"a@b.c": ns["hash_password"]("secret")}
        one = ns["login"](users, "a@b.c", "wrong")
        two = ns["login"](users, "x@y.z", "wrong")
        assert one == two == "Email or password is wrong", f"got {one!r} and {two!r}"
        assert ns["login"](users, "a@b.c", "secret") == "welcome"
  hints:
    - To check a password later, you need the salt that was used. That is why it is stored next to the hash. The salt is not a secret.
    - "`salt = secrets.token_bytes(16)`, and `salt.hex()` gives text. `bytes.fromhex(text)` goes back, and raises `ValueError` when the text is not hex."
    - "In `verify`: `try: salt_hex, hash_hex = stored.split(\"$\")`, convert both, and on `ValueError` return `False`. Then `hmac.compare_digest(slow_hash(password, salt), expected)`."
  solution: |
    import hashlib
    import hmac
    import secrets

    def slow_hash(password, salt):
        """Practice only: repeats a fast hash 20,000 times. Real projects use Argon2id."""
        value = password.encode()
        for _ in range(20_000):
            value = hashlib.sha256(salt + value).digest()
        return value

    def hash_password(password):
        salt = secrets.token_bytes(16)
        return f"{salt.hex()}${slow_hash(password, salt).hex()}"

    def verify(password, stored):
        try:
            salt_hex, hash_hex = stored.split("$")
            salt, expected = bytes.fromhex(salt_hex), bytes.fromhex(hash_hex)
        except ValueError:
            return False
        return hmac.compare_digest(slow_hash(password, salt), expected)

    NOBODY = hash_password(secrets.token_hex(16))

    def login(users, email, password):
        stored = users.get(email, NOBODY)
        if verify(password, stored) and email in users:
            return "welcome"
        return "Email or password is wrong"

    users = {"ada@example.com": hash_password("correct horse")}
    print(users)
    print(login(users, "ada@example.com", "correct horse"))
    print(login(users, "bob@example.com", "x"))
  solution_note: |
    `NOBODY` makes an unknown email take about as long as a known one. Otherwise an attacker could measure the time and learn who has an account. **Do not copy `slow_hash`.** A home-made method is easy to attack with special hardware. Real password hashes also need a lot of memory, which makes mass guessing expensive. Use a library such as `argon2-cffi`.
local: |
  In your project, use Argon2id:

  ```bash
  pip install argon2-cffi
  ```

  ```python
  from argon2 import PasswordHasher
  from argon2.exceptions import InvalidHashError, VerificationError

  hasher = PasswordHasher()
  stored = hasher.hash("correct horse")    # contains the algorithm, settings, salt and hash

  def verify(password, stored):
      try:
          return hasher.verify(stored, password)
      except (VerificationError, InvalidHashError):
          return False
  ```

  Compare it with `app/security.py` in the source code of this website.
ai:
  goal: Build a threat list for your own system.
  prompt: |
    System: an API for a tool-lending workshop. 80 members sign in with email and password.
    Stored: names, emails, loans. One small server, one maintainer, open registration.

    List the ten most realistic threats. For each: who would do it, what they gain,
    how likely it is HERE, the cheapest useful protection, and how I could test that
    the protection works.
    Leave out threats that need a government. Say which ones depend on facts you do not have.
  good: |
    Near the top are ordinary things: reused passwords from other leaks, reading another member's loans by changing an id, a forgotten debug page, a lost backup. If it starts with exotic encryption attacks, ask again for *likely* ones. The column "how I could test" turns the list into work.
  verify:
    - I ranked the list myself, with my knowledge of the real users.
    - For the top five, there is a test or a dated check.
    - I compared it with the OWASP Top 10 to find what is missing.
challenge:
  kind: ai-mistake
  title: The token that never ends
  intro: You asked for "simple login with JWT". A JWT is a signed token that the server can check without a database.
  code: |
    SECRET_KEY = "supersecretkey123"

    def create_token(user):
        return jwt.encode(
            {"sub": user.email, "password": user.password_hash, "role": user.role},
            SECRET_KEY,
            algorithm="HS256",
        )
  question: |
    Find at least four problems. One of them can be seen by anyone who has a token.
  answer: |
    1. The payload of a JWT is **signed, not encrypted**. Anyone with the token can read the password hash.
    2. The key is in the source code and easy to guess. Whoever knows it can create a token for any user and any role.
    3. There is no expiry (`exp`), so a stolen token works forever.
    4. It cannot be revoked. If a member is blocked or loses a phone, the token still works.
    5. The role is frozen in the token and stays "admin" after you remove the right.

    For one service with one database, a **server-side session** is simpler and safer: a random value in a cookie, its hash in the database. Deleting the row ends the session at once. JWTs are useful when several services must check identity without a shared database.
checkpoint:
  questions:
    - prompt: What does a salt do?
      options:
        - It keeps the password secret
        - It makes equal passwords look different, so each one must be attacked separately
        - It makes the hash reversible for the owner
      answer: 1
      why: The salt is stored openly next to the hash. Its value is that prepared tables and "crack one, get all" no longer work.
    - prompt: "A session cookie has the flag `HttpOnly`. What does it prevent?"
      options:
        - Sending the cookie without encryption
        - Reading the cookie from JavaScript on the page
        - Using the cookie after it expired
      answer: 1
      why: "`Secure` is the flag that requires HTTPS. `SameSite` limits when other sites can cause the cookie to be sent."
    - prompt: Why limit the number of sign-in attempts?
      options:
        - To save electricity
        - Because attackers try passwords from other leaks automatically, thousands of them
        - Because users forget their passwords
      answer: 1
      why: Slow hashing protects after a leak. Rate limiting protects the login page itself. It also protects your server, since each hash costs time.
  explain:
    prompt: |
      A friend says: "I encrypt passwords with a secret key, so I can send users their password if they forget it." Explain what is wrong, and describe a better design.
    rubric:
      - I explained the difference between encrypting and hashing
      - I said what happens when the server or the key is stolen
      - I described resetting the password instead of sending it
    model: |
      Encryption can be undone by anyone who has the key, and the key is on the same server as the data. If someone breaks in, they get every password, and many people use the same one for their email. A password hash cannot be undone, only guessed, and a slow one with a salt makes guessing expensive. Nobody should be able to send me my password. If I forget it, the site sends a link that works once and for a short time, and I choose a new one.
recap:
  - Start with likely threats, not with exotic ones.
  - Passwords go through a slow, salted hash from a maintained library. Argon2id is a good default today.
  - Prefer sessions you can delete. Give the same answer for an unknown email and a wrong password.
deeper: |
  The recommended settings for password hashes rise as computers get faster, so look them up when you build: the OWASP cheat sheet below is kept current. Store the settings inside the hash, as Argon2 libraries do, and re-hash a password at the next sign-in when the settings are old. Passkeys avoid passwords completely and are worth reading about. For many projects, sign-in through an established identity provider is the safer choice, at the cost of depending on it.
refs:
  - {title: "OWASP: password storage cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html"}
  - {title: "OWASP: session management cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html"}
  - {title: "OWASP Top 10", url: "https://owasp.org/www-project-top-ten/"}
  - {title: "FastAPI: security", url: "https://fastapi.tiangolo.com/tutorial/security/"}
---
Security is not a feature you add at the end. It is a habit of asking: *who could misuse this, and what would happen?*

## A small threat model

A **threat model** can be one page. Four questions are enough:

1. What do we have that is worth protecting? (emails, loans, the server itself)
2. Who might want it or break it? (bots, a curious member, a former volunteer)
3. How would they try? (reused passwords, changed ids, an old library)
4. What do we do about it, and what do we accept?

The last part matters. You cannot do everything. Write down what you decided to accept, so it is a decision and not a surprise.

## Authentication: who are you?

**Passwords.** You never need to know a password. You only need to check it. So store a **password hash**: a one-way result that is slow to calculate and contains a random **salt**. Use a maintained library, and never invent your own method.

**Sessions.** After signing in, the browser needs something to show with each request. A good default:

- create a long random **token** with `secrets.token_urlsafe(32)`
- send it in a cookie with `HttpOnly`, `Secure` and `SameSite=Lax`
- store only its *hash* in the database, with an expiry time
- delete the row when the user signs out

The token is random and long, so a fast hash such as SHA-256 is fine for it. Passwords are chosen by people, which is why they need a slow one.

## The sign-in door

- Give the same answer for "unknown email" and "wrong password".
- **Rate limiting**: allow a few attempts per account and per address, then make people wait.
- Accept long passwords. Length helps more than forced symbols.
- Never write passwords, tokens or cookies to the logs.

> No checklist makes a system "secure". It lowers known risks. Say which ones you handled, how you tested them, and which ones are left.
