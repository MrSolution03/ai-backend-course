---
id: ai-context
title: Give context, set limits
minutes: 30
objective: Write a request that contains the context, the constraint and the proof you want, and improve it in small steps.
terms: [Prompt, Context, Constraint, Diff]
predict:
  prompt: |
    Two learners ask about the same bug. Which message is more likely to get a useful first answer?
  options:
    - "\"My API is broken, fix it. Here are my 14 files.\""
    - "\"POST /loans returns 500 when tool_id does not exist. I expected 404. Here is the 12-line function and the full error.\""
    - "\"You are a world-class senior engineer. Make my API perfect.\""
  answer: 1
  why: |
    It states the observed result, the expected result, and the smallest code that shows the problem. A role such as "world-class engineer" adds no information about *your* system, and fourteen files hide the twelve lines that matter.
exercise:
  title: Build a prompt from parts
  brief: |
    Good requests have the same parts every time, so you can build them with a function.

    Complete `build_prompt`. It receives a dictionary and returns one string where:

    - the parts appear in the order `goal`, `context`, `constraints`, `evidence`
    - each part is on its own line, written as `GOAL: ...`
    - if a part is missing or only spaces, raise `ValueError` with the name of the part in the message
  starter: |
    ORDER = ["goal", "context", "constraints", "evidence"]

    def build_prompt(parts):
        lines = []
        for name in ORDER:
            lines.append(name + ": " + parts[name])
        return " ".join(lines)

    print(build_prompt({
        "goal": "Return 404 when the tool does not exist",
        "context": "FastAPI route, 12 lines, pasted below",
        "constraints": "Change only this function, no new packages",
        "evidence": "A test that fails before the change and passes after",
    }))
  checks: |
    FULL = {"evidence": "a failing test", "goal": "return 404", "context": "one route", "constraints": "no new packages"}

    def check_lines(ns):
        """There is one line per part"""
        out = ns["build_prompt"](FULL)
        assert len(out.splitlines()) == 4, f"expected 4 lines, got {len(out.splitlines())}"

    def check_format(ns):
        """Lines look like 'GOAL: return 404', in the fixed order"""
        out = ns["build_prompt"](FULL).splitlines()
        assert out[0] == "GOAL: return 404", f"first line was {out[0]!r}"
        assert out[3] == "EVIDENCE: a failing test", f"last line was {out[3]!r}"

    def check_missing(ns):
        """A missing part raises ValueError that names the part"""
        try:
            ns["build_prompt"]({"goal": "x", "context": "y", "constraints": "z"})
        except ValueError as e:
            assert "evidence" in str(e).lower(), "the message should name the missing part"
        except KeyError:
            raise AssertionError("got KeyError; raise ValueError with a helpful message instead")
        else:
            raise AssertionError("nothing was raised")

    def check_blank(ns):
        """A part with only spaces counts as missing"""
        try:
            ns["build_prompt"](FULL | {"context": "   "})
        except ValueError as e:
            assert "context" in str(e).lower(), "the message should name the blank part"
        else:
            raise AssertionError("a blank part was accepted")
  hints:
    - Look at `" ".join(...)`. What character separates lines in a string?
    - "`parts.get(name, \"\")` returns an empty string when the key is missing, instead of an error. `.strip()` removes spaces at both ends."
    - "Inside the loop: read the value with `.get`, strip it, raise `ValueError(f\"missing part: {name}\")` if it is empty, and append `f\"{name.upper()}: {value}\"`. Join with `\"\\n\"` at the end."
  solution: |
    ORDER = ["goal", "context", "constraints", "evidence"]

    def build_prompt(parts):
        lines = []
        for name in ORDER:
            value = parts.get(name, "").strip()
            if not value:
                raise ValueError(f"missing part: {name}")
            lines.append(f"{name.upper()}: {value}")
        return "\n".join(lines)

    print(build_prompt({
        "goal": "Return 404 when the tool does not exist",
        "context": "FastAPI route, 12 lines, pasted below",
        "constraints": "Change only this function, no new packages",
        "evidence": "A test that fails before the change and passes after",
    }))
  solution_note: |
    The function refuses an incomplete request. Use the same rule on yourself: if you cannot fill in "evidence", you are not ready to ask.
ai:
  goal: Let the assistant find the gaps in your request before it answers.
  prompt: |
    I want help with the task below. Do not solve it yet.

    GOAL: Return 404 when a loan is requested for a tool that does not exist.
    CONTEXT: FastAPI, Python 3.12. The route function is pasted below.
    CONSTRAINTS: Change only this function. No new packages.
    EVIDENCE: I will accept a test that fails now and passes after the change.

    Ask me at most three questions whose answers would change your solution.
    For each, say what you will assume if I do not answer.
  good: |
    Three specific questions, such as "can a tool exist but be retired?", each with a stated assumption. If the questions are general ("what is your budget?"), your context was too thin or the assistant is filling space. Answer what matters and ignore the rest.
  verify:
    - Each assumption is true for my project, or I corrected it.
    - The final change touches only what I allowed.
    - I ran the test before the change and saw it fail.
challenge:
  kind: review
  title: Review a diff you asked for
  intro: |
    You asked for one thing: return 404 for an unknown tool. In a diff, lines with `-` were removed and lines with `+` were added. This is the change that came back.
  code: |2
     def create_loan(tool_id, member_id):
    -    tool = TOOLS[tool_id]
    +    tool = TOOLS.get(tool_id)
    +    if tool is None:
    +        raise HTTPException(404, "Tool not found")
    -    if tool.on_loan:
    -        raise HTTPException(409, "Tool is already on loan")
         tool.on_loan = True
         return save_loan(tool_id, member_id)
  lang: diff
  question: |
    The 404 works. Would you accept this change? What do you write back?
  answer: |
    No. The change also removed the 409 check, so one drill can now be lent to two people. The new behaviour is right and an old behaviour is gone.

    A good reply is specific: "The 404 is correct. You also deleted the 409 check for tools already on loan. Restore it and change nothing else." Then add a test for the 409 case, so this cannot happen again silently. Always read the **removed** lines first.
checkpoint:
  questions:
    - prompt: What is the main job of the "constraints" part of a request?
      options:
        - To make the answer longer and more detailed
        - To limit what may change, so you are able to review it
        - To stop the assistant from making mistakes
      answer: 1
      why: Constraints do not prevent mistakes. They keep the change small enough for you to find them.
    - prompt: The first answer is close but not right. What usually works best?
      options:
        - Say "wrong, try again"
        - Start again with a longer description of the assistant's role
        - Say what you observed, what you expected, and what must stay the same
      answer: 2
      why: New information is what changes the next answer. "Try again" adds none.
  explain:
    prompt: |
      Take a vague request such as "make the search better". Rewrite it with a goal, context, constraints and evidence. Then say what the assistant could have misunderstood in the vague version.
    rubric:
      - My goal describes something that can be observed
      - My constraints say what must not change
      - My evidence could show that the answer is wrong
    model: |
      Goal: searching "drill" also finds "Hammer Drill". Context: a Python function that filters a list of tool names, pasted. Constraints: keep the function name and arguments, no new packages. Evidence: a test with mixed capital letters that fails today. "Better" could have meant faster, more results, or a new search engine.
recap:
  - Goal, context, constraints, evidence. If one is missing, the assistant will guess it.
  - Small requests give small diffs, and small diffs can be reviewed.
  - In a diff, read the removed lines first.
refs:
  - {title: "Codex documentation", url: "https://developers.openai.com/codex"}
---
A **prompt** is the text you send to an assistant. The **context** is everything the assistant can see when it answers: your message, earlier messages, and any files you gave it. It cannot see your screen, your database, or what you meant.

Four parts cover most engineering requests.

- **Goal**: the result you want, as something you could observe.
- **Context**: the smallest code, the full error message, and the versions you use.
- **Constraints**: what must not change.
- **Evidence**: what would convince you that the answer works.

## Work in small steps

Ask for one change. Read it. Run it. Then ask for the next. This feels slower, but a reviewer (you) can hold twenty changed lines in mind, and not four hundred.

When an answer is wrong, do not argue with it. Add information:

```text
I ran it with tool_id=99. I expected status 404.
I got 500 and this error: KeyError: 99
Keep the 409 check as it is.
```

If three rounds have not helped, stop. The problem is probably in the framing. Go back to step one and write the rule again by hand.

## ChatGPT or Codex?

**ChatGPT** sees what you paste. **Codex** is a coding agent: it can read your project, edit files and run commands. That saves copying, and it raises the cost of a careless request. If you use it, work on a clean Git branch so that `git diff` shows exactly what changed, and begin with the mode that asks before it acts. Codex is optional in this course. Every task can be done with ChatGPT, or with no AI at all.
