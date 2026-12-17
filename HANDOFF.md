# HANDOFF (Vyasa Kit, branch v1.2)

Goal: ship 1.2.0 to a reviewable state. Do NOT push main, do NOT touch the Chrome Web Store, do NOT touch saisiddi/svyasa-bunk-ext.

Done: design system v1 (dark only), toolbar badge + state icons, CIA/University Exam parsers (by header position), calendar auto-read,
a11y pass (A13), EGM review fixes, docs for 1.2.0, version 1.2.0, zip dist/vyasa-kit-1.2.0.zip, store screenshots/promo/video regenerated
(tools/demo/shots.mjs, promo.mjs, video.mjs on portal.html?demo=1, headless port 9555).
Verification: unit tests `for t in tests/*.test.js; do node $t; done`; `node tools/demo/e2e12.mjs`; live suite `bash scripts/live-rig.sh` then
`node tools/live/accept.mjs` (about 13 min, background, never two copies; rig window must be logged in, CDP 9333).

Not done / decisions: Claude Security scan skipped (no Workflow tool in this session); EGM review done (private/evidence/egm-report.md; 4 reviewers ran).
Rejected EGM items: keep svyasaScores (user wants marks stored; documented); targets >= 24 px kept for small links (user spec); nits not applied.
Not applied: Inter font bundling, mode-change height animation (would shift layout), number count-up.

Next: user review, then merge/publish decisions are the user's. Store submission needs: docs/privacy.html on main (Pages), video URL in REVIEWER_NOTES.md.
