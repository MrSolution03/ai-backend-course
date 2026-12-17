import { MIN_TEXT } from "./completion.js";
import { announce, copyButton, h, plural, uid } from "./dom.js";
import { editor } from "./editor.js";
import { runPython, stop } from "./runner.js";
import { simulation } from "./sims.js";
import { store } from "./store.js";

const KIND = { debug: "Find the bug", review: "Review this", "ai-mistake": "The AI made a plausible mistake" };
const PLACE = { "ai-mistake": "a proposal from an assistant", debug: "code with a problem", review: "a change to review" };

const html = (value, tag = "div", className = "prose") => h(tag, { html: value, className });
const list = (items, tag = "ul", className = "prose") => h(tag, { className }, ...items.map((i) => h("li", { html: i })));

// explain: show the reason after a wrong answer too. The checkpoint lets people try again first.
function question(q, { chosen = -1, onAnswer, settled = false, explain = false }) {
  const name = uid("q");
  const feedback = h("div", { className: "feedback", "aria-live": "polite" });
  let pick = chosen;
  const check = h("button", { type: "button", disabled: pick < 0, onclick: () => { show(); onAnswer?.(pick); } }, "Check my answer");
  function show() {
    const right = pick === q.answer;
    feedback.className = `feedback ${right ? "good" : "bad"}`;
    feedback.replaceChildren(
      h("strong", {}, right ? "Right." : "Not this one."),
      !right && explain ? h("p", {}, "The answer is: ", h("span", { html: q.options[q.answer] })) : "",
      right || explain ? html(q.why) : h("p", {}, "Read the question again and try another answer."));
  }
  const element = h("div", { className: "question" }, html(q.prompt), q.code ? html(q.code, "div", "") : null,
    h("div", { role: "radiogroup", "aria-label": "Answers", className: "options" }, ...q.options.map((option, i) => h("label", {},
      h("input", { type: "radio", name, checked: i === chosen, onchange: () => { pick = i; check.disabled = false; feedback.replaceChildren(); feedback.className = "feedback"; } }),
      h("span", { html: option })))), check, feedback);
  if (settled) show();
  return element;
}

function exercise(lesson, changed) {
  const ex = lesson.exercise;
  const state = store.lesson(lesson.id);
  const save = (patch) => { store.update("lessons", lesson.id, patch); changed(); };
  let undo = null;

  const edit = editor({
    value: state.code ?? ex.starter, label: `Python code: ${ex.title}`,
    onChange: (code) => store.later("lessons", lesson.id, { code }, changed),
    onRun: () => go("run"),
  });
  const status = h("span", { className: "small", role: "status" });
  const output = h("pre", { className: "output", tabIndex: 0, "aria-label": "Output" }, "Nothing has run yet.");
  const results = h("div", { className: "results", "aria-live": "polite" });
  const run = h("button", { type: "button", onclick: () => go("run") }, "Run");
  const check = h("button", { type: "button", className: "primary", onclick: () => go("check") }, "Check my work");
  const halt = h("button", { type: "button", hidden: true, onclick: () => stop() }, "Stop");
  const reset = h("button", { type: "button", className: "quiet", onclick: () => {
    if (undo === null) { undo = edit.get(); edit.set(ex.starter); reset.textContent = "Undo reset"; announce("The starting code is back."); }
    else { edit.set(undo); undo = null; reset.textContent = "Reset code"; announce("Your code is back."); }
  } }, "Reset code");

  async function go(action) {
    run.disabled = check.disabled = true;
    halt.hidden = false;
    results.replaceChildren();
    if (action === "run") output.replaceChildren();
    let size = 0;
    const started = performance.now();
    const result = await runPython({
      action, code: edit.get(), checks: ex.checks, kind: ex.kind,
      onStatus: (text) => (status.textContent = text),
      onOutput: (stream, text) => {
        size += text.length;
        if (action === "run" && size < 100_000) output.append(stream === "err" ? h("span", { className: "err" }, text) : text);
      },
    });
    run.disabled = check.disabled = false;
    halt.hidden = true;
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    if (result.stopped) { status.textContent = result.stopped; return; }
    if (result.error) {
      status.textContent = "Python could not start.";
      output.textContent = `${result.error}\n\nThe page needs its Python files from this site. Check your connection and try again. You can also do the exercise on your own computer.`;
      return;
    }
    if (action === "run") {
      status.textContent = result.ok ? `Finished in ${seconds} s.` : "Stopped with an error. Read the last line first.";
      if (!output.textContent) output.textContent = result.ok ? "(The program printed nothing.)" : "";
      return;
    }
    const passed = result.results.filter((r) => r.ok).length;
    const all = passed === result.results.length;
    status.textContent = `${passed} of ${result.results.length} checks pass.`;
    results.replaceChildren(h("ul", { className: "checks" }, ...result.results.map((r) => h("li", { className: r.ok ? "good" : "bad" },
      h("span", { className: "mark", "aria-hidden": "true" }, r.ok ? "✓" : "✗"),
      h("div", {}, h("span", { className: "visually-hidden" }, r.ok ? "Passes: " : "Fails: "), r.name,
        r.message ? h("pre", {}, r.message) : null)))),
      all ? h("p", {}, "All checks pass. They cover the cases above and nothing more. Can you think of an input they miss?") : "");
    store.commitDrafts();
    save({ code: edit.get(), ...(all ? { exercise_passed: true } : {}) });
    drawHints();
  }

  const hints = h("div", { className: "hints" });
  function drawHints() {
    const now = store.lesson(lesson.id);
    const open = Math.min(now.hints_used, ex.hints.length);
    const allowed = open === ex.hints.length || now.exercise_passed;
    const names = ["A nudge", "A stronger hint", "The explanation"];
    hints.replaceChildren(
      ...ex.hints.slice(0, open).map((hint, i) => h("div", { className: "hint" }, h("strong", {}, names[i]), html(hint))),
      h("div", { className: "row" },
        open < ex.hints.length ? h("button", { type: "button", onclick: () => { save({ hints_used: open + 1 }); drawHints(); announce(names[open]); } }, `Show ${names[open].toLowerCase()}`) : null,
        now.solution_revealed ? null : h("button", { type: "button", className: "quiet", disabled: !allowed,
          onclick: () => { save({ solution_revealed: true }); drawHints(); } }, "Show a reference solution"),
        allowed || now.solution_revealed ? null : h("span", { className: "small" }, "Opens after the three hints, or when your checks pass.")),
      now.solution_revealed ? h("div", { className: "hint" }, h("strong", {}, "One possible solution"),
        h("p", {}, "Compare it with yours, line by line. Then close it and write your version again without looking."),
        h("pre", { className: "code", tabIndex: 0 }, h("code", {}, ex.solution)), html(ex.solution_note)) : "");
  }
  drawHints();

  return [
    h("h3", {}, ex.title), html(ex.brief), edit.element,
    h("div", { className: "row" }, run, check, halt, reset, status), edit.hint,
    h("h4", { className: "visually-hidden" }, "Output"), output, results, hints,
    h("p", { className: "small" }, ex.kind === "fastapi"
      ? "Python and FastAPI run inside this browser tab. No server runs your code, and there are no threads or network, so timing differs from a real server."
      : "Python runs inside this browser tab, in the browser's own sandbox. Nothing is sent to a server to be run."),
    lesson.local ? h("details", { className: "local" }, h("summary", {}, "On your own computer"), html(lesson.local)) : null,
  ];
}

function challenge(ch) {
  const area = h("textarea", { id: uid("why"), rows: 4, oninput: () => (compare.disabled = area.value.trim().length < 40) });
  const answer = h("div", { className: "hint", hidden: true }, h("strong", {}, "One good answer"), html(ch.answer));
  const compare = h("button", { type: "button", disabled: true, onclick: () => { answer.hidden = false; compare.hidden = true; } }, "Compare with our answer");
  return [
    h("p", { className: "stamp" }, KIND[ch.kind]), h("h3", {}, ch.title), html(ch.intro),
    h("div", { className: ch.kind === "ai-mistake" ? "proposal" : "specimen" }, h("p", { className: "small" }, `This is ${PLACE[ch.kind]}. It is wrong somewhere.`), html(ch.code, "div", "")),
    html(ch.question),
    h("label", { htmlFor: area.id }, "Your explanation first (this box is not saved)"), area, h("div", { className: "row" }, compare), answer,
  ];
}

function assistant(ai) {
  return [
    h("p", {}, h("strong", {}, "Goal: "), h("span", { html: ai.goal })),
    h("div", { className: "prompt" }, h("div", { className: "row spread" }, h("strong", {}, "Prompt to adapt"), copyButton(() => ai.prompt)), h("pre", { tabIndex: 0 }, ai.prompt)),
    h("h3", {}, "What a useful answer looks like"), html(ai.good),
    h("h3", {}, "Before you keep anything"), list(ai.verify, "ul", "prose ticks"),
    h("p", { className: "small" }, "Treat the answer as a proposal. Never paste passwords, keys or data about real people."),
  ];
}

function checkpoint(lesson, changed) {
  const cp = lesson.checkpoint;
  const save = (patch) => { store.update("lessons", lesson.id, patch); changed(); drawStatus(); };
  const questions = cp.questions.map((q, i) => {
    const given = store.lesson(lesson.id).quiz_answers[i] ?? -1;
    return h("li", {}, question(q, {
      chosen: given, settled: given >= 0,
      onAnswer: (pick) => {
        const answers = cp.questions.map((_, k) => store.lesson(lesson.id).quiz_answers[k] ?? -1);
        answers[i] = pick;
        save({ quiz_answers: answers });
      },
    }));
  });

  const now = store.lesson(lesson.id);
  const count = h("span", { className: "small" });
  const area = h("textarea", { id: uid("explain"), rows: 7, maxLength: 5000, value: now.explanation, oninput: () => {
    store.later("lessons", lesson.id, { explanation: area.value }, () => { changed(); drawStatus(); });
    drawExplain();
  } });
  const compare = h("button", { type: "button", onclick: () => { store.commitDrafts(); save({ explanation: area.value }); rubric.hidden = false; compare.hidden = true; } }, "Compare with the rubric");
  const rubric = h("div", { className: "rubric", hidden: !now.rubric_checks.length },
    h("fieldset", {}, h("legend", {}, "Tick only what your text really says"), ...cp.explain.rubric.map((r, i) => h("label", {},
      h("input", { type: "checkbox", checked: now.rubric_checks.includes(i), onchange: (e) => {
        const set = new Set(store.lesson(lesson.id).rubric_checks);
        if (e.target.checked) set.add(i); else set.delete(i);
        save({ rubric_checks: [...set].sort((a, b) => a - b) });
      } }), h("span", { html: r })))),
    h("details", {}, h("summary", {}, "Read an example answer"), html(cp.explain.model)),
    h("p", { className: "small" }, "Something missing? Improve your text above, then tick it. Nobody grades this but you."));
  function drawExplain() {
    const length = area.value.trim().length;
    count.textContent = length < MIN_TEXT ? `${MIN_TEXT - length} more characters before you can compare.` : "Long enough to compare.";
    compare.disabled = length < MIN_TEXT;
    compare.hidden = !rubric.hidden;
  }
  drawExplain();

  const status = h("div", { className: "cp-status", "aria-live": "polite" });
  function drawStatus() {
    const s = store.lesson(lesson.id);
    const right = cp.questions.filter((q, i) => s.quiz_answers[i] === q.answer).length;
    const items = [
      [s.exercise_passed, "The coding task passes its checks"],
      [right === cp.questions.length, `${right} of ${cp.questions.length} questions are right`],
      [s.explanation.trim().length >= MIN_TEXT, "You explained it in your own words"],
      [cp.explain.rubric.every((_, i) => s.rubric_checks.includes(i)), "You compared your text with every rubric point"],
    ];
    status.className = `cp-status ${s.completed_at ? "done" : ""}`;
    status.replaceChildren(h("strong", {}, s.completed_at ? "Checkpoint reached" : "What is still open"),
      h("ul", { className: "checks" }, ...items.map(([ok, text]) => h("li", { className: ok ? "good" : "open" },
        h("span", { className: "mark", "aria-hidden": "true" }, ok ? "✓" : "○"), h("span", {}, h("span", { className: "visually-hidden" }, ok ? "Done: " : "Open: "), text)))),
      s.completed_at && s.solution_revealed ? h("p", { className: "small" }, "You opened the reference solution here. Solving the task again next week, without it, is worth more than the tick.") : "");
  }
  drawStatus();
  return { status: drawStatus, parts: [
    h("p", {}, "Four things show that you understood: working code, right answers, your own explanation, and an honest comparison."),
    h("ol", { className: "questions" }, ...questions),
    h("h3", {}, "Explain it"), html(cp.explain.prompt), h("label", { htmlFor: area.id }, "Your explanation"), area,
    h("div", { className: "row" }, compare, count), rubric, status,
  ] };
}

export function lessonView(module, lesson, next, previous) {
  const toggle = (field, on, off) => {
    const draw = () => { const is = store.lesson(lesson.id)[field]; b.setAttribute("aria-pressed", is); b.textContent = is ? on : off; };
    const b = h("button", { type: "button", className: "quiet toggle", onclick: () => { store.update("lessons", lesson.id, { [field]: !store.lesson(lesson.id)[field] }); draw(); } });
    draw();
    return b;
  };
  const glossary = new Map(store.course.glossary.map((t) => [t.term.toLowerCase(), t]));
  let cp;
  const rail = [];
  const changed = () => { cp?.status(); drawRail(); };
  cp = checkpoint(lesson, () => drawRail());

  const note = h("textarea", { id: uid("note"), rows: 4, maxLength: 10000, value: store.lesson(lesson.id).note, oninput: () => store.later("lessons", lesson.id, { note: note.value }) });

  const sections = [
    ["Learn", [...lesson.body.map((p) => (p.sim ? simulation(p.sim) : html(p.html))),
      lesson.terms.length ? h("details", { className: "terms" }, h("summary", {}, `Words in this lesson (${lesson.terms.length})`),
        h("dl", {}, ...lesson.terms.flatMap((t) => [h("dt", {}, t), h("dd", { html: glossary.get(t.toLowerCase()).meaning })]))) : null]],
    ["Predict", [h("p", {}, "Decide before you check. A wrong guess you thought about teaches more than a right one you read."), question(lesson.predict, { explain: true })]],
    ["Write code", exercise(lesson, changed)],
    ["Work with AI", assistant(lesson.ai)],
    ["Find the problem", challenge(lesson.challenge)],
    ["Checkpoint", cp.parts],
    ["Recap", [list(lesson.recap),
      lesson.deeper ? h("details", {}, h("summary", {}, "Optional: go deeper"), html(lesson.deeper)) : null,
      lesson.refs.length ? h("div", {}, h("h3", {}, "Official sources"), h("ul", { className: "prose" }, ...lesson.refs.map((r) => h("li", {}, h("a", { href: r.url, target: "_blank", rel: "noopener" }, r.title)))),
        h("p", { className: "small" }, "Tools change. When this lesson and the documentation disagree, trust the documentation for your version.")) : null,
      h("h3", {}, "My note"), h("label", { htmlFor: note.id }, "Something to remember. You find it again in your notebook."), note,
      h("nav", { className: "row next", "aria-label": "Lessons" },
        next ? h("a", { className: "button primary", href: `#lesson-${next.id}` }, `Next: ${next.title}`) : h("a", { className: "button primary", href: "#capstone" }, "Go to the capstone"),
        previous ? h("a", { href: `#lesson-${previous.id}` }, `Back: ${previous.title}`) : null)]],
  ].map(([title, parts], i) => h("section", { id: uid("step"), className: "step", "aria-labelledby": `s${i}` }, h("h2", { id: `s${i}`, tabIndex: -1 }, title), ...parts.filter(Boolean)));

  function drawRail() {
    const s = store.lesson(lesson.id);
    const done = { 2: s.exercise_passed, 5: Boolean(s.completed_at) };
    rail.forEach((b, i) => { b.classList.toggle("done", Boolean(done[i])); b.querySelector(".visually-hidden").textContent = done[i] ? " (done)" : ""; });
  }
  const railNav = h("nav", { className: "rail", "aria-label": "Steps of this lesson" }, h("ol", {}, ...sections.map((section, i) => {
    const b = h("button", { type: "button", onclick: () => { const t = section.querySelector("h2"); t.focus({ preventScroll: true }); section.scrollIntoView({ block: "start" }); } },
      h("span", {}, section.querySelector("h2").textContent), h("span", { className: "visually-hidden" }));
    rail.push(b);
    return h("li", {}, b);
  })));
  drawRail();
  const watcher = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) rail.forEach((b, i) => (sections[i] === e.target ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
  }, { rootMargin: "-15% 0px -75% 0px" });
  sections.forEach((s) => watcher.observe(s));

  return h("div", { className: "lesson" },
    h("header", { className: "page-head" },
      h("p", {}, h("a", { href: `#module-${module.id}` }, module.title)),
      h("h1", { tabIndex: -1 }, lesson.title), h("p", { className: "lead", html: lesson.objective }),
      h("div", { className: "row" }, h("span", { className: "small" }, `About ${plural(lesson.minutes, "minute")}`),
        toggle("bookmarked", "Bookmarked", "Bookmark"), toggle("revisit", "On my revisit list", "Revisit this later"))),
    railNav, h("div", { className: "steps" }, ...sections));
}
