#!/bin/bash
# Keeps every connected phone awake.
# Adds the persistent "stay on while plugged in" settings where the ROM allows
# them, and nudges the screen back on for devices that block settings writes
# (e.g. ColorOS/OPPO). Safe to run in a loop; only one instance runs at a time.
set -uo pipefail

export PATH="$HOME/wayo-prefix/bin:/usr/bin:/bin:/usr/sbin:/sbin"
ADB="$HOME/wayo-prefix/bin/adb"
INTERVAL="${WAYO_KEEP_AWAKE_INTERVAL:-10}"
LOCK="${WAYO_KEEP_AWAKE_LOCK:-$HOME/.wayo-console/keep-awake.pid}"
LOG="${WAYO_KEEP_AWAKE_LOG:-$HOME/.wayo-console/keep-awake.log}"

mkdir -p "$(dirname "$LOCK")"
if [ -f "$LOCK" ] && kill -0 "$(cat "$LOCK" 2>/dev/null)" 2>/dev/null; then
  exit 0
fi
echo $$ > "$LOCK"
trap 'rm -f "$LOCK"' EXIT

while :; do
  if [ "$(wc -c <"$LOG" 2>/dev/null || echo 0)" -gt 524288 ]; then
    tail -n 200 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"
  fi
  echo "$(date '+%Y-%m-%d %H:%M:%S') cycle" >>"$LOG"
  for s in $("$ADB" devices </dev/null | awk 'NR>1 && $2=="device"{print $1}'); do
    "$ADB" -s "$s" shell 'settings put global stay_on_while_plugged_in 7; settings put system screen_off_timeout 2147483647' </dev/null >/dev/null 2>&1
    if ! "$ADB" -s "$s" shell dumpsys power </dev/null 2>/dev/null | grep -q 'mWakefulness=Awake'; then
      "$ADB" -s "$s" shell 'input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard' </dev/null >/dev/null 2>&1
      echo "  woke $s" >>"$LOG"
    fi
  done
  sleep "$INTERVAL"
done
