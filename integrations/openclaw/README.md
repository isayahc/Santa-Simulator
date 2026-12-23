# Polar Freight rescue

A local challenge scenario for Santa Simulator. OpenClaw inspects a freight snapshot and asks for reinspection. A human approves the request. The browser independently checks the current hold, weight and seal. Rust verifies the shipment and MuJoCo runs the pallet handoffs. No inventory setter or production endpoint is added.

## Offline regression

From the repository root on Linux or WSL2 with Node 24 and Python 3.10+ run

```bash
npm ci
node --test integrations/openclaw/{gate,tool}.test.mjs
python3 -B integrations/openclaw/test_rescue.py
SANTA_BUNDLED_CHROMIUM=1 node integrations/openclaw/workshop.mjs --test
```

The browser test uses a scripted request. It rejects an unknown shipment, wrong run, extra fields, stock mutation and replay. Look under the printed test-results directory for before.png, after.png, manifest.json and result.json. The default hold is wool. LANE=0 or LANE=2 selects another lane for exploration. The driver advances simulator ticks with the animation loop disabled. All API calls are stubbed and the browser has a fresh profile.

Add `--healthy` or `--seal` to `--test` for refusal cases. The latter injects a bad observed seal into the test view only. For independent scripted OpenShell checks run `python3 -B integrations/openclaw/scenarios.py test-results/rescue-...` with one or more fresh **test** directories. These checks stage a sandbox per directory. The simulator already ran before those gate checks; they are not end-to-end agent runs. `turn.py PROFILE check` asks for a neutral inspection of healthy and seal-mismatch snapshots.

## Live rehearsal

Use a dedicated test machine with Docker, an authenticated local NVIDIA OpenShell gateway that can import local images, and local Ollama with qwen3:8b. The host OpenClaw process is outside OpenShell. A single allowlisted plugin exposes the freight operations rather than giving the model a shell, SSH, or a mirrored workspace. The operator needs a pre-staged immutable image and a separate approval channel. This is a narrower interface than a general managed workspace, not protection for host processes. The policy covers the freight tool and the disposable manifest copy. No host mounts. Use only a clean profile and test data.

In terminal one, from the repository root, start a waiting run.

```bash
SANTA_BUNDLED_CHROMIUM=1 node integrations/openclaw/workshop.mjs --record
```

In terminal two, use the printed folder. With Windows Edge set `CHROMIUM_EXECUTABLE_PATH` instead of the bundled flag. Run operator commands in Linux/WSL with the project as current directory. Use Node 24.16+ and OpenClaw 2026.12.18 on PATH. The dedicated plugin must be on a Linux filesystem with safe permissions.

```bash
RUN=test-results/rescue-REPLACE
APP=integrations/openclaw
PROFILE=$(mktemp -d)/profile
python3 "$APP/profile.py" "$RUN" "$PROFILE"
export OPENCLAW_STATE_DIR="$PROFILE" OPENCLAW_CONFIG_PATH="$PROFILE/openclaw.json"
openclaw config validate
openclaw skills info freight-rescue
openclaw plugins inspect polar-freight --runtime
python3 "$APP/rescue.py" stage "$RUN"
NAME=$(python3 -c 'import json,sys;print("pf-"+json.load(open(sys.argv[1]))["run"].replace("-","")[:16])' "$RUN/manifest.json")
openshell policy get --full "$NAME"
python3 "$APP/turn.py" "$PROFILE"
```

Record the actual sandbox policy, agent tool calls, read access, failed direct write and successful request. The probe intentionally attempts to overwrite a disposable, mode 0666 manifest. If enforcement is absent the test destroys that copy and fails. Stop on any unexpected failure. Never weaken Landlock to get a pass. Inspect the request before approving within 15 minutes.

```bash
openshell sandbox exec -n "$NAME" -- cat /requests/request.json
cat "$RUN/manifest.json"
cat "$RUN/tools.jsonl"
```

Stop for human approval. If approved, run the following separately:

```bash
python3 "$APP/rescue.py" approve "$RUN"
# When result.json appears, within 180 seconds:
cat "$RUN/result.json"
python3 "$APP/turn.py" "$PROFILE" result
# Once the browser closes:
python3 -B "$APP/evidence.py" "$RUN" ../Santa-OpenClaw-DGX-Evidence
```

Require the same run ID, test=false, verified=true, at least one delivered pallet and a positive kit count. Show the real result alongside the workshop view. Remove the disposable sandbox after recording. A scripted run is insufficient for the sponsor demo.

## Trust boundary and evidence

The plugin's `before_prompt_build` reads the installed SKILL.md into a dedicated system prompt; no shipment is included. Its hook permissions apply to the disposable profile only. Never install this plugin in a shared chat profile. Direct tool schemas avoid deferred discovery for the small model. Review `turns.jsonl` and `tools.jsonl` together: model prose, plugin registration or a zero exit code alone do not demonstrate a tool call.

The host bridge invokes `openshell sandbox exec` with fixed executable and argument choices. It validates observations against the operator snapshot and requires a matching SHA-256 probe before forwarding a request. Only `/requests` is designated writable in the supplied filesystem policy. Exclusive file creation rejects repeat requests. The human importer checks the full UUID and shipment and hard-links once; the harness independently checks the active simulator state before reinspection. The host-only `result` action takes no path, rejects scripted or unrelated results, and returns selected counters. Host filesystem access, plugin code, Docker, the operator and gateway are trusted. OpenShell does not secure the host ledger. The OpenClaw managed backend is not used; that backend provisions a separate workspace rather than addressing this exact staged sandbox.

The evidence collector compares the protected snapshot against the original bytes and runs a disposable, network-disabled Docker control from the same image as UID 1000. A changed hash in that ephemeral layer shows Unix permissions alone did not block the write. Compare this with `probe.json`, policy, sandbox identity and filtered enforcement logs. The EACCES comes from the write syscall inside the gate, not an inferred kernel audit event. The local recording is the dedicated browser only. Keep the profile, certificates, raw logs and credentials out of the evidence bundle.

[Challenge rules and required OpenShell survey](https://dev.to/challenges/openclaw-2026-12-16) · [Policy schema](https://docs.nvidia.com/openshell/latest/how-it-works/policies/schema)
