# Write or change lessons

Everything a learner reads is in `content/`. You do not need to touch program code.

```text
content/
  modules/NN-name/module.yaml     title, what it needs, outcomes
  modules/NN-name/N-name.md       one lesson
  capstone/capstone.yaml          brief and milestones
  prompts.yaml  glossary.yaml
  demo/sample_progress.json       example data, never real users
```

The numbers in the names set the order. Restart the server after a change.

## A lesson file

YAML between two `---` lines holds the parts. The Markdown below it is the explanation. Copy an existing lesson as a start. `app/content.py` lists every field.

| Part | Remember |
| --- | --- |
| `id` | Never change it after learners have used it: their progress is stored under it |
| `terms` | Each must exist in `glossary.yaml` |
| `predict` | `answer` counts from 0. With `verify: true`, the tests run the code and compare what it prints |
| `exercise.starter` | Must fail at least one check |
| `exercise.checks` | Functions `check_...(ns)`. The text in triple quotes is what the learner sees. `ns["name"]` is something from the learner's code. Each check gets a fresh run |
| `exercise.hints` | Exactly three: a nudge, a stronger hint, an explanation |
| `kind: fastapi` | `await send(app, "GET", "/path", body, headers)` in checks |
| `checkpoint` | Changing the number or order of questions or rubric points can reopen unfinished lessons. Finished ones stay finished |
| `refs` | Official sources, https only |

A simulation is placed with a line such as `[[sim:transaction]]`. They live in `web/js/sims.js`.

YAML trap: a text that contains `: ` or begins with a backtick needs quotes.

## Check your work

```bash
pytest tests/test_content.py                      # files are valid, solutions pass, starters fail
python tests/browser/check_site.py http://localhost:8000
```

The second command solves every exercise in a real browser. It matters, because the Python there has no threads, no network, and lacks some modules.

## Style

Simple English, short sentences. Explain a word before you use it. Show a failure, not only the good case. Do not promise that something is "secure" or "production-ready": say what was checked. For facts that change, link to the official page.
