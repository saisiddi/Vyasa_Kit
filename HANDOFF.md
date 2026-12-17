# HANDOFF (Vyasa Kit)

Goal: submit 1.2.0 to the Chrome Web Store. Waiting for the owner before any dashboard step. Never touch saisiddi/svyasa-bunk-ext.

State: v1.2 merged into main (merge commit 758e04a, tag v1.2.0 on it, pushed). After the tag: store assets regenerated without video,
STORE_LISTING.md / REVIEWER_NOTES.md rewritten, video/ and tools/demo/video.mjs deleted. The tag is therefore NOT on HEAD:
scripts/publish.sh will refuse until the tag is moved (or upload the zip in the dashboard; the zip is identical).
Zip: dist/vyasa-kit-1.2.0.zip (built from main, storage permission only, one host match).

Verification: unit tests `for t in tests/*.test.js; do node $t; done` (206); live suite `bash scripts/live-rig.sh` then
`node tools/live/accept.mjs` (24 checks, ~15 min, background, never two copies; rig must be logged in, CDP 9333); demo assets
`node tools/demo/shots.mjs` and `promo.mjs` (headless, port 9555).

Review: independent reviewer (fresh agent, main..v1.2): 0 blockers. Fixed: Clear vs ledger write race, Clear gate on any data key, malformed
calendar records, assistive-tech click stops auto-read, correction wording, data-t scope, stale comment. Rejected with reason: name hash extraction
(changing it would invalidate saved guards), multi-tab display staleness after "start new record", dead test-only functions, update wipe (documented).
Claude Security scan not run (no Workflow tool); manual pass found nothing.

Next: owner reviews the printed store text, then dashboard: upload zip, listing, Privacy tab (boxes: Personally identifiable information, Website content), submit.
