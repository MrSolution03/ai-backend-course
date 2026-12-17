---
id: py-project
title: A project others can install
minutes: 50
objective: Set up a project with a virtual environment, declared dependencies, a clear package layout and automatic checks.
terms: [Virtual environment, Dependency, Package, Linter, Semantic versioning]
predict:
  prompt: |
    Your project file says `fastapi>=0.100`, and nothing records the exact version you used. A colleague installs the project one year later. What do they get?
  options:
    - Exactly the version you have
    - The newest FastAPI that fits the rule, which can be different from yours
    - Version 0.100
  answer: 1
  why: |
    `>=0.100` accepts every later version. That is why we keep two things: a *rule* for what is allowed, and a *lock file* with the exact versions that were tested together.
exercise:
  title: Find the drift
  brief: |
    Before a release you want to know if the installed packages are the ones you locked. Write `find_drift(locked, installed)`. Both are dictionaries from package name to version. Return a **sorted** list of messages:

    - `"missing: httpx"` when a locked package is not installed
    - `"changed: fastapi 0.115.0 -> 0.116.1"` when the version is different
    - `"extra: requests"` when something is installed that is not locked

    Package names ignore letter case, so `SQLAlchemy` and `sqlalchemy` are the same.
  starter: |
    LOCKED = {"fastapi": "0.115.0", "httpx": "0.28.1", "SQLAlchemy": "2.0.36"}
    INSTALLED = {"fastapi": "0.116.1", "sqlalchemy": "2.0.36", "requests": "2.32.3"}

    def find_drift(locked, installed):
        messages = []
        for name in locked:
            if installed[name] != locked[name]:
                messages.append("changed: " + name)
        return messages

    print(find_drift({"fastapi": "1"}, {"fastapi": "2"}))
  checks: |
    def check_changed(ns):
        """A different version is reported with both versions"""
        got = ns["find_drift"]({"fastapi": "0.115.0"}, {"fastapi": "0.116.1"})
        assert got == ["changed: fastapi 0.115.0 -> 0.116.1"], f"got {got}"

    def check_missing_extra(ns):
        """Missing and extra packages are reported"""
        got = ns["find_drift"]({"httpx": "1"}, {"requests": "2"})
        assert got == ["extra: requests", "missing: httpx"], f"got {got}"

    def check_case(ns):
        """Letter case in names does not matter"""
        got = ns["find_drift"]({"SQLAlchemy": "2"}, {"sqlalchemy": "2"})
        assert got == [], f"got {got}"

    def check_same(ns):
        """No drift gives an empty list"""
        assert ns["find_drift"]({"a": "1"}, {"a": "1"}) == []
  hints:
    - Make the names comparable before anything else. Build two new dictionaries with lower-case keys.
    - "You can go through all names at once with `set(locked) | set(installed)`, then ask for each name where it is missing."
    - "For each name: not in `installed` means missing, not in `locked` means extra, otherwise compare the versions. Return `sorted(messages)`."
  solution: |
    LOCKED = {"fastapi": "0.115.0", "httpx": "0.28.1", "SQLAlchemy": "2.0.36"}
    INSTALLED = {"fastapi": "0.116.1", "sqlalchemy": "2.0.36", "requests": "2.32.3"}

    def find_drift(locked, installed):
        locked = {name.lower(): version for name, version in locked.items()}
        installed = {name.lower(): version for name, version in installed.items()}
        messages = []
        for name in set(locked) | set(installed):
            if name not in installed:
                messages.append(f"missing: {name}")
            elif name not in locked:
                messages.append(f"extra: {name}")
            elif locked[name] != installed[name]:
                messages.append(f"changed: {name} {locked[name]} -> {installed[name]}")
        return sorted(messages)

    for message in find_drift(LOCKED, INSTALLED):
        print(message)
  solution_note: |
    Real tools also treat `-`, `_` and `.` in names as the same character. Our version does not, and the brief did not ask for it. When you use a small script like this, write down what it ignores.
local: |
  Create the project you will use for the rest of the course.

  ```bash
  mkdir toolshed && cd toolshed
  git init
  python3 -m venv .venv
  source .venv/bin/activate        # Windows: .venv\Scripts\activate
  ```

  Create `pyproject.toml`:

  ```toml
  [project]
  name = "toolshed"
  version = "0.1.0"
  requires-python = ">=3.12"
  dependencies = ["fastapi", "uvicorn"]

  [project.optional-dependencies]
  dev = ["pytest", "httpx2", "ruff"]

  [build-system]
  requires = ["setuptools>=75"]
  build-backend = "setuptools.build_meta"

  [tool.setuptools]
  packages = ["toolshed"]
  ```

  Then:

  ```bash
  mkdir toolshed tests && touch toolshed/__init__.py
  printf '.venv/\n__pycache__/\n*.egg-info/\n.env\n' > .gitignore
  pip install -e ".[dev]"
  pip freeze --exclude-editable > requirements.lock
  ruff format . && ruff check .
  git add . && git commit -m "Start the project"
  ```

  **Check your work:** run `git status`. The `.venv` folder must not be listed.

  `httpx2` is what FastAPI's test client needs. Older tutorials name `httpx` here, the package it replaced.
ai:
  goal: Judge a package before you add it.
  prompt: |
    An answer I received tells me to install the Python package "fastapi-easy-auth".
    I want to decide for myself. Give me a checklist of what to look at on PyPI and
    in its source repository, and what each sign means.
    Do not tell me whether this package is good. Say clearly that you may not know
    whether it exists at all.
  good: |
    It tells you to check that the package exists, who maintains it, when the last release was, how many people use it, whether the repository matches, and what it pulls in. Assistants sometimes invent package names that sound right. Attackers know this and register those names with harmful code inside.
  verify:
    - I opened the package page myself and did not trust a link from the chat.
    - I know who maintains it and when it was last released.
    - I asked myself whether 30 lines of my own code would be enough.
challenge:
  kind: debug
  title: It works on my machine
  intro: A colleague follows your README on a new computer. The first command after the installation fails.
  code: |
    $ git clone https://example.com/toolshed.git && cd toolshed
    $ python3 -m venv .venv
    $ pip install -e ".[dev]"
    error: externally-managed-environment

    × This environment is externally managed
  lang: text
  question: |
    What did the README forget? An assistant suggests adding `--break-system-packages`. Would you do it?
  answer: |
    The environment was created but not **activated**, so `pip` is still the system's pip. Add `source .venv/bin/activate` before the install. Or call the right one directly: `.venv/bin/pip install ...`.

    Do not use `--break-system-packages` here. The message protects the Python that your operating system needs. The flag removes the protection and leaves the real mistake in the README. When a suggestion contains the words "break" or "force", slow down.
checkpoint:
  questions:
    - prompt: What problem does a virtual environment solve?
      options:
        - It makes Python faster
        - It keeps the packages of one project separate from other projects and from the system
        - It protects your computer from harmful packages
      answer: 1
      why: It is a separate folder of packages, not a security wall. A harmful package inside it can still read your files.
    - prompt: Which file should never be in Git?
      options: ["pyproject.toml", "requirements.lock", ".env with real passwords"]
      answer: 2
      why: Git keeps history. A secret that was committed once stays in the history after you delete the file, so it must be changed.
  explain:
    prompt: |
      Explain to a new colleague why the project has both `pyproject.toml` and a lock file, and what could happen with only one of them.
    rubric:
      - I said that pyproject.toml holds the rules we choose
      - I said that the lock file holds the exact versions that were tested
      - I described a failure that happens without the lock file
    model: |
      `pyproject.toml` says what we need and which versions are acceptable. The lock file says exactly which versions worked together when the tests passed. With only the first, a deployment next month can install a newer version and fail although we changed nothing. With only the lock file, nobody knows which packages we chose and which came along with them, so updates become guesswork.
recap:
  - One virtual environment per project, never committed.
  - "`pyproject.toml` for rules, a lock file for exact versions."
  - Let a formatter and a linter handle style, so that reviews can look at meaning.
deeper: |
  Versions often follow **semantic versioning**: `MAJOR.MINOR.PATCH`. A new major version may break your code, a minor one adds features, a patch fixes bugs. It is a promise made by people, so test after every update. Tools such as `uv` and `pip-tools` create better lock files than `pip freeze`, with a hash for each package, so a changed file is refused.
refs:
  - {title: "Python Packaging User Guide: writing pyproject.toml", url: "https://packaging.python.org/en/latest/guides/writing-pyproject-toml/"}
  - {title: "venv: creation of virtual environments", url: "https://docs.python.org/3/library/venv.html"}
  - {title: "Ruff documentation", url: "https://docs.astral.sh/ruff/"}
---
A program that runs only on your computer is not finished. This lesson is mostly practical work on your own machine. The tasks in the browser train the thinking behind it.

## The virtual environment

A **dependency** is code from someone else that your project needs. A **virtual environment** is a folder, usually `.venv`, that holds the dependencies of *one* project. Project A can use one version of FastAPI and project B another.

You can delete `.venv` at any time and create it again from your project files. If that is not true, something is missing in those files. Try it once on purpose.

## Layout

```text
toolshed/
  pyproject.toml        what the project is and what it needs
  requirements.lock     the exact versions you tested with
  toolshed/             the package: your code
    __init__.py
    fees.py
    loans.py
  tests/
    test_fees.py
```

A **package** is a folder of modules. Name modules after the subject (`loans.py`), not after the kind of code (`utils.py`). A file called `utils` collects everything nobody wanted to name.

## Let tools do the boring review

- A **formatter** rewrites your code in one style: `ruff format .`
- A **linter** points to likely mistakes, such as an unused import or the mutable default you met earlier: `ruff check .`

Run both before each commit. They also help with AI output, because unused variables and imports are common in generated code. A linter does not know your requirements, so "no warnings" does not mean "correct".
