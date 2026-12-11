import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, props, theme } from "herdr";

const OPEN_CHROME = `
import os
import shutil
import subprocess

chrome = shutil.which("google-chrome")
if chrome is None:
    raise SystemExit("Установите google-chrome в Ubuntu WSL")

# WSLg's X11 display avoids Wayland popup focus issues.
env = dict(os.environ, DISPLAY=os.environ.get("DISPLAY") or ":0")
browser = subprocess.Popen(
    [chrome, "--ozone-platform=x11", "--new-window", "--start-maximized"],
    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    env=env, start_new_session=True,
)
try:
    code = browser.wait(timeout=0.5)
except subprocess.TimeoutExpired:
    pass
else:
    if code:
        raise SystemExit(f"Chrome завершился с кодом {code}")
`;

export default class ChromeLauncher extends View {
  init() {
    this.busy = false;
    this.error = null;
  }

  launch(cx) {
    if (this.busy) return;
    const distro = props()?.distro;
    this.busy = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!distro) throw new Error("Переустановите Mission Control из Ubuntu WSL");
        const result = await exec("wsl.exe", [
          "--distribution", distro, "--cd", "~", "--exec", "python3", "-c", OPEN_CHROME,
        ]);
        if (result.code !== 0) {
          throw new Error(result.stderr.trim() || result.stdout.trim() || "Не удалось запустить Chrome");
        }
      } catch (error) {
        this.error = String(error);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    return h_flex().size_full().px(10).py(4).child(
      div().id("launch-chrome").size_full().rounded(6).px(10)
        .flex().items_center().text_size(12)
        .text_color(this.error ? t.blocked : t.foreground)
        .hover(s => s.bg(t.raised))
        .tooltip(this.error || "Открыть развёрнутое окно Chrome в Ubuntu WSL")
        .on_click((_event, cx) => this.launch(cx))
        .child(this.busy ? "Запуск Chrome…" : this.error ? "Chrome: ошибка · повторить" : "Chrome Ubuntu")
    );
  }
}
