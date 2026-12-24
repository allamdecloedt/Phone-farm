#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export WAYO_BREW_PREFIX="$(brew --prefix)"
url=http://127.0.0.1:47870/
if /usr/bin/curl -fsS "$url" 2>/dev/null | grep -q 'Wayo · Phone Farm'; then
  open "$url"
  exit 0
fi
(sleep 1; open "$url") &
exec "$WAYO_BREW_PREFIX/opt/node@24/bin/node" usb-console/server.mjs
