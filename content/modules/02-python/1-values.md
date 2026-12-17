---
id: py-values
title: Values, names and decisions
minutes: 35
objective: Store values in names, build text, compare values, and choose between paths with `if`.
terms: [Variable, String, Integer, Float, Boolean, Expression]
predict:
  prompt: What does this print?
  code: |
    quantity = "3"
    print(quantity * 2)
  options:
    - "6"
    - "33"
    - An error
  answer: 1
  verify: true
  why: |
    The quotes make `"3"` a string, which is text. Multiplying text by 2 repeats it. Data that arrives from a web request is often text, so this exact mistake happens in real services.
exercise:
  title: Price label
  brief: |
    Write `label(name, cents)` for the workshop shop. Prices are stored in whole cents, because decimal numbers such as `0.1` are not exact in a computer.

    - `label("glue", 250)` returns `"Glue: 2.50"`
    - `label("sticker", 0)` returns `"Sticker: free"`
    - spaces around the name are removed, and the first letter is a capital
  starter: |
    def label(name, cents):
        price = cents / 100
        return name + ": " + str(price)

    print(label("glue", 250))
    print(label("  nails ", 5))
    print(label("sticker", 0))
  checks: |
    def check_two_decimals(ns):
        """250 cents is shown as 2.50"""
        got = ns["label"]("glue", 250)
        assert got == "Glue: 2.50", f"got {got!r}"

    def check_small(ns):
        """5 cents is shown as 0.05"""
        got = ns["label"]("glue", 5)
        assert got == "Glue: 0.05", f"got {got!r}"

    def check_free(ns):
        """0 cents is shown as 'free'"""
        got = ns["label"]("sticker", 0)
        assert got == "Sticker: free", f"got {got!r}"

    def check_spaces(ns):
        """Spaces around the name are removed"""
        got = ns["label"]("  nails ", 5)
        assert got == "Nails: 0.05", f"got {got!r}"
  hints:
    - Run it first. Compare each printed line with the rule and note what is different.
    - "Inside an f-string, `{price:.2f}` shows a number with exactly two decimals. Strings have `.strip()` and `.capitalize()`."
    - "Clean the name first with `name = name.strip().capitalize()`. Then `if cents == 0:` return the free label. After that, return `f\"{name}: {cents / 100:.2f}\"`."
  solution: |
    def label(name, cents):
        name = name.strip().capitalize()
        if cents == 0:
            return f"{name}: free"
        return f"{name}: {cents / 100:.2f}"

    print(label("glue", 250))
    print(label("  nails ", 5))
    print(label("sticker", 0))
  solution_note: |
    Cleaning happens once, at the top, and the rest of the function can trust the name. You will use the same idea later at the edge of an API. One warning: `.capitalize()` also makes the other letters small, so `"PVC pipe"` becomes `"Pvc pipe"`. Is that acceptable? It depends on the requirement, and that is a question for a person.
ai:
  goal: Ask for an explanation without asking for a solution.
  prompt: |
    I am learning Python. Explain why "3" * 2 gives "33" but 3 * 2 gives 6.
    Use at most five sentences and one new example of your own.
    Then give me one question to test whether I understood. Do not answer it.
  good: |
    It talks about types, gives an example that is different from yours, and ends with a question you must answer. If it adds a long lesson about every operator, the limit of five sentences was ignored. Say so and ask again.
  verify:
    - I ran the example in the editor on this page.
    - I answered the question before I asked for the answer.
    - I can predict what `"3" + 2` does, and I checked it.
challenge:
  kind: debug
  title: The discount that never applies
  intro: A member says the discount for 10 items or more does not work. The value comes from a web form.
  code: |
    quantity = "12"          # from the form

    if quantity == 10 or quantity == 12:
        discount = True
    else:
        discount = False

    print(discount)          # prints False
  question: |
    Why does it print `False`? There is also a second problem, in the rule itself. Find both.
  answer: |
    `quantity` is the string `"12"`. A string is never equal to a number, so both comparisons are `False`. Convert it once, where it enters the program: `quantity = int(quantity)`.

    The second problem is the rule. "10 or more" was written as "10 or 12", so 11 and 13 get nothing. It should be `discount = quantity >= 10`. If you fix only the type, the example works and the bug stays.
checkpoint:
  questions:
    - prompt: Why does the shop store prices as whole cents?
      options:
        - Whole numbers use less memory
        - Decimal fractions such as 0.1 cannot be stored exactly as floats, so sums slowly become wrong
        - Python cannot add decimal numbers
      answer: 1
      why: "Try `print(0.1 + 0.2)`. It prints 0.30000000000000004. For money, use whole cents or the `Decimal` type."
    - prompt: After `a = 5` and `b = a` and `a = 6`, what is `b`?
      options: ["5", "6", "Nothing, it is an error"]
      answer: 0
      why: "`b = a` made `b` a second name for the value 5. Later, `a` was moved to the value 6. Nothing happened to `b`."
  explain:
    prompt: |
      Explain the difference between `=` and `==`, and between `3` and `"3"`. Give an example of a bug that each confusion could cause.
    rubric:
      - I said that `=` gives a name to a value and `==` asks a question
      - I said that `"3"` is text and `3` is a number
      - I gave one realistic bug for each
    model: |
      `=` puts a name on a value. `==` compares two values and gives True or False. `3` is a number and `"3"` is text, even if they look the same when printed. Comparing form text `"12"` with the number 12 is always False, so a discount never applies. Writing `=` where I meant `==` inside an `if` is a syntax error in Python, which is lucky, because some languages accept it.
recap:
  - Every value has a type. Text that looks like a number is still text.
  - Convert and clean data once, where it enters.
  - Keep money in whole cents.
refs:
  - {title: "Python tutorial: an informal introduction", url: "https://docs.python.org/3/tutorial/introduction.html"}
  - {title: "Floating-point arithmetic: issues and limitations", url: "https://docs.python.org/3/tutorial/floatingpoint.html"}
---
A Python program is a list of instructions that run from top to bottom. The most common instruction gives a **name** to a **value**:

```python
tool = "drill"      # a string: text, in quotes
days = 14           # an integer: a whole number
fee = 0.5           # a float: a number with a decimal part
on_loan = True      # a boolean: True or False
```

Read `=` as "is the name for", not as "equals". The name is called a **variable**, because you can later point it to another value.

Text after `#` is a **comment**. Python ignores it. People do not.

[[sim:names]]

## Build text with f-strings

Put `f` before the quotes and write names inside braces:

```python
print(f"{tool} is due in {days} days")     # drill is due in 14 days
print(f"fee: {fee:.2f}")                   # fee: 0.50
```

## Compare, then decide

A comparison is an **expression** that gives `True` or `False`: `==` equal, `!=` different, `<`, `<=`, `>`, `>=`. Join them with `and`, `or`, `not`.

```python
if days > 14:
    print("late")
elif days == 14:
    print("due today")
else:
    print("on time")
```

The spaces at the start of a line are part of the language. They show which lines belong to the `if`. Use four spaces. The editor on this page adds them for you after a colon.
