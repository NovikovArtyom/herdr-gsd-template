// WSLg lacks _NET_CLIENT_LIST. Inspect the reparented X11 windows instead.
// Only managed windows have WM_STATE. Hidden Chrome helper windows lack it.
export const ubuntu = String.raw`
import os, sys, subprocess, time, pathlib, hashlib, logging, fcntl, re, shutil
os.environ['DISPLAY'] = os.environ.get('DISPLAY') or ':0'
os.environ['LC_ALL'] = 'C.UTF-8'

def window():
    tree = subprocess.check_output(['xwininfo', '-root', '-tree'], encoding='utf8', errors='replace')
    for line in tree.splitlines():
        match = re.fullmatch(r'\s*(0x[\da-f]+) "(.*)": \("google-chrome" "Google-chrome"\)\s+.*', line)
        if match and match[2] != 'google-chrome':
            props = subprocess.run(['xprop', '-id', match[1], 'WM_STATE'], capture_output=True)
            if b'WM_STATE(WM_STATE)' in props.stdout:
                return match.group(1,2)

def digest(title):
    # WSLg may append the distribution name to its Windows title.
    titles = (title, f'{title} ({sys.argv[2]})')
    return ','.join(hashlib.sha256(value.encode()).hexdigest() for value in titles)

if sys.argv[1] == 'digest':
    found = window()
    print(digest(found[1]) if found else '')
    sys.exit()

if sys.argv[1] == 'status':
    print(int(bool(window())))
    sys.exit()

state = pathlib.Path.home() / '.local/state/herdr-chrome'
state.mkdir(mode=0o700, parents=True, exist_ok=True)
logging.basicConfig(filename=state/'launcher.log', level=logging.INFO, format='%(asctime)s %(message)s')
if sys.argv[1] == 'result':
    logging.info('focus %s', sys.argv[3])
    sys.exit()

def launch():
    logging.info('click')
    with (state/'launch.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        found = window()
        if not found:
            chrome = shutil.which('google-chrome')
            if not chrome:
                raise RuntimeError('Установите google-chrome в Ubuntu WSL')
            with (state/'chrome.log').open('ab') as log:
                proc = subprocess.Popen([chrome, '--ozone-platform=x11', '--new-window', '--start-maximized'],
                    stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
            logging.info('start pid=%s', proc.pid)
            deadline = time.monotonic() + 15
            while not found:
                if proc.poll() not in (None, 0):
                    raise RuntimeError('Chrome exited: %s (see ~/.local/state/herdr-chrome/chrome.log)' % proc.returncode)
                if time.monotonic() >= deadline:
                    raise RuntimeError('Chrome: окно не появилось за 15 с')
                time.sleep(.2)
                found = window()
        logging.info('window %s', found[0])
        # Only a digest crosses the exec boundary. Never log tab titles.
        print(digest(found[1]))

try:
    launch()
except Exception as e:
    logging.exception('launch failed')
    sys.exit(str(e))
`;

// X11 focus alone doesn't restore a minimized RemoteApp on the Windows desktop.
export const windows = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Herdr -Name Desktop -MemberDefinition @'
public delegate bool Callback(IntPtr h, IntPtr data);
[DllImport("user32.dll")] public static extern bool EnumWindows(Callback cb, IntPtr data);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
'@
$clients = @(Get-Process msrdc,mstsc -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$sha = [Security.Cryptography.SHA256]::Create()
$buffer = New-Object Text.StringBuilder 4096
$target = [IntPtr]::Zero
$callback = [Herdr.Desktop+Callback]{
    param($h,$data)
    [uint32]$owner = 0
    [void][Herdr.Desktop]::GetWindowThreadProcessId($h,[ref]$owner)
    if ($clients -contains $owner -and [Herdr.Desktop]::IsWindowVisible($h)) {
        [void][Herdr.Desktop]::GetWindowText($h,$buffer,$buffer.Capacity)
        $title = $buffer.ToString()
        $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($title))).Replace('-','')
        if ($expected -contains $hash) { $script:target = $h; return $false }
    }
    return $true
}
for ($i=0; $i -lt 10; $i++) {
    [void][Herdr.Desktop]::EnumWindows($callback,[IntPtr]::Zero)
    if ($target -ne [IntPtr]::Zero) {
        if ([Herdr.Desktop]::IsIconic($target)) {
            [void][Herdr.Desktop]::ShowWindowAsync($target,9)
            Start-Sleep -Milliseconds 100
        }
        [void][Herdr.Desktop]::SetForegroundWindow($target)
        Start-Sleep -Milliseconds 100
        if ([Herdr.Desktop]::GetForegroundWindow() -eq $target -and ![Herdr.Desktop]::IsIconic($target)) { exit 0 }
        if ($i -ge 2) { exit 2 }
    }
    Start-Sleep -Milliseconds 100
}
exit 3
`;
