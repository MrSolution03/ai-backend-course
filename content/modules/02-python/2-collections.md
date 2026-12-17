---
id: py-collections
title: Lists, dictionaries and loops
minutes: 40
objective: Choose a collection that fits the question you ask most often, and go through it with a loop.
terms: [List, Dictionary, Set, Loop, Mutable]
predict:
  prompt: What does this print?
  code: |
    monday = ["drill", "saw"]
    tuesday = monday
    tuesday.append("glue")
    print(len(monday))
  options: ["2", "3", "An error"]
  answer: 1
  verify: true
  why: |
    `tuesday = monday` does not copy the list. Both names point to the *same* list, so a change through one name is visible through the other. Use `monday.copy()` when you want a second list.
exercise:
  title: Count the loans
  brief: |
    `loans` is a list of dictionaries, the same shape you will later send as JSON. Write `open_loans_by_member(loans)`.

    It returns a dictionary from member name to the number of loans that are **not returned yet**. Members with no open loan must not appear.
  starter: |
    LOANS = [
        {"member": "Ada", "tool": "drill", "returned": False},
        {"member": "Ben", "tool": "saw", "returned": True},
        {"member": "Ada", "tool": "glue gun", "returned": False},
        {"member": "Cleo", "tool": "ladder", "returned": False},
    ]

    def open_loans_by_member(loans):
        counts = {}
        for loan in loans:
            counts[loan["member"]] = 1
        return counts

    print(open_loans_by_member(LOANS))
  checks: |
    def row(member, returned):
        return {"member": member, "tool": "x", "returned": returned}

    def check_counts(ns):
        """Two open loans for one member are counted as 2"""
        got = ns["open_loans_by_member"]([row("Ada", False), row("Ada", False)])
        assert got == {"Ada": 2}, f"got {got}"

    def check_returned(ns):
        """Returned loans are ignored, and the member does not appear"""
        got = ns["open_loans_by_member"]([row("Ben", True), row("Ada", False)])
        assert got == {"Ada": 1}, f"got {got}"

    def check_empty(ns):
        """No loans gives an empty dictionary"""
        got = ns["open_loans_by_member"]([])
        assert got == {}, f"got {got}"

    def check_unchanged(ns):
        """The input list is not changed"""
        data = [row("Ada", False), row("Ben", True)]
        before = [dict(r) for r in data]
        ns["open_loans_by_member"](data)
        assert data == before, "your function changed the list it was given"
  hints:
    - Two things are missing. Some loans should be skipped, and the count always stays at 1.
    - "`counts.get(name, 0)` gives the current count, or 0 if the name is not there yet. `continue` goes directly to the next loan."
    - "In the loop: `if loan[\"returned\"]: continue`. Then `name = loan[\"member\"]` and `counts[name] = counts.get(name, 0) + 1`."
  solution: |
    LOANS = [
        {"member": "Ada", "tool": "drill", "returned": False},
        {"member": "Ben", "tool": "saw", "returned": True},
        {"member": "Ada", "tool": "glue gun", "returned": False},
        {"member": "Cleo", "tool": "ladder", "returned": False},
    ]

    def open_loans_by_member(loans):
        counts = {}
        for loan in loans:
            if loan["returned"]:
                continue
            name = loan["member"]
            counts[name] = counts.get(name, 0) + 1
        return counts

    print(open_loans_by_member(LOANS))
  solution_note: |
    The standard library has `collections.Counter`, which does the counting in one line. Write the loop once by hand anyway. Then you can judge whether a shorter version an assistant gives you does the same thing.
ai:
  goal: Compare your version with another one, after you have written your own.
  prompt: |
    Here is my working function and its input format. [paste your function and two sample rows]

    Show one alternative that uses only the standard library.
    Compare the two on: readability for a beginner, behaviour with an empty list,
    and behaviour when a row has no "returned" key.
    Do not say which is "best". Tell me what each one costs.
  good: |
    It probably uses `Counter` with a generator expression. It should say that both versions raise `KeyError` when `"returned"` is missing. If it says they return 0 in that case, it is wrong, and one run proves it.
  verify:
    - I ran both versions on the same data and compared the results.
    - I tested the claim about the missing key.
    - I chose the version that I can explain.
challenge:
  kind: debug
  title: The loop that skips a tool
  intro: This code should remove every broken tool. One broken tool stays.
  code: |
    tools = ["drill", "broken saw", "broken lamp", "glue"]

    for tool in tools:
        if tool.startswith("broken"):
            tools.remove(tool)

    print(tools)    # ['drill', 'broken lamp', 'glue']
  question: |
    Explain, step by step, why "broken lamp" is skipped. Then give a safe version.
  answer: |
    The loop moves by position. At position 1 it removes "broken saw", and everything after it moves one place to the left. "broken lamp" is now at position 1, but the loop goes on to position 2.

    Do not change a list while you loop over it. Build a new one:

    ```python
    tools = [tool for tool in tools if not tool.startswith("broken")]
    ```
checkpoint:
  questions:
    - prompt: You need to find a tool by its id thousands of times per minute. What fits best?
      options:
        - A list of tools that you search from the start each time
        - A dictionary from id to tool
        - A long string with all the ids
      answer: 1
      why: A dictionary goes almost directly to the key. A list must be searched item by item, which gets slower as it grows. Database indexes solve the same problem later in the course.
    - prompt: What does `{"drill", "saw", "drill"}` contain?
      options: ["Three items", "Two items, because a set keeps each value once", "It is an error"]
      answer: 1
      why: A set has no duplicates. It is useful for the question "have I seen this already?"
  explain:
    prompt: |
      When would you choose a list, a dictionary or a set? Give one example of each from a system you know, at work, at school or at home.
    rubric:
      - I chose the list for order, the dictionary for lookup, the set for uniqueness
      - Each example names the question I would ask the data
      - I mentioned that two names can point to the same collection
    model: |
      A list for the steps of a shift report, because order matters. A dictionary from sensor id to the last reading, because I always ask "what is the value of sensor 12?". A set of badge numbers that entered today, because I only ask "was this person here?". If I give the list to a function and it appends to it, my list changes too, because it is the same list.
recap:
  - List for order, dictionary for lookup by key, set for uniqueness.
  - Assigning a collection to another name does not copy it.
  - Build a new list instead of changing the one you loop over.
refs:
  - {title: "Python tutorial: data structures", url: "https://docs.python.org/3/tutorial/datastructures.html"}
---
Most backend work is moving collections of data from one shape to another. Python has three collections you will use every day.

```python
tools = ["drill", "saw"]                     # list: ordered, duplicates allowed
tool = {"id": 7, "name": "drill"}            # dictionary: key to value
borrowed_today = {"drill", "ladder"}         # set: each value once, no order
```

Read and change them like this:

```python
tools[0]                  # "drill"   (counting starts at 0)
tools.append("glue")      # add at the end
tool["name"]              # "drill"   (KeyError if the key is missing)
tool.get("color", "?")    # "?"       (a default instead of an error)
"saw" in borrowed_today   # False
```

## Go through them with a loop

```python
for name in tools:
    print(name)

for key, value in tool.items():
    print(key, value)
```

A short way to build a new list from an old one is a **list comprehension**. Read it from the middle: *for each tool in tools, if it is long enough, give me the capital version*.

```python
long_names = [t.upper() for t in tools if len(t) > 3]
```

Use it when it fits on one line and you can read it aloud. If not, write the loop.

## Same list, two names

Lists, dictionaries and sets are **mutable**: they can change after you create them. A name is only a label on the object, so two labels can be on the same list. The simulation in the previous lesson shows this. It is worth playing the "list" example again now.
