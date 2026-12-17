---
id: ai-loop
title: You stay the engineer
minutes: 30
objective: Use a five-step loop to work with an AI assistant and decide, from evidence, whether to keep its answer.
terms: [AI assistant, Hallucination, Edge case, Test]
predict:
  prompt: |
    You asked an assistant for a function that averages a list of delivery times. It answered with this code and added "this handles all cases". What happens on the last line?
  code: |
    def average(times):
        return sum(times) / len(times)

    print(average([10, 20]))
    print(average([]))
  options:
    - It prints 15.0 and then 0
    - It prints 15.0 and then stops with ZeroDivisionError
    - It prints 15.0 and then None
  answer: 1
  why: |
    An empty list has length 0, and Python refuses to divide by zero. The code looks right and works for the example in your head. "Handles all cases" was a claim, not evidence.
exercise:
  title: Repair a confident answer
  brief: |
    An assistant proposed the function below for a tool-lending workshop. The rule you gave it was:

    > A loan is **late** when more than 14 days have passed. Return the number of days late, or 0.

    Run it, read it, and test it against the rule. Then fix it. Change as little as you can.
  starter: |
    # Proposal from an AI assistant. Not checked yet.
    def days_late(days_since_loan):
        if days_since_loan >= 14:
            return days_since_loan
        return 0

    print(days_late(3))
    print(days_late(14))
    print(days_late(20))
  checks: |
    def check_on_time(ns):
        """A loan returned after 3 days is 0 days late"""
        assert ns["days_late"](3) == 0, f"days_late(3) gave {ns['days_late'](3)}"

    def check_boundary(ns):
        """Exactly 14 days is still on time"""
        assert ns["days_late"](14) == 0, f"days_late(14) gave {ns['days_late'](14)}. The rule says MORE than 14."

    def check_first_late_day(ns):
        """Day 15 is 1 day late"""
        assert ns["days_late"](15) == 1, f"days_late(15) gave {ns['days_late'](15)}, expected 1"

    def check_later(ns):
        """Day 20 is 6 days late"""
        assert ns["days_late"](20) == 6, f"days_late(20) gave {ns['days_late'](20)}, expected 6"
  hints:
    - Work out by hand what the answer should be for 14, 15 and 20 days. Compare with what the code prints.
    - There are two separate mistakes. One is in the comparison, the other is in what gets returned.
    - "\"More than 14\" is `>`, not `>=`. And the number of days late is the part after day 14, so you need a subtraction."
  solution: |
    def days_late(days_since_loan):
        if days_since_loan > 14:
            return days_since_loan - 14
        return 0

    print(days_late(3))
    print(days_late(14))
    print(days_late(20))
  solution_note: |
    Both mistakes sit next to the number 14, the **boundary** of the rule. Boundaries are where AI code, and human code, goes wrong most often. Test the value itself, one below and one above.
ai:
  goal: Ask for a proposal you are able to check.
  prompt: |
    I am writing a Python function days_late(days_since_loan).
    Rule: a loan is late when MORE than 14 days have passed.
    Return the number of days late, or 0.

    Before any code:
    1. Restate the rule in one sentence.
    2. List the inputs you would test, with the expected result for each.
    3. List anything in the rule that is unclear.
    Then propose the smallest function that fits. Use only the standard library.
  good: |
    A useful answer includes 14 and 15 in the test list, gives an expected number for each, and asks what to do with negative days. The test list is worth more than the code, because you can check it against the rule **before** you read any code.
  verify:
    - I worked out the expected results myself before reading the code.
    - I ran the code with the boundary values 14 and 15.
    - I can explain each line without the assistant's help.
challenge:
  kind: ai-mistake
  title: The test that agrees with the bug
  intro: |
    You asked the same assistant to "write a test to prove it works". The test passes.
  code: |
    def days_late(days_since_loan):
        if days_since_loan >= 14:
            return days_since_loan
        return 0

    def test_days_late():
        assert days_late(20) == 20
        assert days_late(3) == 0
  question: |
    The test is green and the function is wrong. How is that possible, and what would you do differently?
  answer: |
    The expected value `20` was copied from what the code does, not from the rule. A test like that only proves that the code does what it does.

    Expected values must come from the requirement. Write them down first, by hand, and only then look at the code. Ask for test cases in one message and code in another, so the second cannot quietly shape the first.
checkpoint:
  questions:
    - prompt: An assistant says its code is "secure and production-ready". What does that sentence tell you?
      options:
        - The code has been checked against a security standard
        - Nothing you can rely on, because it is a claim without evidence
        - The code is probably fine for small projects
      answer: 1
      why: The assistant produced words that often follow code like this. Evidence is something you can repeat, such as a test result, an official document or a measurement.
    - prompt: Which order gives you the best chance of noticing a wrong answer?
      options:
        - Read the code, then decide what you expected
        - Run the code once, and keep it if there is no error
        - Write down what you expect, then read and run the code
      answer: 2
      why: Once you have read a fluent answer, it is hard to imagine a different one. Deciding first protects your judgment.
  explain:
    prompt: |
      In your own words, describe the five steps of the loop. Then say which step an engineer would most regret skipping, and why.
    rubric:
      - I named all five steps (frame, ask, read, test, decide)
      - I said where expected results must come from
      - I gave a concrete consequence of skipping the step I chose
    model: |
      Frame the problem, ask a bounded question, read the answer, test it, and decide to keep, change or reject it. I would most regret skipping "test", because a wrong answer reads just as well as a right one. For example, the late-fee rule was wrong by 14 days and nothing in the wording showed it. The expected results have to come from the rule, not from the code.
recap:
  - An assistant gives you proposals. Evidence turns a proposal into something you can keep.
  - Decide what you expect before you read the answer.
  - Boundaries such as exactly 14, empty and zero are the first things to test.
deeper: |
  Language models produce likely text. They do not look up whether a sentence is true unless a tool does that for them, and even then they can misread the source. This is why the same model can explain a rule correctly and break it in the code two lines later. When two answers to the same question disagree, treat it as useful information: the question probably has an unclear part.
refs:
  - {title: "Python documentation: the tutorial", url: "https://docs.python.org/3/tutorial/"}
---
This course teaches you to build backend systems. You will use an AI assistant on the way, but the thinking stays with you. The reason is practical. When the service fails at night, the assistant is not responsible for it. You are.

An **AI assistant** such as ChatGPT predicts useful text from what you give it. It is fast at first drafts, at explaining an error message, and at listing cases you forgot. It is weak at knowing your situation, at counting and boundaries, and at telling you that it is unsure. When it states something false in a confident voice, people call that a **hallucination**.

So we use a loop. You will meet it in every lesson.

| Step | What you do | What you have at the end |
| --- | --- | --- |
| **Frame** | Write the problem and the rule in your own words | A sentence someone could disagree with |
| **Ask** | Make one bounded request | A proposal |
| **Read** | Go through every line | Questions |
| **Test** | Try normal values, boundaries and bad input | Evidence |
| **Decide** | Keep, change or reject | A change you own |

You can go round the loop many times. The order matters more than the speed. If you read the answer before you know what you expect, the answer decides for you.

> **One honest limit.** The exercises on this site run Python inside your own browser. They check behaviour on a few cases. Passing them means "these cases work". It does not mean "this is correct in every situation".
