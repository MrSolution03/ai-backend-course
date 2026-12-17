// Talks to the Python worker. One worker for the whole visit; it is replaced when stopped.
const LIMIT_SECONDS = 15;
let worker = null;
let current = null;
let number = 0;

function finish(result) {
  clearTimeout(current?.timer);
  const job = current;
  current = null;
  job?.resolve(result);
}

function startWorker() {
  worker = new Worker(new URL("../runtime/worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (!current) { if (data.type === "failed") worker = null; return; }
    if (data.type === "status") current.onStatus(data.text);
    if (data.id !== undefined && data.id !== current.id) return;
    if (data.type === "started") {
      current.onStatus("Running");
      current.timer = setTimeout(() => stop(`Stopped after ${LIMIT_SECONDS} seconds. Look for a loop that never ends.`), LIMIT_SECONDS * 1000);
    }
    if (data.type === "output") current.onOutput(data.stream, data.text);
    if (data.type === "done") finish(data);
    if (data.type === "failed") { worker?.terminate(); worker = null; finish({ error: data.text }); }
  };
  worker.onerror = (event) => {
    event.preventDefault();
    worker = null;
    finish({ error: event.message || "The Python worker could not start." });
  };
}

export function stop(reason = "Stopped.") {
  worker?.terminate();
  worker = null;
  finish({ stopped: reason });
}

export function runPython({ action, code, checks, kind, onStatus, onOutput }) {
  if (current) stop("Stopped, because another program was started.");
  if (!worker) startWorker();
  return new Promise((resolve) => {
    current = { id: ++number, resolve, onStatus, onOutput };
    onStatus("Preparing Python");
    worker.postMessage({ id: number, action, code, checks, kind });
  });
}
