# Только две кнопки для Herdr App в Windows

Готовое задание для агента

> Из этой версии репозитория установи только кнопки «Запустить Ubuntu · WSL» и «Chrome Ubuntu» по docs/wsl-buttons.md. Проверь обе через Herdr, активируй WSL Buttons. Сохрани остальные раскладки и настройки. Если для Ubuntu уже есть SSH-машина Herdr, подключи её к первой кнопке.

## Что взять из форка

Используй именно ветку или коммит из полученной ссылки. Достаточно скачать с сохранением путей шесть файлов из одной версии.

- `scripts/install-wsl-buttons.py`
- `herdr-app/wsl-launcher/main.js` и `herdr-app/wsl-launcher/mod.json`
- `herdr-app/chrome-launcher/main.js`, `herdr-app/chrome-launcher/commands.js` и `herdr-app/chrome-launcher/mod.json`

Не запускай общий установщик, `herdr-app-install.sh`, GSD или оркестрацию. Конфигурация проекта не нужна.

## Проверка окружения

1. Запусти Windows-версию Herdr App хотя бы один раз. В Settings → Machines проверь, что **This computer** работает в Windows. Обе кнопки вызывают локальный `wsl.exe`. Если выбран встроенный режим WSL, не меняй его без согласования.
2. В PowerShell выполни `wsl.exe --list --verbose`. Выбери точное имя нужной Ubuntu WSL 2. При нескольких Ubuntu уточни выбор. Для Chrome нужны WSLg, Python 3 и установленные в этой Ubuntu `google-chrome`, `xwininfo`, `xprop`. В Windows нужен Windows PowerShell с доступом к `Add-Type`.
3. В Herdr проверь имя существующего подключения SSH к этой Ubuntu (или используй Windows-версию `hc machine ls`). Для восстановления Space передай это имя через `--machine`. В Ubuntu должны автоматически запускаться systemd и `ssh.socket` или `ssh.service`, а вход по SSH должен уже работать. Кнопка ждёт SSH и при необходимости вызывает `hc machine login`. Она не создаёт машину, ключи или Space.
4. На чистой установке без SSH пропусти `--machine`. Кнопка запустит Ubuntu и удержит её активной пять минут, чтобы успеть открыть приложение. Завершение таймера не выключает дистрибутив принудительно. Чтобы добавить подключение позже, укажи имя машины в `content.props.machine` блока `wsl-launcher` в созданной раскладке. Chrome запускается независимо от SSH.

В выбранной Ubuntu проверь зависимости. Если нет `xwininfo` или `xprop`, установи пакет `x11-utils` командой `sudo apt install x11-utils`.

```bash
command -v google-chrome python3 xwininfo xprop
DISPLAY="${DISPLAY:-:0}" xwininfo -root >/dev/null
```

## Установка и проверка

Выполни из корня скачанных файлов в PowerShell. Замени пример имени дистрибутива. Если Python есть только в Ubuntu, установщик ниже запускается через него.

```powershell
$distro = 'Ubuntu-24.04'
$machine = ''  # подставь имя машины Herdr, если она настроена
$config = Join-Path $env:USERPROFILE '.config\herdr-app'
$app = Join-Path $env:LOCALAPPDATA 'Programs\herdr-app\herdr-app.exe'
if (!(Test-Path $app)) { throw 'Уточни путь к herdr-app.exe' }
$source = (Resolve-Path 'scripts/install-wsl-buttons.py').Path
$scriptPath = wsl.exe -d $distro --exec wslpath -u $source
$configPath = wsl.exe -d $distro --exec wslpath -u $config
if (!$scriptPath -or !$configPath) { throw 'Проверь пути Windows и имя Ubuntu' }
$options = @('--home', $configPath, '--distro', $distro)
if ($machine) { $options += @('--machine', $machine) }
wsl.exe -d $distro --exec python3 $scriptPath @options
if ($LASTEXITCODE) { throw 'Установка прервана' }
foreach ($mod in 'wsl-launcher','chrome-launcher') {
    & $app check (Join-Path $config "mods\$mod")
    if ($LASTEXITCODE) { throw "Ошибка проверки $mod" }
}
& $app do layout.switch '{\"name\":\"wsl-buttons\"}'
& $app status
```

При запуске непосредственно из WSL используй `python3 scripts/install-wsl-buttons.py --home "$configPath" --distro "$distro"` с Linux-путём к каталогу конфигурации Windows и при необходимости добавь `--machine "$machine"`. Для `check` передавай пути Windows. Если PowerShell изменил кавычки JSON, выбери **WSL Buttons** через меню раскладок.

Убедись, что в `status` указаны `layout` = `wsl-buttons` и пустой список `errors`. Над нижним блоком боковой панели должны быть две кнопки. Проверь запуск Ubuntu, затем Chrome. При наличии машины дождись «Ubuntu · подключена» и проверь доступность Space. Ошибка видна при наведении. Не останавливай работающую WSL для проверки.

Установщик копирует штатную раскладку `layouts/main.json` в `layouts/wsl-buttons.json`, добавляя только две кнопки и меняя название. Повторный запуск с теми же файлами безопасен. При отличиях он остановится до записи. Сравни изменения и сохрани локальные правки. Для отката выбери прежнюю раскладку. Удалять можно только вновь созданные файлы, если другие раскладки их не используют.


## Индикаторы и проверка фокуса

- ● у Ubuntu означает готовое подключение Herdr к указанной машине. Без `--machine` точка горит только во время пятиминутного удержания WSL кнопкой. ○ означает, что подключения или удержания нет.
- ● у Chrome означает открытое окно обычного профиля X11 в выбранной Ubuntu. ○ означает отсутствие окна, а ? — недоступность проверки. Видимая панель обновляет состояние примерно каждые пять секунд. Для остановленной Ubuntu опрос ограничивается списком запущенных дистрибутивов.
- Сверни Chrome и нажми кнопку ещё раз. Она должна вернуть существующее окно на передний план и сохранить вкладки. При отсутствии окна кнопка запускает развёрнутый Chrome и ждёт окно до 15 секунд. Если появляется диалог первого запуска, заверши настройку Chrome вручную и повтори проверку. Отдельные каталоги профилей `--user-data-dir` и окна Wayland не отслеживаются.
- При ошибке проверь подсказку и журналы `~/.local/state/herdr-chrome/launcher.log` и `~/.local/state/herdr-chrome/chrome.log` в Ubuntu. В первом журнале `focus 0` означает успех, `2` — отказ Windows передать фокус, `3` — окно WSLg не найдено по заголовку. Заголовок может измениться при загрузке вкладки.

При обновлении старых кнопок сохрани копии обоих каталогов модов и своей раскладки вне `mods` и `layouts`. Сравни их с новой версией. Перенеси изменения в оба `main.js` и добавь рядом с Chrome файл `commands.js`. Убедись, что у обоих блоков заполнен `content.props.distro`, а у Ubuntu при необходимости и `content.props.machine`. Повтори проверки модов. Переключать пользовательскую раскладку на WSL Buttons для обновления не требуется.
