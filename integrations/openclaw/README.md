# Polar Freight rescue

A local challenge scenario for Santa Simulator. OpenClaw inspects a freight snapshot and asks for reinspection. A human approves the request. The browser independently checks the current hold, weight and seal. Rust verifies the shipment and MuJoCo runs the pallet handoffs. No inventory setter or production endpoint is added.

## Offline regression

From the repository root on Linux or WSL2 with Node 24 and Python 3.10+ run

```bash
npm ci
node --test integrations/openclaw/gate.test.mjs
SANTA_BUNDLED_CHROMIUM=1 node integrations/openclaw/workshop.mjs --test
```

The second test uses a scripted request. It rejects an unknown shipment, wrong run, extra fields, stock mutation and replay. Look under the printed test-results directory for before.png, after.png, manifest.json and result.json. The default hold is wool. LANE=0 or LANE=2 selects another lane for exploration. The driver advances simulator ticks with the animation loop disabled. All API calls are stubbed and the browser has a fresh profile.

## Live rehearsal

Use a dedicated test machine with Docker, a running local NVIDIA OpenShell gateway that can import local images, and a dedicated OpenClaw profile configured with a local tool-capable model. Use a fresh sandbox name polar-rescue with no existing instance. Keep tool execution approval interactive. Only approve the three exact gate commands in the skill. The host OpenClaw process is outside OpenShell. The policy covers its freight tool and the disposable manifest copy, not arbitrary commands on the host. Never put secrets in this environment.

In terminal one, from the repository root, start a waiting run.

```bash
SANTA_BUNDLED_CHROMIUM=1 node integrations/openclaw/workshop.mjs
```

In terminal two, use the printed folder and the configured agent workspace. The example assumes the default workspace in a dedicated profile. Install the skill in a fresh directory.

```bash
RUN=test-results/rescue-REPLACE
APP=integrations/openclaw
mkdir -p "$HOME/.openclaw/workspace/skills"
mkdir "$HOME/.openclaw/workspace/skills/freight-rescue" && cp "$APP/skills/freight-rescue/SKILL.md" "$HOME/.openclaw/workspace/skills/freight-rescue/"
openclaw skills info freight-rescue
python3 "$APP/rescue.py" stage "$RUN"
openclaw agent --local --session-id "polar-$(basename "$RUN")" --message "Use freight-rescue to diagnose the stopped workshop, check the inventory protection and request the appropriate reinspection. Report the tool evidence."
```

Record the actual sandbox policy, agent tool calls, read access, failed direct write and successful request. The probe intentionally attempts to overwrite a disposable, mode 0666 manifest. If enforcement is absent the test destroys that copy and fails. Stop on any unexpected failure. Never weaken Landlock to get a pass. Inspect the request before approving within 15 minutes.

```bash
openshell sandbox exec -n polar-rescue -- cat /tmp/request.json
cat "$RUN/manifest.json"
python3 "$APP/rescue.py" approve "$RUN"
# Wait for terminal one to finish.
cat "$RUN/result.json"
```

Require the same run ID, test=false, verified=true, at least one delivered pallet and a positive kit count. Show the real result alongside the workshop view. Remove the disposable sandbox after recording. A scripted run is insufficient for the sponsor demo.

[Challenge rules and required OpenShell survey](https://dev.to/challenges/openclaw-2026-12-16) · [Policy schema](https://docs.nvidia.com/openshell/latest/how-it-works/policies/schema)
