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
                          for file in ("main.js", "mod.json")} | {"chrome-launcher/commands.js"})

    def test_conflict_before_writes(self):
        local = self.home / "mods/chrome-launcher/main.js"
        local.parent.mkdir(parents=True)
        local.write_text("local")
        self.assertNotEqual(subprocess.run(self.cmd, capture_output=True).returncode, 0)
        self.assertEqual(local.read_text(), "local")
        self.assertFalse((self.home / "mods/wsl-launcher").exists())
        self.assertFalse((self.layouts / "wsl-buttons.json").exists())

    def test_without_ssh(self):
        subprocess.run(self.cmd, check=True, capture_output=True)
        rows = json.loads((self.layouts / "wsl-buttons.json").read_text())["children"]
        for row in rows[1:3]:
            self.assertEqual(row["content"]["props"], {"distro": "Ubuntu Test"})

    def test_helper_conflict_before_writes(self):
        local = self.home / "mods/chrome-launcher/commands.js"
        local.parent.mkdir(parents=True)
        local.write_text("local")
        self.assertNotEqual(subprocess.run(self.cmd, capture_output=True).returncode, 0)
        self.assertEqual(local.read_text(), "local")
        self.assertFalse((self.home / "mods/wsl-launcher").exists())

    def test_chrome_window_filter_and_reuse(self):
        import hashlib
        import os
        source = Path(__file__).resolve().parents[1] / "herdr-app/chrome-launcher/commands.js"
        script = source.read_text().split("String.raw`", 1)[1].split("`;", 1)[0]
        env = dict(os.environ, HOME=str(self.home), PATH=str(self.home))
        tree = self.home / "xwininfo"
        prop = self.home / "xprop"
        tree.write_text("""#!/bin/sh
echo '  0x1 "Hidden": ("google-chrome" "Google-chrome")  200x200+0+0'
echo '  0x2 "Test": ("google-chrome (test)" "Google-chrome")  800x600+0+0'
""")
        prop.write_text("""#!/bin/sh
if [ "$2" = 0x1 ]; then echo 'WM_STATE: not found.'
else echo 'WM_STATE(WM_STATE):'; fi
""")
        tree.chmod(0o755)
        prop.chmod(0o755)

        def run(action):
            return subprocess.check_output([sys.executable, "-c", script, action, "Ubuntu Test"],
                                           env=env, text=True).strip()

        self.assertEqual(run("status"), "0")
        with tree.open("a") as f:
            f.write("""echo '  0x3 "Example": ("google-chrome" "Google-chrome")  800x600+0+0'\n""")
        self.assertEqual(run("status"), "1")
        expected = ",".join(hashlib.sha256(t.encode()).hexdigest()
                            for t in ("Example", "Example (Ubuntu Test)"))
        self.assertEqual(run("launch"), expected)
        log = (self.home / ".local/state/herdr-chrome/launcher.log").read_text()
        self.assertNotIn("Example", log)
        self.assertNotIn("start pid", log)
