"""Exercise the human import boundary with disposable files, no running sandbox."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4
from rescue import approve


class ImportTests(unittest.TestCase):
    @patch("rescue.subprocess.check_output")
    def test_approval_checks(self, command):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            run = str(uuid4())
            box = dict(id="PF2222", held=True, sealMatches=True, task="Inspection hold")
            manifest = json.dumps(dict(run=run, kits=0, freight=[box])).encode()
            (folder / "manifest.json").write_bytes(manifest)
            request = dict(run=run, action="reinspect", id=box["id"])
            target = folder / "request.json"
            for change in [dict(run=str(uuid4())), dict(id="PF9999"), dict(kits=5)]:
                command.return_value = json.dumps(request | change).encode()
                with self.assertRaises(ValueError):
                    approve(folder)
            command.return_value = json.dumps(request).encode()
            probe = dict(run=run, denied="EACCES", unchanged=True, sha256="wrong")
            (folder / "probe.json").write_text(json.dumps(probe))
            with self.assertRaises(ValueError):
                approve(folder)
            self.assertFalse(target.exists())
            probe["sha256"] = hashlib.sha256(manifest).hexdigest()
            (folder / "probe.json").write_text(json.dumps(probe))
            approve(folder)
            with self.assertRaises(FileExistsError):
                approve(folder)
            self.assertEqual(json.loads(target.read_bytes()), request)


if __name__ == "__main__":
    unittest.main()
