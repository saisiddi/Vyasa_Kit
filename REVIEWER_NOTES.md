# Reviewer notes (paste into the Web Store "Test instructions" field)

**Why you cannot test end to end.** The extension only works on a university student portal (`https://svyasauniversity.dhi-edu.com/svyasa_svyasa/`) that requires a student login. I cannot give out a student account. A demo video of the extension UI is here: **[VIDEO URL]** (unlisted YouTube, to be added at submission). The video and the store screenshots run the real extension code on a **demo page with invented data**, not on the real portal and not with any student's data.

**What you can check without logging in**
1. Install the package. The manifest requests only `storage` and runs on the single host path above. No `host_permissions`, no `tabs`, no `web_accessible_resources`, no remote code.
2. Click the toolbar icon. The popup shows the empty state ("No data yet. Open the portal and go to My Attendance"). "Open portal" opens the portal login page in a new tab.
3. Search the code: there is no `fetch`, `XMLHttpRequest`, WebSocket, `eval` or remote script. The extension makes no network requests.

**What it does on the attendance page (logged-in student)**
- A content script reads the attendance chart's data table that the portal already displays (`div[aria-label="A tabular representation of the data in the chart."]`): per subject, the classes held and classes attended. It also reads the course dropdown text only to show full subject names.
- It saves those numbers and the read time in `chrome.storage.local` on the device. Nothing is transmitted.
- It draws a read-only panel on the page, and the same report in the toolbar popup. The toolbar badge shows the count of subjects below 75% (red), or how many classes can be skipped (green).
- The headline assumes the 75% minimum applies per subject. The panel shows "Data read from the portal at <time>" and flags data older than 10 minutes as possibly out of date.
- It does not read credentials, cookies, names, IDs or other page content, and it does not modify, submit or click anything on the portal.

**Privacy policy:** https://saisiddi.github.io/Vyasa_Kit/privacy.html

## Demo video script (60-90 seconds, screen recording, blur personal details)
1. (0:00-0:10) `chrome://extensions`, load the package; show the permission list (storage only). Pin the icon.
2. (0:10-0:20) Open the popup: empty state. Click "Open portal".
3. (0:20-0:30) Log in (cut or blur the password and personal details). Go to My Attendance.
4. (0:30-0:45) The panel appears on the right: point at the headline, the ruler and the "Data read from the portal at" line.
5. (0:45-0:55) Tap a subject: what-if stepper, "Skip 3 / Attend 3" results.
6. (0:55-1:05) Click Refresh: note "Re-read: unchanged on this page. Reload…".
7. (1:05-1:15) Toolbar badge (red count) and hover tooltip; open the popup to show the same verdict.
8. (1:15-1:25) Open DevTools → Network: show no requests from the extension. End.

The published demo video follows the same flow on a synthetic page: panel, what-if planner, toolbar badge, month and course filtered views (saved numbers not overwritten), stale-data warning, and the two-step "Clear saved data".
