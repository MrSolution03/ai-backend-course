// Runs Python inside this browser tab, in a worker. Nothing is sent to a server.
// The page stops a program that runs too long by terminating this worker.
import { loadPyodide } from "../vendor/pyodide/pyodide.mjs";

const vendor = new URL("../vendor/", import.meta.url);
const post = (type, data = {}) => self.postMessage({ type, ...data });
let fastapiReady = false;

const ready = (async () => {
  post("status", { text: "Loading Python (about 13 MB, once per visit or from your browser's cache)" });
  const python = await loadPyodide({ indexURL: new URL("pyodide/", vendor).href });
  const response = await fetch(new URL("harness.py", import.meta.url));
  if (!response.ok) throw new Error(`harness.py: ${response.status}`);
  python.FS.writeFile("harness.py", await response.text());
  python.runPython("import sys; sys.path.insert(0, '.'); import harness");
  return python;
})();

async function needFastapi(python) {
  if (fastapiReady) return;
  post("status", { text: "Loading FastAPI (about 2 MB)" });
  const response = await fetch(new URL("fastapi-packages.zip", vendor));
  if (!response.ok) throw new Error(`fastapi-packages.zip: ${response.status}`);
  python.unpackArchive(await response.arrayBuffer(), "zip", {
    extractDir: python.runPython("import site; site.getsitepackages()[0]"),
  });
  python.runPython(
    "import importlib; importlib.invalidate_caches(); harness.use_direct_calls_instead_of_threads(); import fastapi",
  );
  fastapiReady = true;
}

self.onmessage = async ({ data }) => {
  const { id, action, code, checks, kind } = data;
  try {
    const python = await ready;
    if (kind === "fastapi") await needFastapi(python);
    const decoder = { out: new TextDecoder(), err: new TextDecoder() };
    const stream = (name) => ({
      write(buffer) {
        post("output", { id, stream: name, text: decoder[name].decode(buffer, { stream: true }) });
        return buffer.length;
      },
    });
    python.setStdout(stream("out"));
    python.setStderr(stream("err"));
    post("started", { id });
    python.globals.set("_source", code);
    if (action === "check") {
      python.globals.set("_checks", checks);
      const json = await python.runPythonAsync(
        "import json; json.dumps(await harness.check(_source, _checks))",
      );
      post("done", { id, results: JSON.parse(json) });
    } else {
      const ok = await python.runPythonAsync(
        "import sys\n_ok = await harness.run(_source)\nsys.stdout.flush(); sys.stderr.flush()\n_ok",
      );
      post("done", { id, ok });
    }
  } catch (error) {
    post("failed", { id, text: String(error?.message ?? error) });
  }
};

ready.catch((error) => post("failed", { text: String(error?.message ?? error) }));
