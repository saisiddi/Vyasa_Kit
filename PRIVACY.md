# Privacy Policy — Vyasa Kit (Unofficial)

_Last updated: 2026-12-16 (version 1.2.0)_

Vyasa Kit (Unofficial) ("the extension") is an unofficial student tool. **Not affiliated with, endorsed by, or sponsored by S-VYASA University or the operator of its student portal.**

## What the extension reads
The extension runs only on pages under `https://svyasauniversity.dhi-edu.com/svyasa_svyasa/`, while you are logged in, and only reads what the portal already shows you:
- **My Attendance:** the attendance table (per subject: code, name, classes held, classes attended), the summary cards, the course and month dropdown text, and, in Calendar View, which classes on each day are Present or Absent.
- **CIA Overall:** per subject, the attendance figure, IA-1, IA-2, the IA total, CIA and total, exactly as printed, plus the semester name.
- **University Exam:** per course, the code, title, grade point, grade and credits, the SGPA / CGPA row if the page has one, and the year, semester and session labels.
- **Your display name in the portal's top bar**, used for one purpose only (see "Different student on the same browser"). The name itself is never stored.

It does not read your password, login form, cookies, student ID (USN), phone number, email or photo, it never opens the Marks Card, and it does not record keystrokes.

## Calendar auto-read
On Calendar View the extension, by default, opens each day that has classes (a click on that day's cell on the page you are looking at) to read Present or Absent. It waits until you have been idle for 2 seconds, leaves at least 450 ms between days, shows its progress with a Stop button, and stops as soon as you click or press a key. It never presses Submit, Save or any other button. Opening a day is what you would do by hand. The extension itself makes no network requests. You can turn this off with **Auto-read calendar days** at the bottom of the panel; with it off, the extension clicks nothing.

## What it stores
Stored in your browser's local extension storage (`chrome.storage.local`) on your device:
- the attendance figures: subject codes and names, classes held and attended, and when they were read;
- a history of those reads (snapshots: held and attended per subject, with the time) and, per subject and date, how many classes were held and whether each was Present or Absent, as read from Calendar View;
- the CIA and University Exam values listed above, as last seen on the page;
- a **random salt and a one-way hash (salted SHA-256) of your display name**, so the extension can notice a different student on the same browser. The name itself is not stored in readable form (the salt sits next to the hash, so it can only be used to check a guess);
- whether the page is showing a filtered view (a short-lived flag);
- your setting **Auto-read calendar days** (on or off).

Nothing is sent anywhere. Saved figures are replaced when the numbers on the attendance page change; if they look very different from the last read, the extension asks before replacing them.

## What it does NOT do
- It does not transmit any data anywhere. It has no server, analytics, advertising or telemetry, and makes no network requests of its own. It loads no remote code, fonts or images.
- It does not sell, share or transfer data to anyone, and uses it only to show you your own attendance and marks.
- It does not submit, save, register, pay or change anything on the portal. It adds a read-only panel to the page; its only clicks on the portal are the calendar day cells described above and, if you press "Open My Attendance", a change of the page address.

## Different student on the same browser
If the display name in the top bar no longer matches the saved hash, the panel asks "Different student detected. Start a new record?" and does not save anything until you answer. Choosing to start a new record removes the previous student's saved data.

## Shared computers
Saved data stays in the browser profile after you log out of the portal, and the popup shows it, until you clear it. Log out and click "Clear saved data" when you are done on a shared computer.

## Your control
**Clear saved data** (panel footer and popup; two clicks to confirm) removes everything listed above except your on/off setting, and does not change anything on the portal. You can also delete all stored data by uninstalling the extension, or at `chrome://extensions` → Vyasa Kit → Details.

## Changes
If this policy changes, the updated version will be posted at the same address with a new date.

## Contact
kalmadisaisiddi@gmail.com
