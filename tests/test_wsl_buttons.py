import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class Buttons(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.layouts = self.home / "layouts"
        self.layouts.mkdir()
        self.main = self.layouts / "main.json"
        self.main.write_text(json.dumps({"id": "sidebar", "type": "column",
                                         "children": [{"id": "spaces"}, {"id": "sidebar-footer"}]}))
        script = Path(__file__).resolve().parents[1] / "scripts/install-wsl-buttons.py"
        self.cmd = [sys.executable, str(script), "--home", tmp.name, "--distro", "Ubuntu Test"]

    def test_install(self):
        before = self.main.read_bytes()
        for _ in range(2):
            subprocess.run(self.cmd + ["--machine", "guest"], check=True, capture_output=True)
        self.assertEqual(self.main.read_bytes(), before)
        rows = json.loads((self.layouts / "wsl-buttons.json").read_text())["children"]
        self.assertEqual([r["id"] for r in rows], ["spaces", "wsl-launcher", "chrome-launcher", "sidebar-footer"])
        self.assertEqual(rows[1]["content"]["props"], {"distro": "Ubuntu Test", "machine": "guest"})
        self.assertEqual(rows[2]["content"]["props"], {"distro": "Ubuntu Test"})
        self.assertEqual({p.relative_to(self.home / "mods").as_posix()
                          for p in (self.home / "mods").rglob("*") if p.is_file()},
                         {f"{mod}/{file}" for mod in ("chrome-launcher", "wsl-launcher")
                          for file in ("main.js", "mod.json")})

    def test_conflict_before_writes(self):
        local = self.home / "mods/chrome-launcher/main.js"
        local.parent.mkdir(parents=True)
        local.write_text("local")
        self.assertNotEqual(subprocess.run(self.cmd, capture_output=True).returncode, 0)
        self.assertEqual(local.read_text(), "local")
        self.assertFalse((self.home / "mods/wsl-launcher").exists())
        self.assertFalse((self.layouts / "wsl-buttons.json").exists())
