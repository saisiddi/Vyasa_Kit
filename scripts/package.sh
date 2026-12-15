#!/usr/bin/env bash
# Build the store zip from an allow-list, so nothing else (research/, tests/, docs/, *.md, .git) can leak in.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
OUT="dist/bunk-calculator-${VERSION}.zip"
FILES=(manifest.json background.js content.js shared.js detect-view.js popup.html popup.js panel.css
       icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png)
for f in "${FILES[@]}"; do [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }; done
rm -rf dist && mkdir dist
zip -q -X "$OUT" "${FILES[@]}"
unzip -Z1 "$OUT"
echo "--> $OUT ($(du -h "$OUT" | cut -f1))"
# Same files, unzipped at a FIXED path: in chrome://extensions use "Load unpacked" on dist/unpacked once, then just press
# the reload button after each build (no unzip step).
unzip -q -o "$OUT" -d dist/unpacked
echo "--> dist/unpacked/ (load this folder; reload after every build)"
