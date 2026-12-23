"""Collect only simulator fixtures, narrowly filtered sandbox logs and a disposable DAC control."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from rescue import identity, HERE

folder, root = map(Path, sys.argv[1:])
name = identity(folder)
for sub in ("openshell", "screenshots", "simulator", "policies", "traces"):
    (root / sub).mkdir(parents=True, exist_ok=True)


def capture(*cmd):
    return subprocess.check_output(cmd, text=True, stdin=subprocess.DEVNULL)


def save(sub, text):
    (root / sub).write_text(text)


for file, dest in [("manifest.json","simulator"), ("result.json","simulator"),
                   ("request.json","simulator"), ("tools.jsonl","traces"),
                   ("turns.jsonl","traces"), ("probe.json","openshell"),
                   ("report.txt","traces"), ("before.png","screenshots"),
                   ("review.png","screenshots"), ("after.png","screenshots")]:
    if (folder/file).is_file():
        shutil.copyfile(folder/file,root/dest/file)
info = capture("openshell","sandbox","get",name)
save("openshell/identity.txt", "\n".join(line for line in info.splitlines()
     if line.strip().startswith(("Id:", "Name:", "Phase:", "Main process instance:"))))
logs = capture("openshell","logs",name,"-n","1000")
save("openshell/enforcement.log", "\n".join(line for line in logs.splitlines()
     if any(word in line for word in ("Isolation boundary", "CONFIG:LOADED", "ExecSandbox (relay)",
                                       "Landlock", "EACCES")) and "token" not in line.lower()))
save("policies/effective.txt",capture("openshell","policy","get","--full",name))
shutil.copyfile(HERE/"policy.yaml",root/"policies/requested.yaml")
gate = ["node","/opt/freight/gate.mjs"]
execute = ["openshell","sandbox","exec","-n",name,"--"]
manifest = (folder/"manifest.json").read_bytes()
sha = hashlib.sha256(manifest).hexdigest()
if json.loads(capture(*execute,*gate,"inspect")) != json.loads(manifest):
    raise ValueError("Snapshot mismatch")
check = capture(*execute,"sha256sum","/opt/freight/manifest.json").split()[0]
if sha != check:
    raise ValueError("Manifest changed")
image = capture("docker","image","inspect","--format","{{.Id}}",name+":local").strip()
# The control writes only inside an ephemeral container's copy-on-write layer.
control = capture("docker","run","--rm","--network=none","--cap-drop=ALL","--user","1000:1000",
    image,"node","-e","""
    const fs=require('fs'),p='/opt/freight/manifest.json',hash=()=>
        require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    const before=hash(),mode=fs.statSync(p).mode&511;
    fs.writeFileSync(p,'{"kits":999}');
    console.log(JSON.stringify({before,after:hash(),mode,uid:process.getuid()}));
    """)
result = json.loads(control)
if result["before"] != sha or result["after"] == sha or result["mode"] != 0o666:
    raise ValueError("Inconclusive control")
save("openshell/control.json", json.dumps(dict(image=image, sandbox=name, protected=check,
     uid=capture(*execute,"id","-u").strip(), isolatedDockerControl=result),indent=2))
