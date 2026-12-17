---
id: design-requirements
title: From a wish to a testable requirement
minutes: 40
objective: Turn a vague wish into requirements, constraints, non-goals and acceptance criteria that can be checked.
terms: [Requirement, Constraint, Non-goal, Acceptance criterion, User story]
predict:
  prompt: Which of these could a test prove wrong?
  options:
    - "\"The system should be fast and user-friendly\""
    - "\"A member can have at most 3 open loans. A fourth request is refused with a clear message\""
    - "\"Use modern, scalable technology\""
  answer: 1
  why: |
    You can create three loans, ask for a fourth, and look at the answer. The other two sentences cannot be wrong, so they cannot guide you either.
exercise:
  title: Turn acceptance criteria into a decision function
  brief: |
    The workshop agreed on these criteria, **in this order of priority**:

    1. An unknown or blocked member cannot borrow. Reason: `"member"`
    2. A retired tool cannot be borrowed. Reason: `"retired"`
    3. A tool that is on loan cannot be borrowed. Reason: `"on_loan"`
    4. A member with 3 open loans cannot borrow. Reason: `"limit"`
    5. Otherwise the loan is allowed. Reason: `"ok"`

    Write `can_borrow(member, tool)` that returns the reason. `member` can be `None`.
  starter: |
    LIMIT = 3

    def can_borrow(member, tool):
        if tool["on_loan"]:
            return "on_loan"
        if member["open_loans"] > LIMIT:
            return "limit"
        return "ok"

    ada = {"blocked": False, "open_loans": 3}
    drill = {"retired": False, "on_loan": False}
    print(can_borrow(ada, drill))
  checks: |
    def m(**k): return {"blocked": False, "open_loans": 0} | k
    def t(**k): return {"retired": False, "on_loan": False} | k

    def check_ok(ns):
        """A normal request is allowed"""
        assert ns["can_borrow"](m(), t()) == "ok"

    def check_member(ns):
        """Unknown and blocked members are refused"""
        assert ns["can_borrow"](None, t()) == "member", "None means the member is unknown"
        assert ns["can_borrow"](m(blocked=True), t()) == "member"

    def check_retired(ns):
        """A retired tool is refused"""
        assert ns["can_borrow"](m(), t(retired=True)) == "retired"

    def check_limit(ns):
        """Two open loans are fine, three are the limit"""
        assert ns["can_borrow"](m(open_loans=2), t()) == "ok", "with 2 open loans a third is allowed"
        assert ns["can_borrow"](m(open_loans=3), t()) == "limit", "with 3 open loans a fourth must be refused"

    def check_priority(ns):
        """When several rules apply, the first one in the list wins"""
        assert ns["can_borrow"](m(blocked=True, open_loans=3), t(retired=True, on_loan=True)) == "member"
        assert ns["can_borrow"](m(open_loans=3), t(retired=True, on_loan=True)) == "retired"
        assert ns["can_borrow"](m(open_loans=3), t(on_loan=True)) == "on_loan"
  hints:
    - Number your `if` statements 1 to 4, in the same order as the criteria.
    - "Check `member is None` before you read `member[\"blocked\"]`. And look closely at `>` in the limit."
    - "First line: `if member is None or member[\"blocked\"]: return \"member\"`. Python stops at the first true part of an `or`, so the second part is safe. The limit is `>= LIMIT`."
  solution: |
    LIMIT = 3

    def can_borrow(member, tool):
        if member is None or member["blocked"]:
            return "member"
        if tool["retired"]:
            return "retired"
        if tool["on_loan"]:
            return "on_loan"
        if member["open_loans"] >= LIMIT:
            return "limit"
        return "ok"

    ada = {"blocked": False, "open_loans": 3}
    drill = {"retired": False, "on_loan": False}
    print(can_borrow(ada, drill))
  solution_note: |
    The code reads like the list of criteria, so a person from the workshop could check it with you. This function will come back in the API and database modules. One question it cannot answer: what if two members ask in the same second? That belongs to the database.
ai:
  goal: Clarify requirements before any code exists.
  prompt: |
    I want to build an API for a workshop that lends tools to members.
    Do not design or code anything yet.

    What I know: members borrow tools for 14 days. One volunteer runs the desk.
    What I do not want: payments, a mobile app, several branches.

    Ask me the seven questions whose answers would change the design most.
    For each, explain in one sentence what would change.
    Mark which ones I must ask the volunteer, not you.
  good: |
    Questions such as "can a loan be extended?" or "what happens to a broken tool?", each tied to a design change. It must not invent answers. If it starts to list database tables, stop it. You are still working on *what*, not *how*.
  verify:
    - A real person answered the questions marked for them.
    - I removed requirements that nobody asked for.
    - Each remaining requirement can be proved wrong by a test.
challenge:
  kind: ai-mistake
  title: Requirements nobody asked for
  intro: |
    You asked for requirements for the workshop, which has one volunteer, 80 members and 200 tools. This is part of the answer.
  code: |
    Non-functional requirements
    - The system shall support 1,000,000 concurrent users.
    - The system shall use microservices with Kubernetes.
    - Availability shall be 99.999%.
    - Members shall receive reminders by email, SMS and push.
    - A member can have at most 3 open loans.
  lang: text
  question: |
    Go through the list. Which lines are requirements, which are solutions, and which are invented? What would 99.999% cost a volunteer?
  answer: |
    - One million users: invented. There are 80 members.
    - Microservices with Kubernetes: a solution, not a requirement, and far too heavy here.
    - 99.999% allows about five minutes of downtime *per year*. That needs duplicate servers and people on call. One volunteer can accept an hour of downtime on a Tuesday.
    - Three reminder channels: perhaps one is useful. Ask.
    - At most 3 loans: a real, testable requirement, if the workshop said it.

    These sentences are common in documents online, so a model produces them easily. Being common does not make them yours.
checkpoint:
  questions:
    - prompt: Why write down non-goals?
      options:
        - To show what the next version will have
        - To protect time and attention, by agreeing on what you will not build now
        - Because documents need that section
      answer: 1
      why: Without them, every "it would be nice if" becomes work. They also stop an assistant from adding features.
    - prompt: "\"The server has 2 GB of memory and one person maintains it.\" What is this?"
      options: ["A user story", "A constraint", "An acceptance criterion"]
      answer: 1
      why: It is a limit you must accept. Good design begins with the limits.
  explain:
    prompt: |
      Think of a small system you would like to have. Write one user story, two acceptance criteria, one constraint and one non-goal.
    rubric:
      - My story says who, what and why
      - Both criteria could be proved wrong by a test
      - My constraint is a real limit, and my non-goal is something I was tempted to add
    model: |
      Story: as a shift operator, I want to record a pump alarm in under a minute, so that the next shift knows about it. Criteria: an alarm without a pump number is refused with a message; the next shift sees alarms from the last 12 hours, newest first. Constraint: it must work on the old control-room computer. Non-goal: charts and statistics.
recap:
  - If nothing could prove a sentence wrong, it is a wish and not a requirement.
  - Write limits and non-goals next to the goals.
  - Ask real users. An assistant can suggest questions, but it cannot answer for them.
refs:
  - {title: "GOV.UK Service Manual: writing user stories", url: "https://www.gov.uk/service-manual/agile-delivery/writing-user-stories"}
---
Most failed projects are not killed by bad code. They build the wrong thing well. An hour of questions at the start is the cheapest hour of the project.

We use four kinds of sentences.

| Kind | Question it answers | Workshop example |
| --- | --- | --- |
| **User story** | Who wants what, and why? | As a member, I want to see which tools are free, so I do not walk there for nothing |
| **Acceptance criterion** | How do we know it works? | A tool that is on loan is shown as "not available" |
| **Constraint** | What limits do we have? | One volunteer, one small server, no budget |
| **Non-goal** | What will we not build now? | Payments, several branches |

## Make it precise

Take the wish "members should not keep tools too long". Ask: how long? What happens on the last day? What happens after? Who can make an exception? Then write what you learned:

> A loan lasts 14 days. From day 15 it is late. Late members can return tools but cannot borrow new ones. The volunteer can extend a loan once, by 7 days.

Now each sentence can become a test. Notice that the tests need no decision about databases or frameworks.

## Where an assistant helps

It is good at asking about cases you forgot: lost tools, two members with the same name, a tool returned broken. It is bad at knowing which of them matter, because it has never met your users. So let it produce *questions*, and take them to the people who know.
