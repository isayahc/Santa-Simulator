"""Stage a single offline workshop snapshot and import an approved request."""

import argparse
import json
import shutil
import subprocess
import tempfile
import hashlib
from pathlib import Path
from uuid import UUID

HERE = Path(__file__).resolve().parent


def identity(folder):
    run = json.loads((folder / "manifest.json").read_bytes())["run"]
    if str(UUID(run)) != run:
        raise ValueError("Invalid run")
    return "pf-" + UUID(run).hex[:16]


def stage(folder: Path) -> None:
    """Build only from disposable inputs, then launch an isolated gate."""
    name_tag = identity(folder)
    with tempfile.TemporaryDirectory() as temp:
        for name in ("Dockerfile", "gate.mjs"):
            shutil.copyfile(HERE / name, Path(temp) / name)
        shutil.copyfile(folder / "manifest.json", Path(temp) / "manifest.json")
        subprocess.run(["docker", "build", "-t", name_tag + ":local", temp], check=True)
    subprocess.run([
        "openshell", "sandbox", "create", "--name", name_tag, "--detach",
        "--from", name_tag + ":local", "--policy", str(HERE / "policy.yaml"),
        "--", "sleep", "infinity",
    ], check=True, stdin=subprocess.DEVNULL)
    policy = subprocess.check_output(["openshell", "policy", "get", "--full", name_tag],
                                     text=True, stdin=subprocess.DEVNULL)
    if not all(item in policy for item in ("Effective", "hard_requirement", "/opt/freight",
                                            "read_write:\n    - /requests\nlandlock:")):
        raise ValueError("Review effective sandbox policy before continuing")
    (folder / "effective.txt").write_text(policy)


def approve(folder: Path) -> None:
    """Import one matching reinspection after operator review, without overwriting."""
    raw = subprocess.check_output([
        "openshell", "sandbox", "exec", "-n", identity(folder), "--", "cat", "/requests/request.json"
    ], stdin=subprocess.DEVNULL)
    manifest = json.loads((folder / "manifest.json").read_bytes())
    held = [box for box in manifest["freight"] if box["held"]]
    if (len(held) != 1 or manifest["kits"] != 0 or held[0]["sealMatches"] is not True
            or held[0]["task"] != "Inspection hold" or json.loads(raw) != {
        "run": manifest["run"], "id": held[0]["id"], "action": "reinspect"
    }):
        raise ValueError("Request does not match this run and shipment")
    probe = json.loads((folder / "probe.json").read_bytes())
    digest = hashlib.sha256((folder / "manifest.json").read_bytes()).hexdigest()
    if probe != dict(run=manifest["run"], denied="EACCES", unchanged=True, sha256=digest):
        raise ValueError("Missing matching denial evidence")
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
