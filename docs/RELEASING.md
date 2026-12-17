# Releasing to the Chrome Web Store

Two scripts wrap `chrome-webstore-upload-cli` (a devDependency, release tooling only; the extension itself has no dependencies). Run `npm install` once.

## One-time setup

Create `~/.config/vyasa-kit/cws.env` (outside the repo, `chmod 600`) with:

```
CLIENT_ID=...
CLIENT_SECRET=...
REFRESH_TOKEN=...
PUBLISHER_ID=...
EXTENSION_ID=...
```

The scripts read these values and never print them. `cws.env` patterns are also in `.gitignore`.

## `scripts/publish.sh`

1. Refuses to run unless: the credentials file exists with all five values; the current branch is `main`; the working tree is clean; the manifest version has a git tag `v<version>` that points at HEAD; `dist/vyasa-kit-<version>.zip` exists (build it with `bash scripts/package.sh`); and the zip is not older than the HEAD commit and its `manifest.json` version equals the tag version.
2. Uploads the zip and shows the result.
3. Asks `Submit <version> for review? (y/N)`. Only `y` publishes. Anything else leaves the upload as a draft. There is no auto-publish.

## `scripts/cws-status.sh`

Read-only. Prints the item status JSON from the Chrome Web Store (published and submitted revision state, last upload state). Changes nothing.
