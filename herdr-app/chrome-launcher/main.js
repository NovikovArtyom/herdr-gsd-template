import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, exec, props, theme, window } from "herdr";
import { ubuntu, windows } from "./commands.js";

// Listing running distributions avoids starting WSL just to paint a status dot.
async function isRunning(distro) {
  const list = await exec("wsl.exe", ["--list", "--running", "--quiet"], { timeout: 5000 });
  if (list.code !== 0) throw new Error(list.stderr || "Ошибка списка WSL");
  return list.stdout.replace(/\0/g, "").split(/\r?\n/).some(name =>
    name.trim().toLowerCase() === distro.toLowerCase());
}

async function chrome(distro, action, ...args) {
  const result = await exec("wsl.exe", [
    "--distribution", distro, "--cd", "~", "--exec", "python3", "-c", ubuntu, action, distro, ...args
  ], { timeout: action === "launch" ? 45000 : 5000 });
  if (result.code !== 0) throw new Error(result.stderr.trim() || "Нет ответа от Chrome в Ubuntu");
  return result.stdout.trim();
}

function activate(hash) {
  if (!/^[a-f0-9]{64},[a-f0-9]{64}$/.test(hash)) throw new Error("Не удалось определить окно Chrome");
  return exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$expected='" + hash + "' -split ','; " + windows], { timeout: 8000 });
}

export default class ChromeLauncher extends View {
  init(_props, cx) {
    this.busy = false;
    this.running = null;
    this.error = "";
    this.version = 0;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(5000, cx => {
      if (window()?.visible) this.refresh(cx);
    });
  }

  refresh(cx) {
    if (this.busy || this.polling) return;
    const distro = props()?.distro;
    if (!distro) return;
    const version = this.version;
    this.polling = true;
    cx.spawn(async cx => {
      let running = null;
      try {
        running = await isRunning(distro) && (await chrome(distro, "status")) === "1";
      } catch (_) {
        // A disconnected display is distinct from a closed browser.
      } finally {
        this.polling = false;
        if (version === this.version && running !== this.running) {
          this.running = running;
          cx.notify();
        }
      }
    });
  }

  launch(cx) {
    if (this.busy) return;
    const distro = props()?.distro;
    this.version++;
    this.busy = true;
    this.error = "";
    cx.notify();
    cx.spawn(async cx => {
      let outcome = "error";
      try {
        if (!distro) throw new Error("Укажите distro в настройках кнопки");
        const hash = await chrome(distro, "launch");
        this.running = true;
        let result = await activate(hash);
        // A restored tab may change its title while Windows attaches the window.
        if (result.code === 3) {
          const current = await chrome(distro, "digest");
          if (current && current !== hash) result = await activate(current);
        }
        outcome = String(result.code);
        if (result.code === 2) throw new Error("Windows не передала фокус Chrome");
        if (result.code === 3) throw new Error("Окно Chrome есть в Ubuntu, но не найдено в Windows");
        if (result.code !== 0) throw new Error(result.stderr.trim() || "Ошибка активации Chrome");
      } catch (error) {
        this.error = String(error.message || error);
      } finally {
        this.busy = false;
        cx.notify();
        try { if (distro) await chrome(distro, "result", outcome); } catch (_) { /* WSL may be offline. */ }
      }
    });
  }

  render() {
    const t = theme();
    const state = this.running == null ? "Состояние неизвестно" :
      this.running ? "Окно открыто · вывести на передний план" : "Открыть Chrome в Ubuntu";
    return h_flex().size_full().px(10).py(4).child(
      div().id("launch-chrome").size_full().rounded(6).px(10)
        .flex().items_center().text_size(12)
        .text_color(this.error ? t.blocked : t.foreground)
        .hover(s => s.bg(t.raised))
        .tooltip(this.error || state)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_event, cx) => this.launch(cx))
        .child(div().mr(6).text_color(this.busy ? t.working : this.running ? t.done : t.dim)
          .child(this.running == null ? "?" : this.running ? "●" : "○"))
        .child(this.busy ? "Открываю Chrome…" : this.error ? "Chrome: ошибка · повторить" : "Chrome · Ubuntu")
    );
  }
}
