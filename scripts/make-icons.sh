#!/usr/bin/env bash
# Regenerate 16/32/48 from the 128px master (icons/icon128.png). Needs ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."
for s in 16 32 48; do magick icons/icon128.png -filter Lanczos -resize ${s}x${s} -strip icons/icon${s}.png; done
file icons/icon*.png
