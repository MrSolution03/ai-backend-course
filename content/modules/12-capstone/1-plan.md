---
id: capstone-plan
title: Plan your capstone
minutes: 60
objective: Cut a project into slices that each work from end to end, and decide what evidence each one needs.
terms: [Vertical slice, Milestone, Definition of done, Runbook]
predict:
  prompt: |
    You have four weeks. Which plan leaves you with something useful if you lose the last week?
  options:
    - "Week 1 all tables, week 2 all endpoints, week 3 sign-in, week 4 tests and deployment"
    - "Week 1 one small feature, tested and deployed. Then one more feature each week"
    - "Three weeks of design, one week of building"
  answer: 1
  why: |
    In the first plan, nothing works until the end, and tests and deployment are what you lose. In the second, you have a smaller product that is complete. You also meet the deployment problems in week 1, when there is still time.
exercise:
  title: Order the work
  brief: |
    Your slices depend on each other. Write `plan(slices)`. `slices` is a dictionary from the name to the list of slices that must be finished first.

    - return a list of names in a possible order. Each slice comes after everything it needs
    - when several are possible, take them in alphabetical order, so that the result is always the same
    - raise `ValueError` if a slice needs an unknown name
    - raise `ValueError` if slices wait for each other in a circle
  starter: |
    SLICES = {
        "deploy empty app": [],
        "projects": ["deploy empty app"],
        "sign in": ["deploy empty app"],
        "tasks": ["projects"],
        "only my data": ["sign in", "tasks"],
        "backup and restore": ["projects"],
    }

    def plan(slices):
        return sorted(slices)

    for number, name in enumerate(plan(SLICES), start=1):
        print(number, name)
  checks: |
    def check_example(ns):
        """The example comes in a possible order"""
        got = ns["plan"](ns["SLICES"])
        assert got == ["deploy empty app", "projects", "backup and restore", "sign in", "tasks", "only my data"] or got == ["deploy empty app", "projects", "sign in", "backup and restore", "tasks", "only my data"], f"got {got}"

    def check_order(ns):
        """Everything comes after what it needs"""
        slices = {"a": ["z"], "b": ["a"], "z": [], "c": ["b", "z"]}
        got = ns["plan"](slices)
        assert sorted(got) == sorted(slices), f"got {got}"
        for name, needs in slices.items():
            for need in needs:
                assert got.index(need) < got.index(name), f"{name} comes before {need} in {got}"

    def check_stable(ns):
        """Free choices are alphabetical"""
        assert ns["plan"]({"c": [], "a": [], "b": []}) == ["a", "b", "c"]

    def raises(ns, slices, what):
        before = {k: list(v) for k, v in slices.items()}
        try:
            got = ns["plan"](slices)
        except ValueError:
            assert slices == before, "the input was changed"
            return
        raise AssertionError(f"{what} was accepted: {got}")

    def check_unknown(ns):
        """An unknown name raises ValueError"""
        raises(ns, {"a": ["nothing"]}, "an unknown name")

    def check_circle(ns):
        """A circle raises ValueError"""
        raises(ns, {"a": ["b"], "b": ["a"], "c": []}, "a circle")
        raises(ns, {"a": ["a"]}, "a slice that needs itself")
  hints:
    - Do it by hand with the example. How did you know which slice could come next?
    - "Repeat: find all slices that are not done and whose needs are all done. If there are none, and work is left, you have a circle."
    - "`ready = sorted(n for n in slices if n not in done and all(x in done for x in slices[n]))`. If `ready` is empty, raise `ValueError`. Otherwise add `ready[0]` (or all of `ready`) to `done`, until everything is done. Check for unknown names before the loop."
  solution: |
    SLICES = {
        "deploy empty app": [],
        "projects": ["deploy empty app"],
        "sign in": ["deploy empty app"],
        "tasks": ["projects"],
        "only my data": ["sign in", "tasks"],
        "backup and restore": ["projects"],
    }

    def plan(slices):
        unknown = {need for needs in slices.values() for need in needs} - set(slices)
        if unknown:
            raise ValueError(f"unknown slices: {sorted(unknown)}")
        done = []
        while len(done) < len(slices):
            ready = sorted(
                name for name, needs in slices.items()
                if name not in done and all(need in done for need in needs)
            )
            if not ready:
                raise ValueError("some slices wait for each other")
            done += ready
        return done

    for number, name in enumerate(plan(SLICES), start=1):
        print(number, name)
  solution_note: |
    This is called a *topological sort*. Python has it ready in `graphlib.TopologicalSorter`. More useful than the algorithm is the discovery that your plan has a circle, or a slice that nothing needs.
local: |
  Create the repository for your capstone now:

  1. `README.md` with one paragraph: what it is, and for whom.
  2. `docs/brief.md`: requirements, constraints, non-goals.
  3. `docs/decisions/0001-....md`: your first decision record.
  4. One issue or task for each slice, with its evidence.

  Then open the [capstone page](#capstone) and begin with the first milestone.
ai:
  goal: Get your plan criticized, while the decisions stay yours.
  prompt: |
    Here is my capstone brief and my list of slices: [paste both]
    Limits: one person, about 6 hours per week, 8 weeks, one small VPS.

    Be a critical reviewer. Do not rewrite the plan.
    1. Which slice is not useful alone?
    2. Which risk will I discover latest? How could I meet it earlier?
    3. What would you remove first if I lose two weeks?
    4. For which slice is the evidence weak, so that I could believe it is done when it is not?
  good: |
    It names concrete slices and concrete risks, such as "the first restore is in week 7". If it praises the plan and adds five features, it has not reviewed anything. Ask again: "Name the weakest slice and defend your choice."
  verify:
    - My first slice is deployed, even if it does almost nothing.
    - Each slice has evidence that another person could check.
    - I removed something from the plan.
challenge:
  kind: review
  title: "\"Done\""
  intro: A learner reports the milestone "User accounts" as finished. This is the evidence.
  code: |
    - [x] Register and login work (tested in /docs)
    - [x] Passwords are secure
    - [x] Asked ChatGPT to review the code, it said it is production-ready
    - [x] 94% coverage
  lang: text
  question: |
    Which of these lines is evidence? Write three lines that would convince you.
  answer: |
    The first is weak evidence: it worked once, by hand, in the good case. The second is a claim. The third is a claim made by a tool. The fourth shows which lines ran, not what was checked.

    Convincing lines:

    - "`test_other_user_gets_404` runs for all 9 endpoints. I removed the owner check and it failed."
    - "Passwords: Argon2id with library defaults, `app/security.py`. I looked in the database, and there is no readable password."
    - "After 10 wrong attempts the API answers 429. The output of my script is attached."

    Good evidence can be repeated by someone who does not trust you.
checkpoint:
  questions:
    - prompt: What is a vertical slice?
      options:
        - All database tables
        - A small feature that works through all layers, from the request to the database
        - One week of work
      answer: 1
      why: It can be shown, tested and deployed alone. A complete layer cannot.
    - prompt: Why should the first slice be deployed, even though it does almost nothing?
      options:
        - To impress people
        - Because it shows the problems with the server, the domain and the configuration early
        - Because deployment is the easiest part
      answer: 1
      why: Problems you find in week 1 are cheap. The same problems on the last evening are not.
  explain:
    prompt: |
      Describe your own capstone in five to eight sentences: for whom it is, the first three slices, the biggest risk, and what you will not build.
    rubric:
      - I named real users or a realistic situation
      - Each of the three slices is useful or teaches me something alone
      - I named a risk and when I will meet it
      - I named at least two non-goals
    model: |
      My API keeps track of tasks in small projects, for me and two colleagues. Slice one is an empty app with a health check, on my server with HTTPS. Slice two: create and list projects, stored in PostgreSQL, with tests. Slice three: sign-in, so that everyone sees only their own projects. The biggest risk is the server, because I have never configured one, so it comes first. I will not build a mobile app, file uploads or shared projects. If time is short, I drop the filters and keep the restore exercise.
recap:
  - Build thin slices that work from end to end.
  - Meet the biggest risk first.
  - "\"Done\" means evidence that another person can check."
refs:
  - {title: "graphlib: topological sorting", url: "https://docs.python.org/3/library/graphlib.html"}
---
You have all the parts. The capstone is where they have to work together, and where nobody gives you the starter code.

The suggested project is a **personal task management API**: users have projects, and projects have tasks. It is small enough to finish and rich enough to need everything in this course. You can choose another subject if it has users, private data, and at least two related tables.

## Slices, not layers

Do not build all the tables, then all the endpoints, then all the tests. Build one thin feature through every layer: route, rule, table, test, deployment. Then build the next one. This is a **vertical slice**.

## What "done" means

Decide it now, while you are honest. A **definition of done** for each slice:

- The behaviour fits its acceptance criteria, and a test shows it.
- Errors and access by another user are tested too.
- I can explain every line, also the generated ones.
- It runs on the server, or I know exactly why not yet.
- Somebody could repeat my evidence.

## Working with an assistant on your own project

You have more freedom now, and more to lose. A simple rule: the assistant may propose anything, and nothing goes into the main branch before you have read the diff and can defend it. In the final review, you explain the system without help. If there is a part you cannot explain, that part is not finished.
