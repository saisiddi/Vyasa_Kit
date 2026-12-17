# Reviewer notes (paste into the Web Store "Test instructions" field) — version 1.2.0

**Why you cannot test end to end.** The extension only works on a university student portal (`https://svyasauniversity.dhi-edu.com/svyasa_svyasa/`) that requires a student login. I cannot give out a student account. The store screenshots run the real extension code on a **demo page with invented data** (marked "Sample data"), not on the real portal and not with any student's data.

**What you can check without logging in**
1. Install the package. The manifest requests only `storage` and runs on the single host path above. No `host_permissions`, no `tabs`, no `alarms`, no `web_accessible_resources`, no remote code.
2. Click the toolbar icon. The popup shows the empty state. "Open portal" opens the portal login page in a new tab.
3. Search the code: there is no `fetch`, `XMLHttpRequest`, WebSocket, `eval` or remote script. The extension makes no network requests.

**What it does on the portal pages (logged-in student)**
- *My Attendance:* reads the attendance table the portal already displays (per subject: classes held and attended), the summary cards and the dropdown text. The panel shows how many classes can be skipped or must be attended to stay at 75% (per subject).
- *Calendar View:* by default, auto-read opens each day cell that has classes (a click on the page's own cell, the same as the student doing it) to read Present or Absent. It waits for 2 s of idle time, leaves at least 450 ms between days, shows a Stop button and stops at the student's first click or key press. It clicks nothing else, never presses Submit or Save, and makes no network requests. The footer setting **Auto-read calendar days** turns it off completely.
- *CIA Overall* and *University Exam:* reads the tables on screen (values as printed; "not published" for a dash) and shows them in the panel.
- It saves what it read in `chrome.storage.local` (attendance and read history, per-date Present/Absent, CIA and exam values, one setting) plus a random salt and a salted SHA-256 hash of the top-bar display name, used only to detect a different student on the same browser ("Different student detected. Start a new record?"). The name is not stored. It never reads the USN, passwords, cookies or the Marks Card.
- *All Courses:* under the headline, one line with the overall total ("Overall 67.7% · 341 of 504 classes"). When a full read differs from the previous one in the numbers of one subject, a one-line note above the list says so (for example "DD: 1 past class changed to present (+1.6%)"). It is worked out from the two saved reads on this browser.
- The toolbar badge: "?" grey (no data or older than 3 days), red count of subjects below 75%, amber "!" when a miss would push a subject below 75%, green "+N" classes that can be skipped in the tightest subject. The tooltip repeats the verdict.
- "Clear saved data" (panel footer and popup, two clicks) removes everything stored except the on/off setting. Nothing is transmitted.

**Privacy policy:** https://saisiddi.github.io/Vyasa_Kit/privacy.html

