#!/usr/bin/env bash
# Upload dist/vyasa-kit-<version>.zip to the Chrome Web Store, then ask before submitting for review.
# Credentials come from ~/.config/vyasa-kit/cws.env and are never printed. See docs/RELEASING.md.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="$HOME/.config/vyasa-kit/cws.env"
die() { echo "publish: $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || die "missing $ENV_FILE (needs CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, PUBLISHER_ID, EXTENSION_ID; see docs/RELEASING.md)"
set -a; . "$ENV_FILE"; set +a
for v in CLIENT_ID CLIENT_SECRET REFRESH_TOKEN PUBLISHER_ID EXTENSION_ID; do
  [ -n "${!v:-}" ] || die "$v is not set in $ENV_FILE"
done

[ "$(git branch --show-current)" = "main" ] || die "not on branch main"
[ -z "$(git status --porcelain)" ] || die "working tree is not clean"
VERSION="$(node -p "require('./manifest.json').version")"
git rev-parse -q --verify "refs/tags/v$VERSION" >/dev/null || die "no git tag v$VERSION for manifest version $VERSION"
ZIP="dist/vyasa-kit-$VERSION.zip"
[ -f "$ZIP" ] || die "$ZIP not found (run scripts/package.sh)"
[ "$(git rev-parse "v$VERSION^{commit}")" = "$(git rev-parse HEAD)" ] || die "Tag v$VERSION is not on this commit."
ZIP_VERSION="$(unzip -p "$ZIP" manifest.json | node -p "JSON.parse(require('fs').readFileSync(0,'utf8')).version")"
{ [ "$(stat -c %Y "$ZIP")" -ge "$(git log -1 --format=%ct)" ] && [ "$ZIP_VERSION" = "$VERSION" ]; } || die "Zip is stale. Run scripts/package.sh."
[ -x node_modules/.bin/chrome-webstore-upload ] || die "run npm install first"

echo "Uploading $ZIP ..."
npx --no-install chrome-webstore-upload upload --source "$ZIP"

read -r -p "Submit $VERSION for review? (y/N) " answer
[ "$answer" = "y" ] || { echo "Not submitted. The upload stays as a draft in the dashboard."; exit 0; }
npx --no-install chrome-webstore-upload publish
