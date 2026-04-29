#!/usr/bin/env bash
# Claude Monitor launcher (macOS / Linux). Runs in the foreground.
# For autostart, use a launchd plist (macOS) or systemd user unit (Linux) — see SETUP.md.
set -euo pipefail
cd "$(dirname "$0")"
exec node server.js
