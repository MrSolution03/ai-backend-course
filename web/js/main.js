import { h } from "./dom.js";
import { lessonView } from "./lesson.js";
import { api, store } from "./store.js";
import * as views from "./views.js";

const main = document.getElementById("main");
const isStatic = document.querySelector('meta[name="course-mode"]')?.content === "static";

const LINKS = [["", "Course"], ["capstone", "Capstone"], ["prompts", "Prompts"], ["glossary", "Glossary"], ["notebook", "Notebook"], ["search", "Search"], ["account", "Progress"]];

function find(hash) {
  const { modules, capstone } = store.course;
  const [, kind, id] = hash.match(/^(module|lesson|milestone)-(.+)$/) ?? [];
  if (kind === "module") {
    const m = modules.find((x) => x.id === id);
    if (m) return [m.title, () => views.moduleView(m), ""];
  }
  if (kind === "lesson") {
    const all = modules.flatMap((m) => m.lessons.map((l) => [m, l]));
    const i = all.findIndex(([, l]) => l.id === id);
    if (i >= 0) return [all[i][1].title, () => lessonView(all[i][0], all[i][1], all[i + 1]?.[1], all[i - 1]?.[1]), ""];
  }
  if (kind === "milestone") {
    const m = capstone.milestones.find((x) => x.id === id);
    if (m) return [m.title, () => views.milestoneView(m), "capstone"];
  }
  return {
    "": ["Course", views.dashboard, ""], capstone: ["Capstone", views.capstoneView, "capstone"], prompts: ["Prompt patterns", views.promptsView, "prompts"],
    glossary: ["Glossary", views.glossaryView, "glossary"], notebook: ["Notebook", views.notebookView, "notebook"], search: ["Search", views.searchView, "search"],
    account: ["Progress and account", () => views.accountView(api, show), "account"],
  }[hash] ?? ["Not found", () => h("div", { className: "wrap narrow" }, h("h1", { tabIndex: -1 }, "This page does not exist"), h("p", {}, "The lesson may have been renamed. ", h("a", { href: "#search" }, "Search for it"), " or go to the ", h("a", { href: "#" }, "course map"), ".")), ""];
}

let first = true;
function show() {
  store.commitDrafts();
  const [title, draw, section] = find(decodeURIComponent(location.hash.slice(1)));
  document.title = title === "Course" ? "AI-Assisted Backend Engineering" : `${title} | AI-Assisted Backend Engineering`;
  main.replaceChildren(draw());
  nav(section);
  if (!first) { window.scrollTo(0, 0); main.querySelector("h1")?.focus({ preventScroll: true }); }
  first = false;
}

function nav(section) {
  document.getElementById("nav").replaceChildren(...LINKS.map(([id, text]) =>
    h("a", { href: `#${id}`, "aria-current": id === section ? "page" : null }, id === "account" && store.user ? store.user.display_name : text)));
}

const saved = document.getElementById("saved");
const TEXT = { saving: "Saving", saved: "Saved", waiting: "Not sent yet. Will try again", blocked: "This browser does not allow saving", "signed-out": "Signed out. Sign in to save" };
let hide;
store.listeners.add((status) => {
  saved.textContent = TEXT[status] ?? "";
  saved.className = status;
  clearTimeout(hide);
  if (status === "saved") hide = setTimeout(() => (saved.textContent = ""), 2500);
});

document.getElementById("skip").addEventListener("click", (event) => { event.preventDefault(); (main.querySelector("h1") ?? main).focus(); });

const theme = document.getElementById("theme");
const drawTheme = () => {
  const dark = getComputedStyle(document.documentElement).colorScheme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  theme.textContent = dark ? "Light" : "Dark";
  theme.setAttribute("aria-label", dark ? "Switch to light colours" : "Switch to dark colours");
  return dark;
};
theme.addEventListener("click", () => {
  const value = drawTheme() ? "light" : "dark";
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem("aibe:theme", value); } catch { /* the choice lasts for this visit */ }
  drawTheme();
});
drawTheme();

try {
  const response = await fetch("content.json");
  if (!response.ok) throw new Error(`content.json: ${response.status}`);
  await store.start(await response.json(), isStatic);
  window.addEventListener("hashchange", show);
  show();
} catch (error) {
  console.error(error);
  main.replaceChildren(h("div", { className: "wrap narrow" }, h("h1", {}, "The course could not be loaded"), h("p", {}, "Check your connection and load the page again."), h("p", { className: "small" }, String(error.message))));
}
