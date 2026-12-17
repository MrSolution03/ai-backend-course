import { MIN_TEXT } from "./completion.js";
import { announce, copyButton, h, hours, plain, plural, uid } from "./dom.js";
import { store } from "./store.js";

const html = (value, className = "prose") => h("div", { html: value, className });
const list = (items, className = "prose", tag = "ul") => h(tag, { className }, ...items.map((i) => h("li", { html: i })));
const lessons = () => store.course.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m })));
const minutes = (m) => m.lessons.reduce((sum, l) => sum + l.minutes, 0);
const STATUS = { new: "Not started", started: "In progress", done: "Checkpoint reached" };
const head = (title, lead, ...extra) => h("header", { className: "page-head" }, h("h1", { tabIndex: -1 }, title), lead ? h("p", { className: "lead" }, lead) : null, ...extra);

// --- the map: the real prerequisites between modules, drawn as a system diagram -----------
function courseMap() {
  const { modules } = store.course;
  const depth = {};
  for (const m of modules) depth[m.id] = m.requires.length ? Math.max(...m.requires.map((r) => depth[r])) + 1 : 0;
  // Lines that only repeat a longer path would add noise, so leave them out of the drawing.
  const reaches = (from, to) => modules.some((m) => m.id === to && m.requires.some((r) => r === from || reaches(from, r)));
  const columns = [];
  for (const m of modules) (columns[depth[m.id]] ??= []).push(m);
  const name = (id) => modules.find((m) => m.id === id).title;
  const nodes = {};
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  const map = h("div", { className: "map" }, svg, h("ol", { className: "columns" }, ...columns.map((column) => h("li", {}, h("ul", {}, ...column.map((m) => {
    const done = store.moduleDone(m), all = m.lessons.length;
    nodes[m.id] = h("a", { href: `#module-${m.id}`, className: `node ${done === all ? "done" : done || m.lessons.some((l) => store.lessonStatus(l.id) !== "new") ? "started" : ""}` },
      h("strong", {}, m.title),
      h("span", { className: "pips", "aria-hidden": "true" }, ...m.lessons.map((l) => h("i", { className: store.lessonStatus(l.id) }))),
      h("span", { className: "visually-hidden" }, `, ${done} of ${plural(all, "lesson")} done`),
      m.requires.length ? h("span", { className: "needs" }, `After: ${m.requires.map(name).join(", ")}`) : null);
    return h("li", {}, nodes[m.id]);
  }))))));
  function draw() {
    const area = map.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${area.width} ${area.height}`);
    svg.replaceChildren();
    for (const m of modules) for (const r of m.requires) {
      if (m.requires.some((other) => other !== r && reaches(r, other))) continue;
      const a = nodes[r].getBoundingClientRect(), b = nodes[m.id].getBoundingClientRect();
      const x1 = a.right - area.left, y1 = a.top + a.height / 2 - area.top, x2 = b.left - area.left, y2 = b.top + b.height / 2 - area.top;
      const mid = (x1 + x2) / 2;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x1} ${y1}H${mid}V${y2}H${x2}`);
      if (store.moduleDone(modules.find((x) => x.id === r)) === modules.find((x) => x.id === r).lessons.length) path.setAttribute("class", "open");
      svg.append(path);
    }
  }
  new ResizeObserver(draw).observe(map);
  return map;
}

function nextLesson() {
  const all = lessons();
  const started = all.filter((l) => store.lessonStatus(l.id) === "started")
    .sort((a, b) => (store.lesson(b.id).updated_at ?? "").localeCompare(store.lesson(a.id).updated_at ?? ""));
  return started[0] ?? all.find((l) => store.lessonStatus(l.id) === "new");
}

const lessonRow = (l) => {
  const status = store.lessonStatus(l.id);
  return h("li", { className: `lesson-row ${status}` }, h("span", { className: "mark", "aria-hidden": "true" }, status === "done" ? "✓" : status === "started" ? "•" : "○"),
    h("a", { href: `#lesson-${l.id}` }, l.title), h("span", { className: "small" }, `${STATUS[status]}, ${l.minutes} min`));
};

export function dashboard() {
  const all = lessons();
  const done = all.filter((l) => store.lessonStatus(l.id) === "done").length;
  const next = nextLesson();
  const fresh = all.every((l) => store.lessonStatus(l.id) === "new");
  const revisit = all.filter((l) => store.lesson(l.id).revisit);
  const { milestones } = store.course.capstone;
  const ready = milestones.filter((m) => store.milestone(m.id).completed_at).length;
  return h("div", { className: "dashboard" },
    h("section", { className: "hero", "aria-labelledby": "title" }, h("div", { className: "wrap" },
      h("div", { className: "hero-top" },
        h("div", {}, h("h1", { id: "title", tabIndex: -1 }, "AI-Assisted Backend Engineering"),
          h("p", {}, "Build real backend services with Python and FastAPI. You think, decide and test. The AI proposes.")),
        h("div", { className: "resume" },
          next ? [h("p", {}, fresh ? "Begin with" : "Continue with"), h("a", { className: "button light", href: `#lesson-${next.id}` }, next.title)] : [h("p", {}, "All checkpoints are reached."), h("a", { className: "button light", href: "#capstone" }, "Open the capstone")],
          h("p", { className: "small" }, `${done} of ${all.length} checkpoints reached`))),
      h("h2", { className: "visually-hidden" }, "Course map"), courseMap(),
      h("p", { className: "small" }, "The map shows what each module builds on. Nothing is locked, so you can open any module."))),
    h("div", { className: "wrap columns-2" },
      h("section", { "aria-labelledby": "all" }, h("h2", { id: "all" }, "Modules"), h("ol", { className: "modules" }, ...store.course.modules.map((m) => h("li", {},
        h("div", { className: "row spread" }, h("h3", {}, h("a", { href: `#module-${m.id}` }, m.title)), h("span", { className: "small" }, `${plural(m.lessons.length, "lesson")}, ${hours(minutes(m))}`)),
        h("p", {}, m.summary), h("ul", { className: "lesson-list" }, ...m.lessons.map(lessonRow)))))),
      h("aside", {},
        h("section", { "aria-labelledby": "cap" }, h("h2", { id: "cap" }, "Capstone"), h("p", {}, "Plan, build, deploy and operate your own service. ", h("a", { href: "#capstone" }, "Read the brief")),
          h("p", { className: "small" }, `${ready} of ${milestones.length} milestones done`), h("ul", { className: "lesson-list" }, ...milestones.map((m) => {
            const s = store.milestone(m.id);
            return h("li", { className: `lesson-row ${s.completed_at ? "done" : ""}` }, h("span", { className: "mark", "aria-hidden": "true" }, s.completed_at ? "✓" : s.criteria_checks.length ? "•" : "○"), h("a", { href: `#milestone-${m.id}` }, m.title),
              h("span", { className: "small" }, s.completed_at ? "Done" : `${s.criteria_checks.length} of ${m.criteria.length} criteria`));
          }))),
        h("section", { "aria-labelledby": "rev" }, h("h2", { id: "rev" }, "Revisit"), revisit.length ? h("ul", { className: "lesson-list" }, ...revisit.map(lessonRow))
          : h("p", {}, "Press “Revisit this later” in a lesson that felt difficult. It will wait for you here.")),
        h("section", { "aria-labelledby": "how" }, h("h2", { id: "how" }, "How it works"), list([
          `About ${hours(all.reduce((s, l) => s + l.minutes, 0))} of lessons and ${milestones.reduce((s, m) => s + m.hours, 0)} h for the capstone. Go at your own speed.`,
          "A checkpoint needs working code, right answers and your own explanation.",
          "There are no points and no streaks."]),
          fresh && !store.user ? h("p", {}, h("button", { type: "button", className: "quiet", onclick: () => { store.loadSample(); window.dispatchEvent(new HashChangeEvent("hashchange")); } }, "Show sample progress"), " ", h("span", { className: "small" }, "Example data in this browser. You can clear it on the Progress page.")) : null))));
}

export function moduleView(m) {
  const name = (id) => store.course.modules.find((x) => x.id === id);
  return h("div", { className: "wrap narrow" }, head(m.title, m.summary, h("p", { className: "small" }, `${plural(m.lessons.length, "lesson")}, about ${hours(minutes(m))}`)),
    h("section", {}, h("h2", {}, "Lessons"), h("ol", { className: "lesson-list big" }, ...m.lessons.map(lessonRow))),
    h("section", {}, h("h2", {}, "Afterwards you can"), list(m.outcomes)),
    h("section", {}, h("h2", {}, "Before you begin"), m.requires.length ? h("ul", { className: "prose" }, ...m.requires.map((r) => h("li", {}, h("a", { href: `#module-${r}` }, name(r).title)))) : h("p", {}, "Nothing. This is the first module.")),
    h("section", { className: "cp-status" }, h("strong", {}, "The module is complete when"), h("p", {}, m.completion)));
}

// --- capstone -----------------------------------------------------------------------------
export function capstoneView() {
  const c = store.course.capstone;
  return h("div", { className: "wrap narrow" }, head(`Capstone: ${c.title}`, null), html(c.intro),
    h("section", {}, h("h2", {}, "Milestones"), h("ol", { className: "lesson-list big" }, ...c.milestones.map((m) => {
      const s = store.milestone(m.id);
      return h("li", { className: `lesson-row ${s.completed_at ? "done" : ""}` }, h("span", { className: "mark", "aria-hidden": "true" }, s.completed_at ? "✓" : s.criteria_checks.length ? "•" : "○"),
        h("a", { href: `#milestone-${m.id}` }, m.title), h("span", { className: "small" }, `${s.completed_at ? "Done" : `${s.criteria_checks.length} of ${m.criteria.length} criteria`}, about ${m.hours} h`));
    }))),
    h("section", {}, h("h2", {}, "The brief"), html(c.brief)), h("section", {}, h("h2", {}, "Not part of it"), list(c.non_goals)));
}

export function milestoneView(m) {
  const { milestones } = store.course.capstone;
  const at = milestones.indexOf(milestones.find((x) => x.id === m.id));
  const next = milestones[at + 1];
  const status = h("div", { "aria-live": "polite" });
  const save = (patch) => { store.update("milestones", m.id, patch); draw(); };
  const count = h("span", { className: "small" });
  const area = h("textarea", { id: uid("evidence"), rows: 6, maxLength: 10000, value: store.milestone(m.id).evidence, oninput: () => store.later("milestones", m.id, { evidence: area.value }, draw) });
  const criteria = h("fieldset", { className: "rubric" }, h("legend", {}, "Tick what you can prove"), ...m.criteria.map((c, i) => h("label", {},
    h("input", { type: "checkbox", checked: store.milestone(m.id).criteria_checks.includes(i), onchange: (e) => {
      const set = new Set(store.milestone(m.id).criteria_checks);
      if (e.target.checked) set.add(i); else set.delete(i);
      save({ criteria_checks: [...set].sort((a, b) => a - b) });
    } }), h("span", { html: c }))));
  function draw() {
    const s = store.milestone(m.id);
    const missing = MIN_TEXT - area.value.trim().length;
    count.textContent = missing > 0 ? `${missing} more characters.` : "";
    status.className = `cp-status ${s.completed_at ? "done" : ""}`;
    status.replaceChildren(h("strong", {}, s.completed_at ? "Milestone done" : `${s.criteria_checks.length} of ${m.criteria.length} criteria, evidence ${missing > 0 ? "missing" : "written"}`));
  }
  draw();
  const hints = h("div");
  let open = 0;
  const more = h("button", { type: "button", onclick: () => { hints.append(h("div", { className: "hint", html: m.hints[open++] })); more.hidden = open >= m.hints.length; } }, "Show a hint");
  return h("div", { className: "wrap narrow" },
    h("p", {}, h("a", { href: "#capstone" }, "Capstone")), head(m.title, null, h("p", { className: "lead", html: m.goal }), h("p", { className: "small" }, `About ${m.hours} hours. Builds on: `, ...m.after.flatMap((id, i) => [i ? ", " : "", h("a", { href: `#module-${id}` }, store.course.modules.find((x) => x.id === id).title)]))),
    m.detail ? html(m.detail) : null,
    h("section", {}, h("h2", {}, "Your tasks"), list(m.tasks, "prose", "ol"), m.hints.length ? [hints, h("div", { className: "row" }, more)] : null),
    h("section", {}, h("h2", {}, "Acceptance criteria"), criteria),
    h("section", {}, h("h2", {}, "Use AI like this"), list(m.ai)),
    h("section", {}, h("h2", {}, "Review yourself"), list(m.review)),
    h("section", {}, h("h2", {}, "Evidence"), html(m.evidence), h("label", { htmlFor: area.id }, "Your evidence. Leave out passwords, keys and addresses you want to keep private."), area, h("div", { className: "row" }, count), status,
      next ? h("div", { className: "row next" }, h("a", { className: "button primary", href: `#milestone-${next.id}` }, `Next: ${next.title}`)) : null));
}

// --- library ------------------------------------------------------------------------------
export function promptsView() {
  return h("div", { className: "wrap narrow" }, head("Prompt patterns", "Six requests that keep the thinking with you. Replace the parts in square brackets."),
    ...store.course.prompts.map((p) => h("section", { id: uid("p") }, h("h2", {}, p.title), h("p", {}, h("strong", {}, "When: "), h("span", { html: p.when })),
      h("div", { className: "prompt" }, h("div", { className: "row spread" }, h("strong", {}, "Pattern"), copyButton(() => p.template)), h("pre", { tabIndex: 0 }, p.template)),
      h("details", {}, h("summary", {}, "Filled in"), h("pre", { className: "filled", tabIndex: 0 }, p.example)),
      h("p", {}, h("strong", {}, "The weak version: "), h("span", { html: p.weak })), h("h3", {}, "Before you keep the answer"), list(p.verify, "prose ticks"))),
    h("section", {}, h("h2", {}, "In every request"), list(["Give the context that matters, and nothing secret.", "Say what must not change.", "Ask for assumptions and for what it is unsure about.", "Decide before you ask how you will check the answer."])));
}

export function glossaryView() {
  return h("div", { className: "wrap narrow" }, head("Glossary", "Every technical word of the course, in one sentence."),
    h("dl", { className: "glossary" }, ...store.course.glossary.flatMap((t) => [h("dt", {}, t.term), h("dd", { html: t.meaning })])));
}

export function notebookView() {
  const all = lessons();
  const part = (title, rows, empty) => h("section", {}, h("h2", {}, title), rows.length ? rows : h("p", {}, empty));
  const noted = all.filter((l) => store.lesson(l.id).note.trim());
  return h("div", { className: "wrap narrow" }, head("Notebook", "Your notes, bookmarks and the lessons you want to see again."),
    part("Notes", noted.map((l) => h("article", { className: "note" }, h("h3", {}, h("a", { href: `#lesson-${l.id}` }, l.title)), h("p", { className: "pre" }, store.lesson(l.id).note))), "Write a note at the end of any lesson, and it appears here."),
    part("Revisit", [h("ul", { className: "lesson-list" }, ...all.filter((l) => store.lesson(l.id).revisit).map(lessonRow))].filter((u) => u.children.length), "Nothing is waiting."),
    part("Bookmarks", [h("ul", { className: "lesson-list" }, ...all.filter((l) => store.lesson(l.id).bookmarked).map(lessonRow))].filter((u) => u.children.length), "No bookmarks yet."),
    part("Opened the solution", [h("ul", { className: "lesson-list" }, ...all.filter((l) => store.lesson(l.id).solution_revealed).map(lessonRow))].filter((u) => u.children.length), "No reference solutions opened. These lessons are worth solving a second time."));
}

let searchIndex;
let lastSearch = "";
function buildIndex() {
  const { course } = store;
  return [
    ...lessons().map((l) => ({ title: l.title, href: `#lesson-${l.id}`, kind: "Lesson", text: plain([l.objective, ...l.body.map((b) => b.html ?? ""), l.exercise.brief, l.exercise.title, l.challenge.title, l.challenge.answer, l.deeper, l.local, l.recap.join(" "), l.terms.join(" ")].join(" ")) })),
    ...course.modules.map((m) => ({ title: m.title, href: `#module-${m.id}`, kind: "Module", text: m.summary })),
    ...course.capstone.milestones.map((m) => ({ title: m.title, href: `#milestone-${m.id}`, kind: "Capstone", text: plain([m.goal, ...m.tasks, ...m.criteria, ...m.review].join(" ")) })),
    ...course.prompts.map((p) => ({ title: p.title, href: "#prompts", kind: "Prompt pattern", text: plain(p.when) + p.template })),
    ...course.glossary.map((t) => ({ title: t.term, href: "#glossary", kind: "Glossary", text: plain(t.meaning) })),
  ].map((x) => ({ ...x, low: x.text.toLowerCase(), lowTitle: x.title.toLowerCase() }));
}

export function searchView() {
  searchIndex ??= buildIndex();
  const results = h("div", { "aria-live": "polite" });
  const input = h("input", { type: "search", id: uid("search"), value: lastSearch, autocomplete: "off", oninput: draw });
  function mark(text, word) {
    const at = text.toLowerCase().indexOf(word);
    if (at < 0) return [text.slice(0, 140)];
    const from = Math.max(0, at - 60);
    return [from ? "…" : "", text.slice(from, at), h("mark", {}, text.slice(at, at + word.length)), text.slice(at + word.length, at + 90), "…"];
  }
  function draw() {
    lastSearch = input.value;
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return results.replaceChildren(h("p", {}, "Try “transaction”, “401”, “backup” or “None”."));
    const found = searchIndex.map((x) => {
      let score = 0;
      for (const w of words) {
        if (x.lowTitle === w) score += 20;
        else if (x.lowTitle.includes(w)) score += 10;
        else if (x.low.includes(w)) score += 1;
        else return null;
      }
      return { ...x, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 30);
    results.replaceChildren(h("p", { className: "small" }, found.length ? plural(found.length, "result") : "Nothing found. Try one shorter word."),
      h("ul", { className: "found" }, ...found.map((x) => h("li", {}, h("a", { href: x.href }, x.title), h("span", { className: "small" }, ` ${x.kind}`), h("p", {}, ...mark(x.text, words[0]))))));
  }
  draw();
  return h("div", { className: "wrap narrow" }, head("Search"), h("label", { htmlFor: input.id }, "Search lessons, capstone, prompts and glossary"), input, results);
}

// --- progress and account -----------------------------------------------------------------
function form(title, fields, action, submit, after) {
  const error = h("p", { className: "error", role: "alert" });
  const inputs = Object.fromEntries(fields.map(([name, label, props]) => [name, h("input", { id: uid(name), name, required: true, ...props, "data-label": label })]));
  const button = h("button", { className: "primary" }, action);
  return h("form", { onsubmit: async (event) => {
    event.preventDefault();
    error.textContent = "";
    button.disabled = true;
    try { await submit(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))); after?.(); }
    catch (e) { error.textContent = [e.message, ...(e.fields ?? []).map((f) => `${f.field}: ${f.message}.`)].join(" "); }
    button.disabled = false;
  } }, h("h2", {}, title), ...fields.map(([name, label]) => h("div", {}, h("label", { htmlFor: inputs[name].id }, label), inputs[name])), error, button);
}

export function accountView(api, redraw) {
  const say = (text) => { redraw(); announce(text); };
  const email = ["email", "Email", { type: "email", autocomplete: "username", maxLength: 254 }];
  const now = (label) => ["password", label, { type: "password", autocomplete: "current-password", maxLength: 128 }];
  const fresh = (name, label) => [name, label, { type: "password", autocomplete: "new-password", minLength: 12, maxLength: 128 }];
  const reached = lessons().filter((l) => store.lessonStatus(l.id) === "done").length;
  const page = (...parts) => h("div", { className: "wrap narrow" }, head("Progress and account"), ...parts);

  if (store.user) {
    const waiting = store.browserOnly();
    const area = h("div");
    return page(
      h("p", {}, "Signed in as ", h("strong", {}, store.user.display_name), ` (${store.user.email}). ${reached} checkpoints reached. Your progress is stored on this server, and you can continue on any device.`),
      waiting.length ? h("section", { className: "cp-status" }, h("strong", {}, "This browser holds work from before you signed in"),
        h("p", {}, `${plural(waiting.length, "entry", "entries")} that your account does not have yet.`),
        h("button", { type: "button", className: "primary", onclick: () => { store.copyBrowserToAccount(); say("Copied to your account."); } }, "Copy to my account")) : null,
      h("div", { className: "row" }, h("button", { type: "button", onclick: async () => { await store.signOut().catch(() => {}); say("Signed out."); } }, "Sign out"),
        h("button", { type: "button", className: "quiet", onclick: async () => {
          const data = JSON.stringify(await api("GET", "auth/export"), null, 2);
          area.replaceChildren(h("a", { className: "button", download: "course-progress.json", href: URL.createObjectURL(new Blob([data], { type: "application/json" })) }, "Download the file"));
        } }, "Export my data")), area,
      h("details", {}, h("summary", {}, "Change password"), form("New password", [["current_password", "Current password", { type: "password", autocomplete: "current-password" }], fresh("new_password", "New password (12 characters or more)")], "Change password",
        (b) => api("POST", "auth/password", b), () => say("Password changed. Other devices are signed out."))),
      h("details", {}, h("summary", {}, "Delete my account"), h("p", {}, "This deletes your account and all progress on this server. It cannot be undone. Copies in backups disappear when those backups expire."),
        form("Confirm", [now("Password")], "Delete my account for good", async (b) => { await api("POST", "auth/delete", b); await store.forgetAccount(); }, () => say("The account was deleted."))));
  }
  const clear = h("button", { type: "button", className: "quiet", onclick: () => {
    if (clear.dataset.sure) { store.clearBrowser(); say("The progress in this browser was deleted."); }
    else { clear.dataset.sure = "1"; clear.className = "danger"; clear.textContent = "Yes, delete it for good"; }
  } }, "Delete the progress in this browser");
  return page(
    h("p", {}, `${reached} checkpoints reached. Your progress is stored `, h("strong", {}, "in this browser only"), ". It does not follow you to another device, and clearing the browser data deletes it."),
    store.config.accounts ? h("div", { className: "forms" },
      form("Sign in", [email, now("Password")], "Sign in", async (b) => store.signedIn(await api("POST", "auth/login", b)), () => say("Signed in.")),
      store.config.registration ? form("Create an account", [["display_name", "Name", { maxLength: 80, autocomplete: "nickname" }], email, fresh("password", "Password (12 characters or more)")], "Create account",
        async (b) => store.signedIn(await api("POST", "auth/register", b)), () => say("Account created.")) : h("p", {}, "New accounts are closed on this server. Ask its owner."))
      : h("p", {}, "This copy of the site has no accounts. To keep progress across devices, run it with a database. The README explains how."),
    h("div", { className: "row" }, clear));
}
