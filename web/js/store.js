// Learner progress. Two places it can live:
//   "browser": localStorage of this browser only (no account, or a static copy of the site)
//   "account": the server, through /api. Unsent changes wait in localStorage and are retried.
import { lessonComplete, milestoneComplete } from "./completion.js";

const EMPTY = {
  lessons: { code: null, exercise_passed: false, hints_used: 0, solution_revealed: false, quiz_answers: [],
    explanation: "", rubric_checks: [], note: "", bookmarked: false, revisit: false },
  milestones: { criteria_checks: [], evidence: "" },
};
const ID = { lessons: "lesson_id", milestones: "milestone_id" };
const LOCAL_KEY = "aibe:progress";

const disk = {
  read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch { /* storage is blocked, so there is nothing to remove */ }
  },
};

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail ?? "The server did not answer as expected.");
    this.status = status;
    this.fields = body?.fields ?? [];
  }
}

export async function api(method, path, body, options = {}) {
  let response;
  try {
    response = await fetch(`api/${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    });
  } catch {
    throw new ApiError(0, { detail: "The server cannot be reached. Check your connection." });
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export const store = {
  config: { accounts: false, registration: false },
  user: null,
  course: null,
  data: { lessons: {}, milestones: {} },
  status: "idle", // idle | saving | saved | waiting | signed-out | blocked
  listeners: new Set(),
  index: { lessons: {}, milestones: {} },

  get where() { return this.user ? "account" : "browser"; },

  async start(course, isStatic) {
    this.course = course;
    for (const m of course.modules) for (const l of m.lessons) this.index.lessons[l.id] = l;
    for (const m of course.capstone.milestones) this.index.milestones[m.id] = m;
    if (!isStatic) {
      this.config = await api("GET", "config").catch(() => this.config);
      if (this.config.accounts && this.config.has_session) this.user = await api("GET", "auth/me").catch(() => null);
    }
    await this.load();
    window.addEventListener("online", () => this.flush());
    window.addEventListener("pagehide", () => { this.commitDrafts(); this.flush(true); });
    setInterval(() => this.status === "waiting" && this.flush(), 15000);
  },

  async load() {
    this.data = { lessons: {}, milestones: {} };
    if (this.user) {
      const remote = await api("GET", "progress");
      for (const kind of ["lessons", "milestones"])
        for (const row of remote[kind]) this.data[kind][row[ID[kind]]] = row;
      const pending = this.pending();
      for (const kind of ["lessons", "milestones"])
        for (const [id, patch] of Object.entries(pending[kind]))
          this.data[kind][id] = { ...EMPTY[kind], ...this.data[kind][id], ...patch };
      this.flush();
    } else {
      const saved = disk.read(LOCAL_KEY);
      if (saved?.lessons && saved?.milestones) this.data = saved;
    }
  },

  get(kind, id) { return { ...EMPTY[kind], ...this.data[kind][id] }; },
  lesson(id) { return this.get("lessons", id); },
  milestone(id) { return this.get("milestones", id); },

  lessonStatus(id) {
    const row = this.data.lessons[id];
    if (!row) return "new";
    if (row.completed_at) return "done";
    const started = row.code || row.exercise_passed || row.explanation || row.quiz_answers?.length || row.hints_used;
    return started ? "started" : "new";
  },
  moduleDone(module) { return module.lessons.filter((l) => this.lessonStatus(l.id) === "done").length; },

  // --- saving ---------------------------------------------------------------
  update(kind, id, patch) {
    const before = this.get(kind, id);
    const next = { ...before, ...patch, updated_at: new Date().toISOString() };
    const item = this.index[kind][id];
    if (kind === "lessons") {
      next.completed_at = before.completed_at ?? (lessonComplete(item, next) ? next.updated_at : null);
    } else {
      next.completed_at = milestoneComplete(item, next) ? (before.completed_at ?? next.updated_at) : null;
    }
    this.data[kind][id] = next;
    if (this.user) {
      const pending = this.pending();
      pending[kind][id] = { ...pending[kind][id], ...patch };
      this.setPending(pending);
      this.setStatus("saving");
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), 700);
    } else {
      this.setStatus(disk.write(LOCAL_KEY, this.data) ? "saved" : "blocked");
    }
    return next;
  },

  // Typing is saved after a short pause, and at once when the learner leaves the lesson or the page.
  drafts: new Map(),
  later(kind, id, patch, after) {
    const key = `${kind}/${id}/${Object.keys(patch)}`;
    clearTimeout(this.drafts.get(key)?.timer);
    const commit = () => { this.drafts.delete(key); this.update(kind, id, patch); after?.(); };
    this.drafts.set(key, { commit, timer: setTimeout(commit, 600) });
  },
  commitDrafts() {
    for (const { commit, timer } of [...this.drafts.values()]) { clearTimeout(timer); commit(); }
  },

  pendingKey() { return `aibe:pending:${this.user.email}`; },
  pending() {
    this.unsent ??= disk.read(this.pendingKey()) ?? { lessons: {}, milestones: {} };
    return this.unsent;
  },
  setPending(value) { this.unsent = value; disk.write(this.pendingKey(), value); },

  async flush(leaving = false) {
    if (!this.user) return;
    if (this.sending && !leaving) { this.again = true; return; }
    const work = this.pending();
    const jobs = ["lessons", "milestones"].flatMap((kind) =>
      Object.entries(work[kind]).map(([id, patch]) => ({ kind, id, patch })));
    if (!jobs.length) { if (this.status === "saving") this.setStatus("saved"); return; }
    if (leaving) { // keep the copy on disk: if this request is lost, the next visit sends it again
      for (const job of jobs) api("PATCH", `progress/${job.kind}/${job.id}`, job.patch, { keepalive: true }).catch(() => {});
      return;
    }
    this.sending = true;
    try {
      for (const job of jobs) {
        const sent = JSON.stringify(job.patch);
        try {
          const row = await api("PATCH", `progress/${job.kind}/${job.id}`, job.patch);
          this.data[job.kind][job.id].completed_at = row.completed_at;
        } catch (error) {
          // 404 and 422 will not get better by repeating. Everything else is kept and retried.
          if (![404, 422].includes(error.status)) throw error;
          console.warn("Not saved:", job.id, error.message);
        }
        const now = this.pending(); // changes made while we were sending must not be dropped
        const rest = { ...now[job.kind][job.id] };
        for (const [key, value] of Object.entries(JSON.parse(sent)))
          if (JSON.stringify(rest[key]) === JSON.stringify(value)) delete rest[key];
        if (Object.keys(rest).length) now[job.kind][job.id] = rest;
        else delete now[job.kind][job.id];
        this.setPending(now);
      }
      this.setStatus("saved");
    } catch (error) {
      this.setStatus(error.status === 401 ? "signed-out" : "waiting");
    } finally {
      this.sending = false;
    }
    if (this.again) { this.again = false; this.flush(); }
  },

  setStatus(status) { this.status = status; for (const f of this.listeners) f(status); },

  // --- accounts -------------------------------------------------------------
  async signedIn(user) { this.user = user; this.unsent = null; await this.load(); },
  async signOut() {
    this.commitDrafts();
    await this.flush();
    await api("POST", "auth/logout");
    this.user = null; this.unsent = null;
    await this.load();
  },
  forgetAccount() { disk.remove(this.pendingKey()); this.user = null; this.unsent = null; return this.load(); },

  // Work done in this browser before signing in, for lessons the account does not have yet.
  browserOnly() {
    const local = disk.read(LOCAL_KEY);
    if (!this.user || !local) return [];
    return ["lessons", "milestones"].flatMap((kind) =>
      Object.entries(local[kind] ?? {})
        .filter(([id]) => this.index[kind][id] && !this.data[kind][id])
        .map(([id, row]) => ({ kind, id, row })));
  },
  copyBrowserToAccount() {
    for (const { kind, id, row } of this.browserOnly()) {
      const patch = Object.fromEntries(Object.keys(EMPTY[kind]).filter((k) => k in row).map((k) => [k, row[k]]));
      this.update(kind, id, patch);
    }
  },
  loadSample() {
    const day = 86400000;
    const convert = (rows, key) => Object.fromEntries(rows.map(({ days_ago, completed, ...row }) => {
      const when = new Date(Date.now() - days_ago * day).toISOString();
      return [row[key], { ...row, updated_at: when, completed_at: completed ? when : null }];
    }));
    const { demo } = this.course;
    this.data = { lessons: convert(demo.lessons, ID.lessons), milestones: convert(demo.milestones, ID.milestones) };
    disk.write(LOCAL_KEY, this.data);
  },
  clearBrowser() { disk.remove(LOCAL_KEY); if (!this.user) this.data = { lessons: {}, milestones: {} }; },
};
