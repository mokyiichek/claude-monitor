# Claude Monitor

Local web dashboard that reads your Claude Code session transcripts (`~/.claude/projects/**/*.jsonl`) and shows usage, cost (indicative on Max plan), tool/MCP breakdown, daily history, and a rolling 5h window — all in your browser at <http://localhost:3456>.

Zero dependencies. Pure Node.js stdlib. Cross-platform: Windows, macOS, Linux.

![dashboard at a glance](https://img.shields.io/badge/runs-on%20localhost-58a6ff) ![node](https://img.shields.io/badge/node-%E2%89%A518-3fb950) ![deps](https://img.shields.io/badge/deps-zero-bc8cff)

## What it shows

- **Totals**: cost, calls, sessions, cache hit rate
- **By project** / **by model** / **by activity** (Coding / Execution / Exploration / Planning / etc.)
- **Daily history** with cost & call bars
- **Tool usage**: core tools and MCP servers ranked by call count
- **5h rolling window**: live spend & token totals to help you stay under plan limits

Three tabs: Today, This Week, This Month.

## Quick start

```bash
git clone https://github.com/mokyiichek/claude-monitor.git
cd claude-monitor
node server.js
```

Open <http://localhost:3456>.

That's the whole install. There are no `npm install` steps — the server uses only Node's standard library.

**Requires:** Node.js 18 or newer. Check with `node --version`.

## How it works

Claude Code writes a `.jsonl` transcript per session under `~/.claude/projects/<project>/<session-id>.jsonl`. The server walks that tree, parses `assistant` turns, and aggregates by date / project / model / tool. Pricing is per-1M-token list rates so cost is an *indicative* number for Max-plan users (you aren't charged per token), but it tracks usage weight accurately.

See [SETUP.md](SETUP.md) for full setup and autostart instructions on Windows / macOS / Linux.

## Files

| File | Purpose |
|---|---|
| `server.js` | HTTP server + transcript parser (~300 LOC, no deps) |
| `index.html` | Single-page dashboard UI |
| `package.json` | Declares `npm start` and Node 18+ engine |
| `start.sh` | POSIX launcher (macOS / Linux) |
| `start.bat` | Windows launcher (cmd) |
| `start-hidden.vbs` | Windows silent launcher (no console window) |
| `SETUP.md` | Step-by-step install for a fresh machine |

## License

MIT
