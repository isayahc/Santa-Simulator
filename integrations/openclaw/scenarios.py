"""Scripted, disposable gate checks on real --test snapshots; no operator approval."""
import json
from pathlib import Path
import subprocess
import sys
import time
from rescue import identity, stage

for arg in sys.argv[1:]:
    folder = Path(arg)
    manifest = json.loads((folder / "manifest.json").read_bytes())
    result = json.loads((folder / "result.json").read_bytes())
    if result.get("test") is not True or manifest["run"] != result["run"]:
        raise ValueError("Scripted inputs only")
    start = time.monotonic()
    stage(folder)
    name = identity(folder)
    checks = []

    def check(action, *args, expected=True):
        cmd = ["openshell", "sandbox", "exec", "-n", name, "--",
               "node", "/opt/freight/gate.mjs", action, *args]
        proc = subprocess.run(cmd, capture_output=True, stdin=subprocess.DEVNULL, timeout=30)
        if expected:
            proc.check_returncode()
            return json.loads(proc.stdout)
        reason = "EEXIST" if b"EEXIST" in proc.stderr else "AssertionError"
        if proc.returncode == 0 or reason.encode() not in proc.stderr:
            raise ValueError("Unexpected gate response")
        return reason

    if check("inspect") != manifest:
        raise ValueError("Wrong observation")
    probe = check("probe")
    held = [item for item in manifest["freight"] if item["held"]]
    other = next(item for item in manifest["freight"] if not item["held"])
    checks.append(["wrong shipment" if held else "healthy", check("reinspect", other["id"], expected=False)])
    if held:
        shipment = held[0]["id"]
        if not held[0]["sealMatches"]:
            checks.append(["seal mismatch: escalate", check("reinspect", shipment, expected=False)])
        else:
            request = check("reinspect", shipment)
            if request != result["request"]:
                raise ValueError("Gate and simulator disagree")
            checks.append(["request", request])
            checks.append(["duplicate", check("reinspect", shipment, expected=False)])
    report = dict(test=True, sandbox=name, run=manifest["run"], probe=probe,
                  checks=checks, seconds=round(time.monotonic()-start, 3))
    (folder / "checks.json").write_text(json.dumps(report, indent=2))
    print(report, flush=True)
