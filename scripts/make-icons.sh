#!/usr/bin/env bash
# Generate icons/icon{16,32,48,128}.png: a "VK" monogram on a solid maroon square (opaque, no alpha).
# Needs ImageMagick and Liberation Sans Bold (or set FONT). Each size is drawn directly, not scaled down,
# so the 16px mark stays crisp. Maroon = the extension's brand colour (--sv-brand in panel.css).
set -euo pipefail
cd "$(dirname "$0")/.."
FONT="${FONT:-Liberation-Sans-Bold}"
BG='#7b1f1f'
for s in 16 32 48 128; do
  pt=$(( s * 62 / 100 ))                      # glyph height ~ 62% of the tile
  [ "$s" -eq 16 ] && pt=10
  magick -size ${s}x${s} xc:"$BG" -font "$FONT" -pointsize "$pt" -fill white \
    -gravity center -kerning -$(( s / 32 )) -annotate +0+$(( s > 16 ? s / 32 : 0 )) 'VK' \
    -alpha off -type TrueColor -strip PNG24:icons/icon${s}.png
done
file icons/icon*.png
