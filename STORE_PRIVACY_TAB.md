# Chrome Web Store — Privacy practices tab (version 1.2.0)

Privacy policy URL: `https://saisiddi.github.io/Vyasa_Kit/privacy.html` (must show the 2026-12-16 text before submission: it is served from `main` /docs, so the policy only goes live when `docs/privacy.html` reaches `main`; check HTTP 200 and the date first).

## Single purpose
Show S-VYASA students where their attendance stands against the 75% requirement, how many classes they can skip or must attend, and their CIA marks and University Exam results, using only the pages the student is already viewing on the S-VYASA student portal.

## Permission justifications
**storage** — Saves what the extension reads from the student's own portal pages (attendance figures and history, calendar Present/Absent records, CIA and University Exam values, a salted hash of the display name, and one setting) in `chrome.storage.local`, so the panel, the toolbar popup and the toolbar badge can show them. Data never leaves the device. The student can remove it with "Clear saved data".

**Host access (content script match `https://svyasauniversity.dhi-edu.com/svyasa_svyasa/*`; no `host_permissions` requested)** — Reads the My Attendance, CIA Overall and University Exam pages the student is viewing and draws the panel on them. On Calendar View it opens the day cells of the student's own calendar (a click on the cell, the same as the student doing it) to read Present or Absent. It never presses Submit, Save or any other button, makes no network requests of its own, and the calendar auto-read can be turned off in the panel ("Auto-read calendar days").

**Remote code** — No. All code ships in the package: no `eval`, no remote scripts, no `web_accessible_resources`, no page-script injection, no external fonts or images.

Not requested: `tabs`, `activeTab`, `cookies`, `scripting`, `alarms`, `<all_urls>`. (The popup's "Open portal" button uses `chrome.tabs.create`, which needs no permission. The toolbar badge's 3-day staleness check runs when the popup opens or a portal page loads, by an internal message, with no timer or alarm.)

## Data usage boxes (exact)
Tick:
- **Personally identifiable information** — the extension reads and keeps the student's own academic record (attendance, CIA marks, exam grades) and a salted hash of their display name. The name itself is not stored.
- **Website content** — the text and tables of the portal pages it reads.

Leave unticked: Health information, Financial and payment information, Authentication information (it never reads or stores a password, cookie or token), Personal communications, Location, Web history, User activity (no keystrokes, clicks or scrolling are recorded or sent).

All data stays on the device; none is transmitted, sold or shared. If the store form wants a purpose for each ticked box: "App functionality" only; leave Analytics, Developer communications, Marketing and Personalization empty.

## Certifications (all true; tick all three)
1. I do not sell or transfer user data to third parties, outside of the approved use cases.
2. I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
3. I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Data retention and control (matches PRIVACY.md and docs/privacy.html)
- Everything is kept in `chrome.storage.local`: `svyasaAttendance`, `svyasaView`, `svyasaLedger` (read history and calendar records), `svyasaScores` (CIA and University Exam), `svyasaGuard` (random salt and hash), and the setting `svyasaSettings` (Auto-read calendar days).
- It stays until the student clears it. **Clear saved data** (panel footer and popup, two-step confirm) removes the first five keys; the on/off setting is kept. Uninstalling removes everything.
- If the portal's display name stops matching the saved hash, the panel asks "Different student detected. Start a new record?" and saves nothing until answered.
- Shared computers: log out of the portal and clear saved data when done. This is stated in the panel, the popup, the policy and the listing.
