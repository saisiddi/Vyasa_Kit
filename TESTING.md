# Manual test checklist (live portal)

Nothing here has been run against the live S-VYASA portal yet.

## Bug 1: open what-if row must survive a re-render
1. Open My Attendance with the panel visible. Tap a subject to open its planner and press "+" twice (3 classes).
2. Click the panel's Refresh button. Expected: the row stays open and still says 3 classes.
3. Switch the portal's month/course dropdown and back so the numbers re-read. Expected: same row still open; panel scroll position unchanged.
4. Wait 2+ minutes with the page open. Expected: nothing collapses by itself.
5. Open the popup while a row is open in the popup; trigger a change (visit the portal in another tab). Expected: the popup row keeps its state.

## v1.1.5: filtered views and suspicious numbers (not yet checked on the live portal)
Automated: `node tests/verdict.test.js` and `node tests/view.test.js` (synthetic HTML only).
1. On My Attendance with both dropdowns on "all": the panel shows your numbers with "Live". Note the "read at" time.
2. Pick a **course** in the course dropdown (table becomes per-month). Expected: panel shows "Filtered view: showing your last full data from <time>", the verdict is dimmed, the stored numbers do not change. Open the popup: same notice, dimmed verdict, button says "Refresh in portal". Hover the toolbar badge: grey, tooltip starts "Filtered view on the portal…".
3. Back to "all courses": notice disappears, verdict normal, badge coloured again.
4. Pick a **month** (course on all). Expected: the same notice and no change to stored data.
5. Change a dropdown while the page is still loading: nothing wrong should be stored (a parse is rejected if a dropdown changed during it).
6. Close the portal tab while a filtered view is showing. Expected: the popup clears the notice within about 10 minutes, or at once if the page's unload write succeeds.
7. Decrease guard: in DevTools edit the stored `svyasaAttendance` so one subject's `present` is higher than the page, then reload the portal page. Expected: panel asks "These numbers look different from your last read (a correction, or a different student). Use the new numbers?"; nothing is replaced until you press the button; the verdict is dimmed until you do.
8. Same with a subject added or removed in storage (course-set change).

## v1.1.6: Clear saved data (not yet checked on the live portal)
Automated: `node tests/clear.test.js` (fake `chrome.storage`, fake timers).
1. With data showing, open the popup. Below the data there is a "Clear saved data" button and the note about shared computers.
2. Click it once: it reads "Click again to confirm". Wait 5 seconds: it reverts to "Clear saved data" and nothing is cleared.
3. Click twice within 5 seconds. Expected: popup shows "No saved data. Open your attendance page to read it again."; the toolbar badge empties and its tooltip resets.
4. With the portal page still open: the in-page panel shows the same empty state and a "Read this page again" button. It stays empty (the chart is on screen, but nothing is saved again).
5. Wait over a minute and change the dropdowns: still empty, nothing saved (check `chrome.storage.local` in the service-worker console: `svyasaAttendance` and `svyasaView` absent).
6. Click "Read this page again" (or reload the page): numbers are read and saved again, popup and badge repopulate.
7. Two portal tabs open: clear from the popup; both panels go empty.
8. Shared-computer flow: student A clears, logs out; student B logs in and opens My Attendance: only B's numbers appear.

## v1.1.7: version label and the panel "Clear saved data" control (not yet checked on the live portal)
Automated: `node tests/clear.test.js`.
1. The panel footer and the popup footer end with the installed version (for example "v1.1.7"); after bumping the manifest it changes with no code edit.
2. Scroll to the bottom of the in-page panel (with data showing): a "Clear saved data" button and the note "Clears this extension's saved data on this browser only. If you share this computer, log out and clear it when done."
3. Click once: "Click again to confirm"; wait 5 s: it reverts and nothing is cleared.
4. Click twice within 5 s: the panel shows "No saved data. Open your attendance page to read it again." with "Read this page again" and "Open My Attendance". The popup (open it) and the badge are empty too.
5. Leave the portal open, change the dropdowns, wait over a minute: still empty; `svyasaAttendance` and `svyasaView` stay absent in `chrome.storage.local`.
6. "Read this page again" (or reload): numbers return in the panel, popup and badge.
7. Clear from the popup instead: the panel goes empty the same way.

## v1.1.8: the panel follows the dropdowns (not yet checked on the live portal)
Automated: `node tests/viewsections.test.js` (synthetic fake DOM). Rules unchanged: only the "all" view updates stored data, the verdict, the badge and the popup.
1. Pick a **course**. Within about 2 seconds the panel shows the "Filtered view" notice, then a "Selected subject" section with the course name as the page shows it and a month table (taken, present, %), labelled "As shown on the page now. Not saved."
2. If that course matches exactly one saved subject: its verdict and numbers appear "from your last full read at <time>", and that subject's card in "By subject" is outlined and open. If not (or if two subjects could match): name and table only, with "No single subject matches this name, so no verdict is shown." Note which of the two you saw and what the dropdown text looks like (the match is a heuristic on that text).
3. Pick another course: the section changes. Pick a **month**: a section named for the month appears with a subject table, month totals (only if the cards could be read) and "<Month> only. Not saved. Does not change your verdict."
4. Back to "all": the sections disappear, numbers refresh.
5. In every filtered view check: popup and badge exactly as in v1.1.7 (popup notice and dimmed verdict, grey badge); `chrome.storage.local` in the service-worker console is unchanged (compare `svyasaAttendance` before and after).
6. Percentages in the tables are cut, not rounded: 2 of 3 shows 66.6%, never 66.7%.
7. Open a what-if row, then change the dropdown: the row stays open with its class count.
8. Month cards: confirm the month totals line matches the cards on the page; if the cards use other wording the line is simply absent.

## v1.1.9: the panel waits for the page to finish redrawing (not yet checked on the live portal)
Automated: `node tests/settle.test.js`. How to load: run `scripts/package.sh`, then in `chrome://extensions` use **Load unpacked** on `dist/unpacked` once. After every later build just press that extension's reload button, then F5 on the portal.
1. Scroll to the bottom of the panel: the footer shows the version (`v1.1.9`). If it shows an older version, the old build is still loaded.
2. Open My Attendance. At the top of the panel: "Viewing: All subjects / Overall".
3. Pick a course. Immediately: "Reading selected view…". Within a few seconds: "Viewing: <course> / Overall", the "Filtered view" notice and the "Selected subject" section. Pick a month: "Viewing: All subjects / <Month>" and the month section.
4. Slow redraw: the portal can take several seconds; the panel keeps "Reading selected view…" until the table matches the dropdowns, then updates. If nothing settles in 10 seconds: "Could not read this view. Press F5 and try again."
5. Change dropdowns quickly several times: the panel ends on the last selection.
6. Footer "Details" (collapsed): `v1.1.9 · view: course-by-month · table rows: N · matched subject: KEY or no match`. Please send me this line for the course that failed before.
7. If the banner says "Viewing: unsupported view (dropdowns not found)" on the attendance page, the page's dropdowns are not found by the extension: send the Details line and say what the dropdowns look like.
8. Only All subjects / Overall changes what the popup and badge show (unchanged rule).

## v1.2 (branch v1.2): manual checks on the live portal (UNVERIFIED LIVE until you do them)
Load: `scripts/package.sh`, then Load unpacked on `dist/unpacked` (or press reload). F5 on the portal after every reload.
1. **Views (2 min).** My Attendance. Panel top line reads "Viewing: All subjects / Overall". Pick a course: "Reading selected view..." then "Viewing: <course full name> / Overall", "Filtered view: showing your last full read", a "Selected subject" section, month rows August to December in order. Pick Calendar View: "Viewing: <course> / Calendar View" and a "Calendar ... seen on portal" table. Pick another course, then All Courses: the numbers in the popup never changed while filtered. Footer "Details" shows the view type.
2. **Calendar record (1 min).** In Calendar View click one day that has a badge: the panel table for that day changes from "open this day to see" to Present/Absent. Dashboard > Calendar record shows it.
3. **Attendance Book (2 min).** Read All Courses once, reload the page: banner "No change since your last visit". After faculty mark a class and you reload: "Recent changes" shows what changed in plain words. Open two portal tabs and reload both: no error, one ledger.
4. **Different student (1 min, optional).** Needs a second login: the panel asks "Different student detected. Start a new record?" and nothing is saved until you answer.
5. **Scores (2 min).** Open Score > CIA Overall, then University Exam (pick the year with results). Open the dashboard from the panel or popup: Internal marks and Results fill in; SGPA and CGPA stay off until you enter rules.
6. Footer version should read v1.1.10 until Phase 6 bumps it.

## Open, not fixed
- **Stale data after a user switch** (Prompt 4, bug 2): only partly covered. The decrease/course-set guard asks before replacing, but a different student whose numbers are all higher is replaced silently, and the popup and badge show the previous student's data until the portal page is read. Needs the account-identity capture.
