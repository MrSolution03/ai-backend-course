"""Downloads what the browser exercises and the page fonts need into web/vendor/ (about 16 MB).

Your own site then serves everything, so learners' browsers contact no other host. Every file is
compared with a checksum written down here, so a changed download is refused.
"""

import base64
import hashlib
import io
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "vendor"
NPM = "https://registry.npmjs.org/"
FONT = "@fontsource-variable/atkinson-hyperlegible"

PACKAGES = {
    "pyodide/-/pyodide-314.0.8.tgz": (
        "74Wq1kXOC+CCEzAfxuRAO701nAcCMLjf8NrwvWpu8S41dVMXwXmLQ05dYB+F4e46AdnGo0oq7YHSVUpHsoarLQ==",
        {
            f"package/{name}": f"pyodide/{name}"
            for name in (
                "pyodide.mjs",
                "pyodide.asm.mjs",
                "pyodide.asm.wasm",
                "python_stdlib.zip",
                "pyodide-lock.json",
            )
        },
    ),
    f"{FONT}-next/-/atkinson-hyperlegible-next-5.3.1.tgz": (
        "5WrRLGrLfPmNgLWayN2e5PF7VUk6UE9D1FhQ0QVWZJ4vvCyet5+4n0egqBYTtituEr6JGl/L3DUk2Rd11sl3uA==",
        {
            "package/files/atkinson-hyperlegible-next-latin-wght-normal.woff2": "fonts/next.woff2",
            "package/LICENSE": "fonts/LICENSE.txt",
        },
    ),
    f"{FONT}-mono/-/atkinson-hyperlegible-mono-5.3.1.tgz": (
        "IH4JIbT3nCSfE59JmTNwR4WEixnvHmPDAWSO3v9hnamV4dn96418CjW1Y9YpaoqOH+TWZvbxxkaFflgfNlncCQ==",
        {"package/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2": "fonts/mono.woff2"},
    ),
}


def fetch(path: str, expected: str) -> bytes:
    with urllib.request.urlopen(NPM + path, timeout=120) as response:  # noqa: S310 - fixed https host
        data = response.read()
    if base64.b64encode(hashlib.sha512(data).digest()).decode() != expected:
        raise SystemExit(f"Refused: {path} does not match its checksum.")
    return data


def fastapi_packages(work: Path) -> None:
    """FastAPI and what it needs, for Python 3.14 in the browser, joined into one file."""
    subprocess.run(
        [
            sys.executable, "-m", "pip", "download", "--quiet", "--no-deps", "--dest", work,
            "--require-hashes", "-r", ROOT / "scripts" / "browser-requirements.lock",
            "--only-binary=:all:", "--python-version", "3.14", "--implementation", "cp",
            "--abi", "cp314", "--abi", "none",
            "--platform", "pyemscripten_2026_0_wasm32", "--platform", "any",
        ],
        check=True,
    )  # fmt: skip
    with zipfile.ZipFile(OUT / "fastapi-packages.zip", "w", zipfile.ZIP_DEFLATED) as target:
        for wheel in sorted(work.glob("*.whl")):
            with zipfile.ZipFile(wheel) as source:
                for item in source.infolist():
                    if not item.is_dir():
                        target.writestr(item.filename, source.read(item))


def main() -> None:
    shutil.rmtree(OUT, ignore_errors=True)
    for path, (checksum, files) in PACKAGES.items():
        with tarfile.open(fileobj=io.BytesIO(fetch(path, checksum))) as archive:
            for name, target in files.items():
                destination = OUT / target
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(archive.extractfile(name).read())
    with tempfile.TemporaryDirectory() as work:
        fastapi_packages(Path(work))
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"Ready: {size / 1_000_000:.0f} MB in {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
