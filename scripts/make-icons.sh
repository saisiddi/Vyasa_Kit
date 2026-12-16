#!/usr/bin/env bash
# Renders icons/icon{16,32,48,128}.png and store/icon-128.png from the SVG logo (assets/logo.svg; assets/logo-16.svg is the
# arc-only mark for 16 px). Needs rsvg-convert. The shipped panel/popup logo is the same drawing inlined in shared.js (svLogo).
set -euo pipefail
cd "$(dirname "$0")/.."
for s in 32 48 128; do rsvg-convert -w $s -h $s assets/logo.svg -o icons/icon${s}.png; done
rsvg-convert -w 16 -h 16 assets/logo-16.svg -o icons/icon16.png
cp icons/icon128.png store/icon-128.png
file icons/icon*.png store/icon-128.png
