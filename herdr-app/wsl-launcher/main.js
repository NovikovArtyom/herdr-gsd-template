import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, hc, machines, props, theme } from "herdr";

const ready = machine => !!machine && machines().some(m => m.name === machine && m.layout === "ready");

// Keep the Windows WSL client attached while systemd starts SSH.
const waitForSSH = `
for i in $(seq 1 30); do
  systemctl is-active --quiet ssh.socket ssh.service && exit 0
  sleep 1
done
echo "Ubuntu запущена, но SSH не готов" >&2
exit 1`;

export default class WslLauncher extends View {
  init() {
    this.stage = "";
    this.error = "";
  }

  launch(cx) {
    const { distro, machine } = props() || {};
    if (this.stage || ready(machine)) return;
    this.stage = "Запуск Ubuntu…";
    this.error = "";
    cx.notify();
    cx.spawn(async cx => {
      try {
        // No "on" option here. This must run locally even when the space is offline.
        if (!distro) throw new Error("Укажите distro в настройках кнопки");
        const args = ["--distribution", distro, "--cd", "~", "--exec"];
        if (!machine) {
          // Without a Herdr SSH connection keep WSL alive for five minutes.
          const probe = await exec("wsl.exe", [...args, "/bin/true"], { timeout: 60000 });
          if (probe.code !== 0) throw new Error(probe.stderr || probe.stdout || "Ошибка запуска Ubuntu");
          this.holding = true;
          this.stage = "Ubuntu · запущена (5 мин)";
          cx.notify();
          const hold = await exec("wsl.exe", [...args, "/bin/sleep", "300"], { timeout: 310000 });
          if (hold.code !== 0) throw new Error(hold.stderr || hold.stdout || "WSL остановлена");
          return;
        }
        const start = await exec("wsl.exe", [...args, "/bin/sh", "-c", waitForSSH], { timeout: 60000 });
        if (start.code !== 0) throw new Error(start.stderr || start.stdout || "Не удалось запустить " + distro);
        this.stage = "Подключение к Ubuntu…";
        cx.notify();
        for (let i = 0; i < 8 && !ready(machine); i++) await cx.sleep(250);
        if (!ready(machine)) {
          const login = await hc(["machine", "login", machine, "--json"]);
          for (let i = 0; i < 40 && !ready(machine); i++) await cx.sleep(250);
          if (!ready(machine)) throw new Error("Ubuntu запущена. Нет связи с " + machine + ". " +
            (login.code ? login.stderr || login.stdout : "Повторите подключение."));
        }
      } catch (error) {
        this.error = String(error.message || error);
      } finally {
        this.holding = false;
        this.stage = "";
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const { distro, machine } = props() || {};
    const online = machine ? ready(machine) : this.holding;
    const error = !online && this.error;
    const hint = machine ? "Запустить " + distro + " и подключить " + machine
      : "Запустить " + distro + " и удерживать WSL активной 5 минут";
    return h_flex().size_full().px(10).py(4).child(
      div().id("launch-wsl").size_full().rounded(6).px(10)
        .flex().items_center().text_size(12)
        .text_color(error ? t.blocked : t.foreground)
        .hover(s => s.bg(t.raised))
        .tooltip(error || (online && machine ? distro + " подключена" : hint))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_event, cx) => this.launch(cx))
        .child(div().mr(6).text_color(online ? t.done : this.stage ? t.working : t.dim)
          .child(online ? "●" : "○"))
        .child(this.stage || (online ? "Ubuntu · подключена" : error ? "Ubuntu · повторить" : "Запустить Ubuntu · WSL"))
    );
  }
}
