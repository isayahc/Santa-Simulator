"""Stage a single offline workshop snapshot and import an approved request."""

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAME = "polar-rescue"


def stage(folder: Path) -> None:
    """Build only from disposable inputs, then launch an isolated gate."""
    with tempfile.TemporaryDirectory() as temp:
        for name in ("Dockerfile", "gate.mjs"):
            shutil.copyfile(HERE / name, Path(temp) / name)
        shutil.copyfile(folder / "manifest.json", Path(temp) / "manifest.json")
        subprocess.run(["docker", "build", "-t", NAME + ":local", temp], check=True)
    subprocess.run([
        "openshell", "sandbox", "create", "--name", NAME, "--detach",
        "--from", NAME + ":local", "--policy", str(HERE / "policy.yaml"),
        "--", "sleep", "infinity",
    ], check=True)


def approve(folder: Path) -> None:
    """Import one matching reinspection after operator review, without overwriting."""
    raw = subprocess.check_output([
        "openshell", "sandbox", "exec", "-n", NAME, "--", "cat", "/tmp/request.json"
    ])
    manifest = json.loads((folder / "manifest.json").read_bytes())
    held = [box for box in manifest["freight"] if box["held"]]
    if len(held) != 1 or json.loads(raw) != {
        "run": manifest["run"], "id": held[0]["id"], "action": "reinspect"
    }:
        raise ValueError("Request does not match this run and shipment")
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as temp:
        temp.write(raw)
    staged = Path(temp.name)
    try:
        (folder / "request.json").hardlink_to(staged)
    finally:
        staged.unlink()


def main() -> None:
    """Select an explicit operator action and run directory."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["stage", "approve"])
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    (stage if args.action == "stage" else approve)(args.folder)


if __name__ == "__main__":
    main()
