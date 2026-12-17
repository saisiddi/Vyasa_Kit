#!/usr/bin/env bash
# Renders every toolbar/store icon from assets/logo.svg (assets/logo-16.svg is the arc-only mark for 16 px). Needs rsvg-convert.
# icons/icon*.png = default (green arc); icons/badge-<state>-{16,32}.png = arc recoloured per badge state (see badge.js).
set -euo pipefail
cd "$(dirname "$0")/.."
for s in 32 48 128; do rsvg-convert -w $s -h $s assets/logo.svg -o icons/icon${s}.png; done
rsvg-convert -w 16 -h 16 assets/logo-16.svg -o icons/icon16.png
cp icons/icon128.png store/icon-128.png
for st in unknown:#75757d below:#E24B4A edge:#E5A12A safe:#1D9E75; do
  for s in 16 32; do
    src=assets/logo.svg; [ $s = 16 ] && src=assets/logo-16.svg
    sed "s/#1D9E75/${st#*:}/g" $src | rsvg-convert -w $s -h $s -o icons/badge-${st%%:*}-$s.png
  done
done
file icons/*.png store/icon-128.png
