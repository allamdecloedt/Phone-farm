#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../mac-agent"
if command -v brew >/dev/null 2>&1; then
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  export WAYO_BREW_PREFIX="$(brew --prefix)"
  export PATH="$WAYO_BREW_PREFIX/opt/node@24/bin:$PATH"
else
  # Homebrew absent (Intel Mac): utiliser l'installation locale.
  export WAYO_BREW_PREFIX="${WAYO_BREW_PREFIX:-$HOME/wayo-prefix}"
  export PATH="$HOME/local/node24/bin:$WAYO_BREW_PREFIX/bin:/usr/local/bin:$PATH"
fi
export WAYO_HOME="${WAYO_HOME:-$HOME/Library/Application Support/WayoPhoneFarm}"
label=com.wayo.phonefarm.agent
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
case "${1:-}" in
 usb) exec node agent.mjs --usb ;;
 check) exec node agent.mjs --check ;;
 fingerprint) exec node agent.mjs --fingerprint ;;
 setup) exec node setup.mjs ;;
 status) cat "$WAYO_HOME/status.json" ;;
 stop) launchctl bootout "$domain/$label" ;;
 disable)
   if launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootout "$domain/$label"; fi
   if [[ -f "$plist" ]]; then mv "$plist" "$WAYO_HOME/$label.disabled.$(date +%s)"; fi ;;
 start|enable)
   if launchctl print "$domain/$label" >/dev/null 2>&1 || pgrep -f 'node .*wayo-phone-farm-agent[.]mjs' >/dev/null; then
     echo 'Un agent est déjà actif. Arrêt pour éviter une double session.' >&2; exit 1
   fi
   node agent.mjs --check
   if [[ "$1" = start ]]; then exec node agent.mjs; fi
   mkdir -p "$HOME/Library/LaunchAgents"
   node launch.mjs "$plist"
   plutil -lint "$plist"
   launchctl bootstrap "$domain" "$plist"
   launchctl print "$domain/$label" | grep 'state =' ;;
 *) echo 'Utilisation : scripts/farm.sh usb|setup|fingerprint|check|start|enable|status|stop|disable'; exit 2 ;;
esac
