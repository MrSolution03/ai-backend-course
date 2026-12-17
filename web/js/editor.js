// A plain textarea with line numbers and colours behind it. It stays a real form field,
// so it works with screen readers, phones and the browser's own undo.
import { h, uid } from "./dom.js";

const TOKENS = /(#.*)|("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|[fFrRbB]?"(?:\\.|[^"\\\n])*"?|[fFrRbB]?'(?:\\.|[^'\\\n])*'?)|\b(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b|(@[\w.]+)|\b(\d[\w.]*)\b/g;
const CLASSES = ["c", "s", "k", "nd", "m"];

function colour(code) {
  const parts = [];
  let last = 0;
  for (const match of code.matchAll(TOKENS)) {
    parts.push(code.slice(last, match.index));
    parts.push(h("span", { className: CLASSES[match.slice(1).findIndex((g) => g !== undefined)] }, match[0]));
    last = match.index + match[0].length;
  }
  return [...parts, code.slice(last), "\n"];
}

export function editor({ value, label, onChange, onRun }) {
  const help = uid("editor-help");
  const gutter = h("div", { className: "gutter", "aria-hidden": "true" });
  const paint = h("pre", { className: "paint", "aria-hidden": "true" });
  let leaving = false;
  const area = h("textarea", {
    value, spellcheck: false, autocapitalize: "off", autocomplete: "off", wrap: "off",
    "aria-label": label, "aria-describedby": help,
    oninput: () => { draw(); onChange(area.value); },
    onkeydown: keys,
  });

  function insert(text) {
    // execCommand keeps the browser's undo history; setRangeText is the fallback.
    if (!document.execCommand("insertText", false, text)) {
      area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
      area.dispatchEvent(new Event("input"));
    }
  }
  function keys(event) {
    const before = area.value.slice(0, area.selectionStart);
    const line = before.slice(before.lastIndexOf("\n") + 1);
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); onRun(); }
    else if (event.key === "Escape") leaving = true;
    else if (event.key === "Tab" && !leaving && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (!event.shiftKey) insert("    ".slice(line.length % 4));
      else if (/^ {1,4}/.test(line)) {
        const start = before.length - line.length;
        const cut = line.match(/^ {1,4}/)[0].length;
        area.setRangeText("", start, start + cut, "preserve");
        area.dispatchEvent(new Event("input"));
      }
    } else if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      insert("\n" + line.match(/^ */)[0] + (/:\s*(#.*)?$/.test(line) ? "    " : ""));
    } else if (event.key !== "Shift") leaving = false;
  }
  function draw() {
    const lines = area.value.split("\n").length;
    gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
    paint.replaceChildren(...colour(area.value));
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
    area.style.width = "100%";
    area.style.width = `${Math.max(area.scrollWidth, area.clientWidth)}px`;
  }
  const element = h("div", { className: "editor" },
    h("div", { className: "editor-scroll" }, gutter, h("div", { className: "layers" }, paint, area)));
  const hint = h("p", { id: help, className: "small" },
    "Ctrl or Cmd + Enter runs the code. Tab indents. To leave the editor with the keyboard, press Escape, then Tab.");
  new ResizeObserver(() => draw()).observe(element);
  return { element, hint, get: () => area.value, set: (text) => { area.value = text; draw(); onChange(text); }, focus: () => area.focus() };
}
