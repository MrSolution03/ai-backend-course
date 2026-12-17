// Visual simulations. They are models for teaching, not real servers, and every one says so.
// Pattern: a state object, buttons that change it, and draw() that shows it.
import { h, uid } from "./dom.js";

const button = (text, onclick, props = {}) => h("button", { type: "button", onclick, ...props }, text);

function frame(title, note) {
  const stage = h("div", { className: "stage" });
  const controls = h("div", { className: "controls" });
  const say = h("p", { className: "say", "aria-live": "polite" });
  const element = h("figure", { className: "sim" },
    h("figcaption", {}, h("strong", {}, title), h("span", { className: "small" }, note)), controls, stage, say);
  return { element, stage, controls, say: (text) => (say.textContent = text) };
}

function choices(legend, options, value, onChange) {
  const name = uid("choice");
  return h("fieldset", { className: "choices" }, h("legend", {}, legend),
    ...options.map(([id, text]) => h("label", {},
      h("input", { type: "radio", name, value: id, checked: id === value, onchange: () => onChange(id) }), text)));
}

const box = (title, lines, className = "") =>
  h("div", { className: `box ${className}` }, h("strong", {}, title), ...[lines].flat().map((l) => h("span", {}, l)));

// --- names and objects ------------------------------------------------------
function names() {
  const f = frame("Names point to objects", "A model of what Python does with each line.");
  const programs = {
    number: [
      ["a = 5", { a: "5" }, "The name a points to the number 5."],
      ["b = a", { a: "5", b: "5" }, "b points to the same 5. Nothing was copied."],
      ["a = 6", { a: "6", b: "5" }, "a moves to another number. b did not move, so b is still 5."],
    ],
    list: [
      ["a = [1, 2]", { a: "[1, 2]" }, "The name a points to a list."],
      ["b = a", { a: "[1, 2]", b: "[1, 2]" }, "b points to the same list. There is only one list."],
      ["b.append(3)", { a: "[1, 2, 3]", b: "[1, 2, 3]" }, "The list itself changed. Both names show the change."],
    ],
    copy: [
      ["a = [1, 2]", { a: "[1, 2]" }, "The name a points to a list."],
      ["b = a.copy()", { a: "[1, 2]", b: "[1, 2] " }, "Now there are two lists with equal contents."],
      ["b.append(3)", { a: "[1, 2]", b: "[1, 2, 3]" }, "Only the second list changed."],
    ],
  };
  let program = "number", step = 0;
  const next = button("Run next line", () => { step += 1; draw(); });
  f.controls.append(
    choices("Example", [["number", "Numbers"], ["list", "One list, two names"], ["copy", "A copy"]], program,
      (id) => { program = id; step = 0; draw(); }),
    next, button("Start again", () => { step = 0; draw(); }, { className: "quiet" }));
  function draw() {
    const lines = programs[program];
    const now = step ? lines[step - 1][1] : {};
    const objects = [...new Set(Object.values(now))];
    f.stage.replaceChildren(h("div", { className: "two" },
      h("ol", { className: "lines" }, ...lines.map(([code], i) =>
        h("li", { className: i === step - 1 ? "now" : i < step ? "past" : "" }, h("code", {}, code)))),
      h("div", { className: "objects" }, ...(objects.length ? objects.map((value) =>
        h("div", { className: "object" },
          h("span", { className: "tags" }, ...Object.keys(now).filter((k) => now[k] === value).map((k) => h("span", { className: "tag" }, k))),
          h("span", { "aria-hidden": "true", className: "arrow" }, "→"),
          h("code", { className: "value" }, value.trim()))) : [h("p", { className: "small" }, "No objects yet.")]))));
    next.disabled = step >= lines.length;
    f.say(step ? lines[step - 1][2] : "Press “Run next line”. Say what you expect before you press.");
  }
  draw();
  return f.element;
}

// --- request and response ---------------------------------------------------
function requestFlow() {
  const f = frame("One request through the system", "A model. Real systems have more steps.");
  const nodes = ["Client", "Proxy", "FastAPI app", "Database"];
  const stories = {
    ok: ["201", [
      [0, "POST /loans {\"tool_id\": 7}", "The client builds the request."],
      [1, "HTTPS ends here", "The proxy decrypts the request and passes it on."],
      [2, "route found, body valid", "FastAPI picks the route and checks the body."],
      [3, "INSERT, COMMIT", "The database stores the loan."],
      [2, "201 + JSON", "The app builds the response."],
      [1, "encrypted again", "The proxy sends it back over HTTPS."],
      [0, "201 Created", "The client sees that the loan exists."]]],
    missing: ["404", [
      [0, "GET /tools/99", "The client asks for tool 99."],
      [1, "passed on", "The proxy does not know tools. It only passes requests on."],
      [2, "route found, id is a number", "The request is valid."],
      [3, "0 rows", "The database finds nothing. That is not an error."],
      [2, "raise HTTPException(404)", "The app turns “nothing found” into a 404."],
      [0, "404 Not Found", "The client asked for something that does not exist. The server works."]]],
    invalid: ["422", [
      [0, "POST /loans {\"tool_id\": \"x\"}", "The client sends text where a number belongs."],
      [1, "passed on", "The proxy does not read the body."],
      [2, "validation fails", "FastAPI refuses the body. Your function never runs, and the database is never asked."],
      [0, "422 Unprocessable", "The client must correct the request."]]],
    down: ["503", [
      [0, "POST /loans {\"tool_id\": 7}", "The request is correct."],
      [1, "passed on", "The proxy passes it on."],
      [2, "route found, body valid", "The app wants to save the loan."],
      [3, "no answer", "The database is down. The app waits until its timeout, and no longer."],
      [2, "log the error, answer 503", "Details go to the log. The user gets a short, honest message."],
      [0, "503 Unavailable", "Not the client's fault. Trying later can help."]]],
    lost: ["no answer", [
      [0, "POST /loans {\"tool_id\": 7}", "The request is correct."],
      [1, "passed on", "Everything is normal."],
      [2, "valid", "Everything is normal."],
      [3, "INSERT, COMMIT", "The loan is stored."],
      [1, "connection lost", "The mobile network breaks before the answer arrives."],
      [0, "?", "The client does not know that the loan exists. If it sends the request again, what happens?"]]],
  };
  let story = "ok", step = 0;
  const next = button("Next step", () => { step += 1; draw(); });
  f.controls.append(
    choices("Ending", [["ok", "Created"], ["missing", "Not found"], ["invalid", "Invalid"], ["down", "Database down"], ["lost", "Answer lost"]],
      story, (id) => { story = id; step = 0; draw(); }),
    next, button("Start again", () => { step = 0; draw(); }, { className: "quiet" }));
  function draw() {
    const [, steps] = stories[story];
    const [at, label, text] = steps[step];
    const visited = new Set(steps.slice(0, step + 1).map((s) => s[0]));
    const bad = /down|lost|fails|404|422|503|no answer|\?/.test(label) && label !== "passed on";
    f.stage.replaceChildren(h("ol", { className: "flow" }, ...nodes.map((name, i) =>
      h("li", { className: `${i === at ? "now" : ""} ${visited.has(i) ? "past" : ""} ${i === at && bad ? "bad" : ""}` },
        h("strong", {}, name), h("span", {}, i === at ? label : visited.has(i) ? "passed" : "not reached")))));
    next.disabled = step >= steps.length - 1;
    f.say(`Step ${step + 1} of ${steps.length}. ${text}`);
  }
  draw();
  return f.element;
}

// --- routing ----------------------------------------------------------------
function router() {
  const f = frame("Which route answers?", "The same matching idea that FastAPI uses: method and pattern, from top to bottom.");
  let routes = [["GET", "/tools"], ["GET", "/tools/{tool_id}"], ["GET", "/tools/search"], ["POST", "/tools"], ["DELETE", "/tools/{tool_id}"]];
  const method = h("select", { id: uid("m"), onchange: draw }, ...["GET", "POST", "DELETE"].map((m) => h("option", {}, m)));
  const path = h("input", { id: uid("p"), value: "/tools/search", spellcheck: false, autocapitalize: "off", oninput: draw });
  f.controls.append(h("label", { htmlFor: method.id }, "Method"), method, h("label", { htmlFor: path.id }, "Path"), path,
    button("Move /tools/search up or down", () => {
      const i = routes.findIndex((r) => r[1] === "/tools/search");
      const j = i === 2 ? 1 : 2;
      [routes[i], routes[j]] = [routes[j], routes[i]];
      draw();
    }));
  const match = (pattern, value) => {
    const a = pattern.split("/"), b = value.split("/");
    if (a.length !== b.length) return null;
    const found = {};
    for (let i = 0; i < a.length; i++) {
      if (a[i].startsWith("{") && b[i]) found[a[i].slice(1, -1)] = b[i];
      else if (a[i] !== b[i]) return null;
    }
    return found;
  };
  function draw() {
    const target = path.value.split("?")[0];
    let winner = -1, pathOnly = false;
    const rows = routes.map(([m, p], i) => {
      let result = "not tried";
      const params = match(p, target);
      if (winner < 0) {
        if (params && m === method.value) { winner = i; result = "match"; }
        else if (params) { pathOnly = true; result = "path fits, method does not"; }
        else result = "no";
      }
      return h("tr", { className: i === winner ? "now" : "" }, h("td", {}, m), h("td", {}, h("code", {}, p)), h("td", {}, result));
    });
    f.stage.replaceChildren(h("div", { className: "scroll", tabIndex: 0 }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Method"), h("th", {}, "Pattern"), h("th", {}, "Result"))), h("tbody", {}, ...rows))));
    if (winner < 0) return f.say(pathOnly ? "405 Method Not Allowed: the path exists, but not with this method." : "404 Not Found: no pattern fits.");
    const params = match(routes[winner][1], target);
    const id = params.tool_id;
    if (id === undefined) return f.say("This route answers.");
    f.say(/^-?\d+$/.test(id) ? `This route answers with tool_id = ${id}.`
      : `This route is chosen with tool_id = "${id}". That is not an integer, so the answer is 422, and the routes below are never tried.`);
  }
  draw();
  return f.element;
}

// --- validation -------------------------------------------------------------
function validator() {
  const f = frame("A gate for data", "A small copy of the rules in this page, not Pydantic itself. The coding task uses the real one.");
  const samples = {
    "Good": '{"tool_id": 7, "days": 10}',
    "Number as text": '{"tool_id": "7"}',
    "Too long": '{"tool_id": 7, "days": 30}',
    "Missing": '{"days": 3}',
    "Broken JSON": '{"tool_id": 7,',
  };
  const input = h("textarea", { id: uid("json"), rows: 3, spellcheck: false, className: "mono", value: samples.Good, oninput: draw });
  f.controls.append(...Object.keys(samples).map((name) => button(name, () => { input.value = samples[name]; draw(); }, { className: "quiet" })));
  const integer = (v) => Number.isInteger(v) ? v : typeof v === "string" && /^\s*-?\d+\s*$/.test(v) ? Number(v) : null;
  const output = h("div");
  f.stage.append(h("label", { htmlFor: input.id }, "Request body for ", h("code", {}, "LoanIn(tool_id: int, days: 1 to 14 = 14)")), input, output);
  function draw() {
    let data;
    try { data = JSON.parse(input.value); } catch {
      output.replaceChildren(box("422", "The body is not valid JSON", "bad"));
      return f.say("The text is not JSON, so there are no fields to check.");
    }
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      output.replaceChildren(box("422", "An object was expected", "bad"));
      return f.say("It is JSON, but not an object with fields.");
    }
    const rows = [];
    const check = (name, required) => {
      if (!(name in data)) return rows.push([name, required ? "missing" : "14", required ? "Field required" : "default used", !required]);
      const value = integer(data[name]);
      if (value === null) return rows.push([name, JSON.stringify(data[name]), "should be a valid integer", false]);
      if (name === "days" && (value < 1 || value > 14)) return rows.push([name, String(value), "must be from 1 to 14", false]);
      rows.push([name, String(value), typeof data[name] === "string" ? "text was converted to a number" : "ok", true]);
    };
    check("tool_id", true); check("days", false);
    for (const extra of Object.keys(data).filter((k) => !["tool_id", "days"].includes(k)))
      rows.push([extra, JSON.stringify(data[extra]), "unknown field, ignored by default", true]);
    const good = rows.every((r) => r[3]);
    output.replaceChildren(h("div", { className: "scroll", tabIndex: 0 }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Field"), h("th", {}, "Value"), h("th", {}, "Result"))),
      h("tbody", {}, ...rows.map((r) => h("tr", { className: r[3] ? "" : "bad" }, h("td", {}, h("code", {}, r[0])), h("td", {}, r[1]), h("td", {}, r[2])))))));
    f.say(good ? "Accepted. Your function runs with clean data." : "422. Your function does not run, and the client learns which field is wrong.");
  }
  draw();
  return f.element;
}

// --- event loop -------------------------------------------------------------
function eventLoop() {
  const f = frame("Three requests, each waits 2 seconds", "A model with simple numbers. The numbers are chosen to be easy to compare.");
  const modes = {
    await: ["async def with await", [[0, .2, 2.2], [.2, .4, 2.4], [.4, .6, 2.6]], 2.8,
      "While one request waits, the loop starts the next one. All three finish after about 3 seconds."],
    block: ["async def with time.sleep", [[0, 2.2, 2.2], [2.2, 4.4, 4.4], [4.4, 6.6, 6.6]], 6.6,
      "Each request keeps the loop busy while it sleeps. The third user waits almost 7 seconds, and so does everybody else on the server."],
    thread: ["plain def in the thread pool", [[0, .2, 2.2], [0, .2, 2.2], [0, .2, 2.2]], 2.4,
      "Each request gets its own thread, so a blocking call holds only that thread. It works well until all threads are in use."],
  };
  let mode = "await";
  f.controls.append(choices("How the route is written", Object.entries(modes).map(([id, m]) => [id, m[0]]), mode, (id) => { mode = id; draw(); }));
  const pct = (v) => `${(v / 7) * 100}%`;
  function draw() {
    const [, rows, end, text] = modes[mode];
    f.stage.replaceChildren(h("div", { className: "timeline" },
      ...rows.map(([start, busy, done], i) => h("div", { className: "lane" }, h("span", {}, `Request ${i + 1}`),
        h("div", { className: "track" },
          h("span", { className: "busy", style: `left:${pct(start)};width:${pct(busy - start)}` }),
          h("span", { className: "wait", style: `left:${pct(busy)};width:${pct(done - busy)}` }),
          done < end || mode !== "block" ? h("span", { className: "busy", style: `left:${pct(done)};width:${pct(.2)}` }) : null))),
      h("div", { className: "lane axis", "aria-hidden": "true" }, h("span", {}, "Seconds"), h("div", { className: "track" },
        ...[0, 1, 2, 3, 4, 5, 6].map((s) => h("span", { style: `left:${pct(s)}` }, s))))),
      h("p", { className: "small key" }, h("span", { className: "busy" }), "holds the worker ", h("span", { className: "wait" }), "waits, others can run"));
    f.say(text);
  }
  draw();
  return f.element;
}

// --- index ------------------------------------------------------------------
function index() {
  const f = frame("Find one row", "A model: it counts comparisons. Real databases read pages and cache them.");
  const sizes = [100, 10000, 1000000, 100000000];
  const slider = h("input", { type: "range", id: uid("rows"), min: 0, max: sizes.length - 1, step: 1, value: 1, oninput: draw });
  f.controls.append(h("label", { htmlFor: slider.id }, "Rows in the table"), slider);
  function draw() {
    const n = sizes[slider.value];
    slider.setAttribute("aria-valuetext", `${n.toLocaleString("en")} rows`);
    const scan = n, tree = Math.ceil(Math.log2(n));
    const bar = (label, value) => h("div", { className: "bar-row" }, h("span", {}, label),
      h("div", { className: "bar" }, h("span", { style: `width:${Math.max((value / scan) * 100, .4)}%` })), h("strong", {}, value.toLocaleString("en")));
    f.stage.replaceChildren(h("p", {}, h("strong", {}, `${n.toLocaleString("en")} rows`)), bar("No index: read every row", scan), bar("With an index: halve the search each time", tree));
    f.say(`About ${tree} comparisons instead of up to ${scan.toLocaleString("en")}. Multiply the rows by 100, and the index needs only about 7 more. ${n <= 100 ? "For a table this small, the difference does not matter." : ""}`);
  }
  draw();
  return f.element;
}

// --- transaction ------------------------------------------------------------
function transaction() {
  const f = frame("Move 4 boxes from A to B", "A model of one connection and one other reader.");
  let mode = "with", step, saved, own, crashed;
  const next = button("Next statement", () => { step += 1; run(); });
  const crash = button("Cut the power", () => { crashed = true; own = { ...saved }; draw(); }, { className: "danger" });
  f.controls.append(
    choices("Mode", [["with", "With a transaction"], ["without", "Without"]], mode, (id) => { mode = id; reset(); }),
    next, crash, button("Start again", reset, { className: "quiet" }));
  const list = () => mode === "with"
    ? ["BEGIN", "UPDATE … A = A - 4", "UPDATE … B = B + 4", "COMMIT"]
    : ["UPDATE … A = A - 4", "UPDATE … B = B + 4"];
  function reset() { step = 0; saved = { A: 10, B: 0 }; own = { ...saved }; crashed = false; draw(); }
  function run() {
    const line = list()[step - 1];
    if (line.includes("A - 4")) own.A -= 4;
    if (line.includes("B + 4")) own.B += 4;
    if (mode === "without" || line === "COMMIT") saved = { ...own };
    draw();
  }
  const shelf = (title, s) => h("div", { className: "shelf" }, h("strong", {}, title),
    ...["A", "B"].map((k) => h("div", { className: "boxes" }, h("span", {}, `Shelf ${k}: ${s[k]}`),
      h("span", { "aria-hidden": "true", className: "crates" }, ...Array.from({ length: s[k] }, () => h("i"))))),
    h("span", { className: s.A + s.B === 10 ? "" : "bad" }, `Total: ${s.A + s.B}`));
  function draw() {
    const lines = list(), done = step >= lines.length;
    f.stage.replaceChildren(h("div", { className: "two" },
      h("ol", { className: "lines" }, ...lines.map((t, i) => h("li", { className: i === step - 1 ? "now" : i < step ? "past" : "" }, h("code", {}, t)))),
      h("div", { className: "shelves" }, shelf(crashed ? "After the restart" : "This connection sees", own), shelf("Everybody else sees", saved))));
    next.disabled = crash.disabled = done || crashed;
    if (crashed) return f.say(saved.A + saved.B === 10
      ? "After the restart all 10 boxes are there. The unfinished work was rolled back."
      : "4 boxes are gone for good. The first statement was already saved, and the second never ran.");
    if (!step) return f.say("Run the statements one by one. Then start again and cut the power in the middle.");
    if (done) return f.say(mode === "with" ? "Committed. Now everybody sees both changes at the same moment." : "It worked this time, because nothing went wrong in between.");
    f.say(mode === "with" ? "Only this connection sees its changes. Others still see the old, complete state." : "This change is already saved and visible, although the move is only half done.");
  }
  reset();
  return f.element;
}

// --- docker compose ---------------------------------------------------------
function compose() {
  const f = frame("What survives?", "A model. No real containers run here.");
  let s;
  const actions = {
    "docker compose up -d": () => {
      if (s.up) return "Nothing changes. Everything is already running.";
      s.up = true;
      if (s.named && s.volume === null) s.volume = 0;
      if (!s.named && s.inside === null) s.inside = 0;
      return "New containers start from the images." + (s.named && s.volume ? " The database finds its old data in the volume." : "");
    },
    "Save one loan": () => {
      if (!s.up) return "Connection refused. The containers are not running.";
      if (s.named) s.volume += 1; else s.inside += 1;
      return s.named ? "The row is written to the named volume." : "The row is written inside the container.";
    },
    "docker compose restart": () => s.up ? "The processes restart in the same containers. All data is still there." : "There is nothing to restart.",
    "docker compose down": () => { s.up = false; const lost = s.inside; s.inside = null; return lost ? `The containers are removed, and ${lost} row(s) with them.` : "The containers are removed. The named volume stays on the disk."; },
    "docker compose down -v": () => { s.up = false; const lost = (s.volume ?? 0) + (s.inside ?? 0); s.volume = s.inside = null; return lost ? `Containers AND volumes are removed. ${lost} row(s) are gone.` : "Containers and volumes are removed."; },
  };
  const mode = choices("Database storage", [["yes", "Named volume"], ["no", "No named volume"]], "yes", (v) => { reset(v === "yes"); draw("Started again with the other setup."); });
  f.controls.append(mode, ...Object.keys(actions).map((name) =>
    button(name, () => draw(actions[name]()), { className: name.endsWith("-v") ? "danger" : "quiet" })));
  const reset = (named) => { s = { named, up: false, volume: null, inside: null }; };
  function draw(text) {
    const rows = s.named ? s.volume : s.inside;
    f.stage.replaceChildren(h("div", { className: "flow-boxes" },
      box("proxy", s.up ? ["running", "ports 80 and 443, public"] : "no container", s.up ? "on" : "off"),
      box("api", s.up ? ["running", "private network only"] : "no container", s.up ? "on" : "off"),
      box("db", s.up ? ["running", "private network only", s.named ? "stores in the volume" : `${s.inside} rows inside`] : "no container", s.up ? "on" : "off"),
      box("volume “data”", !s.named ? "not configured" : s.volume === null ? "does not exist" : `${s.volume} rows on the disk`, s.volume === null ? "off" : "disk")));
    f.say(`${text} ${rows === null ? "There is no database data now." : `Rows in the database: ${rows}.`}`);
  }
  reset(true);
  draw("Begin with “docker compose up -d”, save a loan, and then try “down”.");
  return f.element;
}

// --- backup and restore -----------------------------------------------------
function backup() {
  const f = frame("One bad week", "A model. Backups run every night at 02:00, and the disaster comes on Friday at 18:00.");
  let place = "other", tested = "yes", event = "disk";
  f.controls.append(
    choices("Copies are stored", [["same", "On the same server"], ["other", "Also in another place"]], place, (v) => { place = v; draw(); }),
    choices("Restore was tested", [["yes", "Last month"], ["no", "Never"]], tested, (v) => { tested = v; draw(); }),
    choices("Disaster", [["disk", "The disk breaks"], ["delete", "DELETE without WHERE"], ["silent", "Backups have been empty for 3 weeks"]], event, (v) => { event = v; draw(); }));
  function draw() {
    const gone = event === "disk" && place === "same";
    const empty = event === "silent";
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    f.stage.replaceChildren(h("ol", { className: "days" }, ...days.map((d) =>
      h("li", { className: gone || empty ? "bad" : d === "Fri" ? "now" : "past" }, h("strong", {}, d), h("span", {}, empty ? "0 bytes" : gone ? "copy lost" : "copy ok"))),
      h("li", { className: "event" }, h("strong", {}, "Fri 18:00"), h("span", {}, event === "delete" ? "all loans deleted" : "the disk breaks"))));
    if (empty) return f.say(tested === "yes"
      ? "The restore test last month found nothing wrong, because the copies were still good then. Check every file after it is written, and alert when a good one is missing. You lose at least 3 weeks."
      : "Nobody noticed, because the job reported success. You lose everything since the last good copy, if it still exists.");
    if (gone) return f.say("The copies were on the same disk. Everything is lost. It is an easy mistake to make, because the copies looked fine every morning.");
    f.say(`The copy from Friday 02:00 is good. You lose 16 hours of work: that is your real recovery point. ${tested === "yes"
      ? "You know the steps, and you know how long they take."
      : "But nobody has ever done a restore here. Expect missing passwords, wrong versions and a long evening."}${event === "delete" ? " Stop the app first, so that nothing new is written. Restore into a new database, and then move only the lost rows." : ""}`);
  }
  draw();
  return f.element;
}

const SIMS = { names, router, validator, index, transaction, compose, backup, "request-flow": requestFlow, "event-loop": eventLoop };
export const simulation = (name) => SIMS[name]();
