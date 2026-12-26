#!/bin/bash
# Local launcher for the Wayo Phone Farm console, without Homebrew.
# Starts the ADB server so the phones reconnect, then runs the USB console.
set -euo pipefail

export PATH="$HOME/local/node24/bin:$HOME/wayo-prefix/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export WAYO_BREW_PREFIX="$HOME/wayo-prefix"
export WAYO_HOME="$HOME/Library/Application Support/WayoPhoneFarm"

cd "$(dirname "$0")/.."
mkdir -p "$WAYO_HOME"

"$WAYO_BREW_PREFIX/bin/adb" start-server >/dev/null 2>&1 || true

# Keep the phones from sleeping (settings where allowed, wake nudge elsewhere).
nohup bash ./scripts/keep-awake.sh >/dev/null 2>&1 &
disown 2>/dev/null || true

exec node usb-console/server.mjs
