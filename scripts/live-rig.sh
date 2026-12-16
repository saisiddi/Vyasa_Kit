#!/usr/bin/env bash
# Live test rig: a separate Chromium window with its own saved profile, the CURRENT branch's extension loaded, and CDP on :9333.
# Log in to the ERP in that window once; the login lives in ~/.vyasa-rig-profile (outside the repo, never committed).
# Usage: scripts/live-rig.sh [--restart]   (rebuilds; reloads the extension in the running rig, or launches the rig)
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/extension-files.sh
PROFILE="${VK_RIG_PROFILE:-$HOME/.vyasa-rig-profile}"
EXT="$PWD/private/rig-ext"   # private/ is git-ignored; separate from dist/ so no release zip is touched
PORT=9333
URL='https://svyasauniversity.dhi-edu.com/svyasa_svyasa/'
for f in "${FILES[@]}"; do [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }; done
mkdir -p "$EXT"   # overwritten in place, never deleted under a running browser (that disabled the extension)
for f in "${FILES[@]}"; do mkdir -p "$EXT/$(dirname "$f")"; cp "$f" "$EXT/$f"; done
echo "built $(git rev-parse --short HEAD) ($(git branch --show-current)) -> $EXT  version $(node -p "require('$EXT/manifest.json').version")"
# A rig that is already running keeps its browser (and so its login): just reload the extension in place. Pass --restart to relaunch.
if [ "${1:-}" != "--restart" ] && curl -s "http://127.0.0.1:$PORT/json/version" >/dev/null; then node tools/live/reload.mjs; exit 0; fi
# stop only a rig WE started (matched by its profile path), never another browser
pkill -f -- "--user-data-dir=$PROFILE" 2>/dev/null && sleep 2 || true
rm -f "$PROFILE"/Singleton* 2>/dev/null || true
mkdir -p "$PROFILE"
nohup chromium --user-data-dir="$PROFILE" --remote-debugging-port=$PORT --remote-allow-origins='*' \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --enable-unsafe-extension-debugging --load-extension="$EXT" --disable-extensions-except="$EXT" --no-first-run --no-default-browser-check \
  --window-size=1400,900 "$URL" >"$PROFILE/rig.log" 2>&1 &
for i in $(seq 1 40); do curl -s "http://127.0.0.1:$PORT/json/version" >/dev/null && { echo "rig up on :$PORT"; exit 0; }; sleep 0.5; done
echo "rig did not start; see $PROFILE/rig.log" >&2; exit 1
