"""Prepare a fresh local-only OpenClaw profile. No gateway credentials in the workspace."""
from pathlib import Path
import json
import shutil
import sys

base = Path(__file__).resolve().parent
folder = Path(sys.argv[1]).resolve(strict=True)
profile = Path(sys.argv[2]).resolve()
profile.mkdir(mode=0o700)
workspace = profile / "workspace"
workspace.mkdir()
shutil.copytree(base / "tool", profile / "tool")
for path in (profile / "tool").rglob("*"):
    path.chmod(0o700 if path.is_dir() else 0o600)
(profile / "tool").chmod(0o700)
shutil.copytree(base / "skills", workspace / "skills")
skill = (workspace / "skills/freight-rescue/SKILL.md").read_text().split("---", 2)[2]
(workspace / "AGENTS.md").write_text("# freight-rescue\n" + skill)
(workspace / "SOUL.md").write_text("You are the freight operator. Always call the freight tool before "
    "responding. Follow freight-rescue in AGENTS.md. Never describe plans. Only report tool evidence.")
model = "qwen3:8b"
config = {
    "agents": {"defaults": {"workspace": str(workspace), "skipBootstrap": True,
                            "skills": ["freight-rescue"],
                            "model": {"primary": "ollama/" + model}, "thinkingDefault": "off"}},
    "memory": {"search": {"enabled": False}},
    "models": {"providers": {"ollama": {
        "baseUrl": "http://127.0.0.1:11434", "api": "ollama", "apiKey": "ollama-local",
        "models": [{"id": model, "name": model, "contextWindow": 16384, "maxTokens": 1024,
                    "reasoning":True}]
    }}},
    "tools": {"allow": ["freight"], "toolSearch": False},
    "plugins": {"allow": ["ollama", "polar-freight"],
                "load": {"paths": [str(profile / "tool")]},
                "slots": {"memory": "none"},
                "entries": {"polar-freight": {"enabled": True,
                                               "hooks":{"allowPromptModification":True,"allowConversationAccess":True},
                                               "config": {"folder": str(folder)}}}},
}
(profile / "openclaw.json").write_text(json.dumps(config, indent=2))
