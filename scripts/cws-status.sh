#!/usr/bin/env bash
# Print the Chrome Web Store item status (JSON). Read-only. Credentials come from ~/.config/vyasa-kit/cws.env.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="$HOME/.config/vyasa-kit/cws.env"
[ -f "$ENV_FILE" ] || { echo "cws-status: missing $ENV_FILE (see docs/RELEASING.md)" >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
[ -d node_modules/chrome-webstore-upload ] || { echo "cws-status: run npm install first" >&2; exit 1; }

node --input-type=module -e '
import CWS from "./node_modules/chrome-webstore-upload/distribution/index.js";
const e = process.env;
for (const k of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN", "PUBLISHER_ID", "EXTENSION_ID"]) if (!e[k]) { console.error(`cws-status: ${k} is not set`); process.exit(1); }
const store = new CWS({ extensionId: e.EXTENSION_ID, publisherId: e.PUBLISHER_ID, clientId: e.CLIENT_ID, clientSecret: e.CLIENT_SECRET, refreshToken: e.REFRESH_TOKEN });
console.log(JSON.stringify(await store.get(), null, 2));
'
