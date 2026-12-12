#!/usr/bin/env python3
"""Add only the Ubuntu and Chrome buttons to a copy of Herdr's main layout."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--home", type=Path, required=True, help="Windows Herdr App config directory")
parser.add_argument("--distro", required=True, help="exact name from wsl.exe --list --quiet")
parser.add_argument("--machine", help="existing Herdr SSH machine for this distro")
args = parser.parse_args()
if not args.distro.strip() or (args.machine is not None and not args.machine.strip()):
    parser.error("empty distro or machine")

layouts = args.home / "layouts"
source = layouts / "main.json"
target = layouts / "wsl-buttons.json"
if not source.is_file():
    parser.error(f"Start Herdr once first. Missing {source}")
layout = json.loads(source.read_text(encoding="utf-8-sig"))
names = ("wsl-launcher", "chrome-launcher")


def nodes(node):
    yield node
    for child in node.get("children", []):
        yield from nodes(child)


if any(n.get("id") in names or n.get("content", {}).get("mod") in names for n in nodes(layout)):
    parser.error("main already contains a launcher")
sidebars = [n for n in nodes(layout) if n.get("id") == "sidebar" and n.get("type") == "column"]
if len(sidebars) != 1:
    parser.error("expected one sidebar column in main.json")
children = sidebars[0].get("children", [])
index = next((i for i, n in enumerate(children) if n.get("id") == "sidebar-footer"), None)
if index is None:
    parser.error("missing sidebar-footer in main.json")

files = {}
mods = Path(__file__).resolve().parents[1] / "herdr-app"
for offset, name in enumerate(names):
    props = {"distro": args.distro}
    if name == "wsl-launcher" and args.machine:
        props["machine"] = args.machine
    children.insert(index + offset, {
        "id": name, "type": "block", "size": {"px": 38},
        "content": {"mod": name, "props": props},
    })
    assets = ["mod.json", "main.js"]
    if name == "chrome-launcher":
        assets.append("commands.js")
    for file in assets:
        files[args.home / "mods" / name / file] = (mods / name / file).read_bytes()

layout["name"] = "WSL Buttons"
files[target] = (json.dumps(layout, ensure_ascii=False, indent=2) + "\n").encode()
for path, data in files.items():
    if path.exists() and (not path.is_file() or path.read_bytes() != data):
        parser.error(f"Local file differs, refusing to overwrite: {path}")
for path, data in files.items():
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as output:
            output.write(data)
        print("Created", path)
print("Check both mods, then select WSL Buttons in Herdr.")
