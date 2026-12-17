"""Builds a copy of the course that needs no server code, for GitHub Pages or any web host.

Progress is then kept in each visitor's browser only. Usage: python scripts/build_static.py [folder]
"""

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.content import bundle_json, load_course  # noqa: E402

out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist-static"
if not (ROOT / "web" / "vendor").exists():
    raise SystemExit("Run scripts/fetch_runtime.py first, so that the exercises have their Python.")
if out.exists():
    if not (out / "content.json").exists() and any(out.iterdir()):
        raise SystemExit(f"{out} exists and is not an earlier build. Nothing was changed.")
    shutil.rmtree(out)
shutil.copytree(ROOT / "web", out, ignore=shutil.ignore_patterns("__pycache__"))
(out / "content.json").write_bytes(bundle_json(load_course(ROOT / "content"))[0])
page = out / "index.html"
html = page.read_text("utf-8")
marker = '<meta charset="utf-8">'
assert marker in html
page.write_text(
    html.replace(marker, marker + '\n<meta name="course-mode" content="static">'), "utf-8"
)
(out / ".nojekyll").touch()
print(f"Static site written to {out}")
