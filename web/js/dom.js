// A very small helper to create elements. Strings become text, never HTML.
// `html` is only for course content, which is written by the course authors.
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name === "html") element.innerHTML = value;
    else if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name in element && name !== "list" && name !== "form") element[name] = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

export const plain = (html) => {
  const box = document.createElement("template");
  box.innerHTML = html;
  return box.content.textContent;
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const hours = (minutes) => {
  const value = Math.round((minutes / 60) * 2) / 2;
  return minutes < 60 ? `${minutes} min` : `${value} h`;
};

let announcer;
export function announce(text) {
  announcer ??= document.getElementById("announcer");
  announcer.textContent = "";
  setTimeout(() => (announcer.textContent = text), 50);
}

export function copyButton(getText, label = "Copy") {
  const button = h("button", { type: "button", className: "quiet", onclick: copy }, label);
  async function copy() {
    try {
      await navigator.clipboard.writeText(getText());
      button.textContent = "Copied";
      announce("Copied");
    } catch {
      button.textContent = "Select the text to copy it";
    }
    setTimeout(() => (button.textContent = label), 2000);
  }
  return button;
}

let counter = 0;
export const uid = (prefix) => `${prefix}-${++counter}`;
