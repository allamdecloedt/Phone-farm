#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../mac-agent"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v brew >/dev/null; then
  echo 'Homebrew absent. Installez-le depuis https://brew.sh puis relancez cet installateur.' >&2
  exit 1
fi
export WAYO_BREW_PREFIX="$(brew --prefix)"
export PATH="$WAYO_BREW_PREFIX/opt/node@24/bin:$PATH"
if [[ "${1:-}" != --check-only ]]; then
  [[ -x "$WAYO_BREW_PREFIX/opt/node@24/bin/node" ]] || brew install node@24
  [[ -x "$WAYO_BREW_PREFIX/bin/adb" ]] || brew install --cask android-platform-tools
  [[ -x "$WAYO_BREW_PREFIX/bin/scrcpy" ]] || brew install scrcpy
fi
node -e 'if(process.versions.node.split(".")[0]!=="24")process.exit(1)'
"$WAYO_BREW_PREFIX/bin/adb" version
"$WAYO_BREW_PREFIX/bin/scrcpy" --version
export WAYO_HOME="${WAYO_HOME:-$HOME/Library/Application Support/WayoPhoneFarm}"
mkdir -p "$WAYO_HOME/certs"
chmod 700 "$WAYO_HOME" "$WAYO_HOME/certs"
if [[ ! -e "$WAYO_HOME/config.json" ]]; then
  cp -n config.example.json "$WAYO_HOME/config.json"
fi
cd ..
npm ci --ignore-scripts --no-audit --no-fund
npm test
printf 'Configuration locale : %s/config.json\n' "$WAYO_HOME"
printf 'Installez les certificats propres à ce Mac dans %s/certs. Voir mac-agent/README.md\n' "$WAYO_HOME"
