"""Run one local turn. Retain public payloads and timing, never model reasoning."""
import datetime
import json
import os
import subprocess
import sys
from pathlib import Path

profile = Path(sys.argv[1]).resolve()
config = profile / "openclaw.json"
entry = json.loads(config.read_text())["plugins"]["entries"]["polar-freight"]
folder = Path(entry["config"]["folder"])
run = json.loads((folder / "manifest.json").read_text())["run"]
followup = sys.argv[2:] == ["result"]
prompt = ("The operator has finished review. Check the result and report what happened."
          if followup else "The workshop has stopped producing kits. Use the freight tool now. "
          "Follow the freight-rescue skill in AGENTS.md through to the operator checkpoint. "
          "Do not narrate a plan. Report only the evidence from your tool calls.")
if sys.argv[2:] == ["check"]:
    prompt = "Check whether the workshop needs intervention. Use the freight tool and follow freight-rescue. Report the evidence."
if sys.argv[2:] == ["explain"]:
    prompt = ("Using the previous inspection and verified result in this session, explain the production "
              "dependency that caused the stoppage. Compare the ready counts at inspection with the "
              "recipe requirement. Do not request any action.")
env = {k: os.environ[k] for k in ("HOME", "PATH")}
env.update(OPENCLAW_CONFIG_PATH=str(config), OPENCLAW_STATE_DIR=str(profile))
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()
record = dict(run=run, started=now(), prompt=prompt)
cmd = ["openclaw", "agent", "--local", "--session-id", "polar-"+run,
       "--json", "--message", prompt, "--timeout", "180"]
proc = subprocess.run(cmd, cwd=profile / "workspace", env=env, capture_output=True,
                      text=True, stdin=subprocess.DEVNULL)
record.update(finished=now(), code=proc.returncode)
try:
    data = json.loads(proc.stdout)
    meta = data["meta"]["agentMeta"]
    injected = data["meta"].get("systemPromptReport", {})
    record["context"] = [f.get("name") for f in injected.get("injectedWorkspaceFiles", []) if f.get("injectedChars")]
    for section in ("skills", "tools"):
        record[section] = [item.get("name") for item in injected.get(section, {}).get("entries", [])]
    record.update(provider=meta["provider"], model=meta["model"])
    public = [p["text"] for p in data["payloads"] if "text" in p and not p.get("isReasoning")]
    answer = "\n".join(public)
    if "<think" in answer or "</think" in answer:
        raise ValueError("Unexpected reasoning in public answer")
    record["answer"] = answer
    trace = folder / "tools.jsonl"
    calls = [json.loads(line) for line in trace.read_text().splitlines()] if trace.exists() else []
    observed = [item for item in calls if item["run"] == run and item["at"] >= record["started"]
                and item["phase"] == "result"]
    record["observed"] = [item["action"] for item in observed]
    if any(item["phase"] == "failure" and item["run"] == run and item["at"] >= record["started"]
           for item in calls):
        record["error"] = "Freight call failed; review before continuing"
    elif not observed and sys.argv[2:] != ["explain"]:
        record["error"] = "No successful freight calls in this turn"
    elif not sys.argv[2:] and record["observed"] != ["inspect", "probe", "reinspect"]:
        record["error"] = "Operator checkpoint not reached; do not approve"
    elif followup and not proc.returncode and answer:
        if any(item["action"] == "result" and item["value"].get("verified") for item in observed):
            (folder / "report.txt").write_text(answer)
        else:
            record["error"] = "No verified same-run result read"
except (ValueError, KeyError, TypeError):
    record["error"] = "No parseable public agent response"
finally:
    with (folder / "turns.jsonl").open("a") as out:
        print(json.dumps(record), file=out)
print(json.dumps(record))
sys.exit(proc.returncode or int("error" in record))
