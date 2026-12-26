#!/bin/zsh
# Local launch without Homebrew: reuses the Node 24 and scrcpy installed under $HOME.
cd "$(dirname "$0")" || exit 1
url=http://127.0.0.1:47870/
if /usr/bin/curl -fsS "$url" 2>/dev/null | grep -q 'Wayo · Phone Farm'; then
  open "$url"
  exit 0
fi
(sleep 1; open "$url") &
exec ./scripts/console-local.sh
