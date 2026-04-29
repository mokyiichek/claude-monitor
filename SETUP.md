# Setup Guide — Claude Monitor

This guide is meant to be runnable by another Claude Code instance on a fresh PC or Mac. Each section ends with a verification step so you can confirm the install is healthy before moving on.

The dashboard reads Claude Code's local session transcripts at `~/.claude/projects/**/*.jsonl`. It runs entirely on `localhost` and never makes outbound network calls.

---

## 0. Prerequisites

You need:

1. **Claude Code installed** and used at least once on this machine, so transcripts exist under `~/.claude/projects/`.
2. **Node.js ≥ 18**. Verify:
   ```bash
   node --version
   ```
   If missing or older:
   - **Windows**: download from <https://nodejs.org/> (LTS) and install.
   - **macOS**: `brew install node` (Homebrew) or download from nodejs.org.
   - **Linux**: use your distro's package manager, or `curl -fsSL https://fnm.vercel.app/install | bash && fnm install --lts`.
3. **Git**, for the clone step. Verify with `git --version`.

Verify transcripts exist (the dashboard will be empty otherwise):
- macOS / Linux: `ls ~/.claude/projects/ | head`
- Windows (Git Bash / WSL): `ls ~/.claude/projects/ | head`
- Windows (PowerShell): `Get-ChildItem $HOME\.claude\projects | Select-Object -First 5`

---

## 1. Clone the repo

Pick any directory you want it to live in. Suggested locations:
- macOS / Linux: `~/claude-monitor`
- Windows: `%USERPROFILE%\claude-monitor` (i.e. `C:\Users\<you>\claude-monitor`)

```bash
git clone https://github.com/mokyiichek/claude-monitor.git ~/claude-monitor
cd ~/claude-monitor
```

On Windows in PowerShell:
```powershell
git clone https://github.com/mokyiichek/claude-monitor.git $HOME\claude-monitor
Set-Location $HOME\claude-monitor
```

**Verify:**
```bash
ls
# Expect: README.md  SETUP.md  index.html  package.json  server.js  start.bat  start.sh  start-hidden.vbs
```

---

## 2. Run it once in the foreground

This step confirms it works before you wire up autostart.

```bash
node server.js
```

Expected output:
```
Claude Monitor running at http://localhost:3456
```

Open <http://localhost:3456> in your browser. You should see the dashboard with three tabs: **Today / Week / Month**, plus a 5-hour rolling-window panel.

**If the dashboard shows zero data:** confirm you actually have transcripts at `~/.claude/projects/<project>/<session>.jsonl`. The dashboard only knows what's on disk.

**If port 3456 is taken:** edit `PORT` at the top of `server.js` and rerun.

Stop the server with `Ctrl+C` and continue.

---

## 3. Auto-start on login (optional but recommended)

Pick the section that matches your OS. After setup, **reboot** to confirm the dashboard comes up at <http://localhost:3456> without any manual action.

### 3a. Windows (silent autostart, no console window)

The repo ships with `start-hidden.vbs`, which launches `node server.js` with **no visible window**.

1. Edit `start-hidden.vbs` and change the path on line 2 to where you cloned the repo:
   ```vbs
   WshShell.CurrentDirectory = "C:\Users\<you>\claude-monitor"
   ```
2. Open the Startup folder:
   - Press `Win+R`, type `shell:startup`, press Enter.
3. Right-click → **New → Shortcut**, target = full path to `start-hidden.vbs`, name it "Claude Monitor".
4. Reboot. Open <http://localhost:3456> to verify.

To stop it: open Task Manager → Details → end the relevant `node.exe` (the one whose command line is `server.js`).

### 3b. macOS (launchd user agent)

Create `~/Library/LaunchAgents/com.user.claude-monitor.plist` with this content. Adjust the two paths to match your install (replace `/Users/<you>/claude-monitor` and the absolute path to `node`).

```bash
which node   # remember this path; you'll paste it below
```

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.user.claude-monitor</string>
    <key>WorkingDirectory</key>
    <string>/Users/<you>/claude-monitor</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/node</string>
        <string>server.js</string>
    </array>
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key><true/>
    <key>StandardOutPath</key>
    <string>/tmp/claude-monitor.out.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/claude-monitor.err.log</string>
</dict>
</plist>
```

Then load it:
```bash
launchctl load ~/Library/LaunchAgents/com.user.claude-monitor.plist
launchctl list | grep claude-monitor   # should show a PID
```

To unload: `launchctl unload ~/Library/LaunchAgents/com.user.claude-monitor.plist`.

### 3c. Linux (systemd user service)

Create `~/.config/systemd/user/claude-monitor.service`:

```ini
[Unit]
Description=Claude Monitor (local Claude Code usage dashboard)
After=network.target

[Service]
Type=simple
WorkingDirectory=%h/claude-monitor
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

Enable and start:
```bash
systemctl --user daemon-reload
systemctl --user enable --now claude-monitor.service
systemctl --user status claude-monitor.service   # should show "active (running)"

# Survive logout (optional):
loginctl enable-linger $USER
```

---

## 4. Verifying the install

After autostart is configured, verify on a fresh login:

```bash
curl -s http://localhost:3456/api/window?hours=5 | head -c 200
```

You should get a JSON payload with `cost`, `calls`, `inputTokens`, etc. If you get connection-refused, the service didn't start — check the platform-specific logs:

| Platform | Log location |
|---|---|
| Windows | Task Manager / Event Viewer; or run `node server.js` in a terminal to see errors |
| macOS | `/tmp/claude-monitor.{out,err}.log` |
| Linux | `journalctl --user -u claude-monitor.service -n 50` |

---

## 5. Updating

```bash
cd ~/claude-monitor
git pull
```

On Windows, restart the `node.exe` server.js process; on macOS/Linux:
```bash
# macOS
launchctl kickstart -k gui/$(id -u)/com.user.claude-monitor
# Linux
systemctl --user restart claude-monitor.service
```

---

## 6. Customising

| What | Where |
|---|---|
| Port (default 3456) | `PORT` constant near top of `server.js` |
| Pricing table (for cost estimates) | `PRICING` constant in `server.js` |
| Add or rename a model | `getModelDisplayName()` in `server.js` |
| Activity classifications (Coding/Exploration/etc.) | `classifyActivity()` in `server.js` |
| Theme colors / layout | CSS at the top of `index.html` |

---

## 7. Privacy notes

- The server binds to `localhost` only — it does not accept connections from other machines on your network.
- It only reads `~/.claude/projects/**/*.jsonl`. It never writes to those files.
- It makes no outbound network calls.
- Pricing data is hard-coded in `server.js`; cost numbers are calculated locally.

---

## 8. Troubleshooting

**Dashboard is empty / zero everything**
- Confirm the transcript directory exists: `ls ~/.claude/projects/`. If it doesn't, you haven't used Claude Code yet on this user account.
- Check the *date range* tab. If only "Month" has data, today/this-week genuinely have no activity yet.

**Port 3456 already in use**
- Find the offender:
  - Windows: `netstat -ano | findstr :3456`
  - macOS / Linux: `lsof -i :3456`
- Either kill it, or change `PORT` in `server.js`.

**Costs look wrong**
- The `PRICING` table uses public list prices. If you're on the Max plan you don't pay per token; cost is shown as a usage proxy. Adjust the table in `server.js` if Anthropic changes pricing.

**`node: command not found` after reboot (macOS launchd or Linux systemd)**
- launchd / systemd don't inherit your shell's PATH. Use the **absolute** path to `node` in the unit/plist (find it with `which node`).
