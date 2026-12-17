# Changelog

## 1.2.0 (2026-12-16)
New
- Panel rebuilt in one dark design system: verdict first ("N of M subjects below 75%"), count tiles, subjects worst first with a code chip, a bar with a fixed 75% line, "−N need" / "+N skip", and one line "Next class: attend +x.x% · miss −x.x%". Open a subject for taken / present / absent, the "→ X%" results and the planner. The panel follows the page: All courses, month, one course, Calendar, CIA Overall, University Exam, and a slim tab on other pages.
- Calendar: a month grid with a dot per class (Present / Absent / not read yet), today outlined, tap a day for its list. Auto-read opens the day cells of your own calendar while you are idle (2 s idle, at least 450 ms apart, stops at your first click or key press; setting "Auto-read calendar days" turns it off).
- CIA Overall and University Exam views. IA-1 / IA-2 as printed ("22.0 /30"), the IA total checked against (IA-1 + IA-2) / 60 × 20, "not published" only for a real dash. University Exam cells are mapped by header position; a row that cannot be mapped says "Couldn't read this row. Check the portal".
- Attendance Book: a read history, change banners, and a salted-hash guard that asks "Different student detected. Start a new record?" when another student logs in on the same browser.
- Toolbar badge: "?" grey (no data or older than 3 days), red count below 75%, amber "!" (one miss would drop a subject below 75%), green "+N" skippable classes; four-line tooltip; ring icon whose arc follows the state. Staleness is re-checked when the popup opens and when a portal page loads (no timers, no new permissions).
- The toolbar popup shows the same view as the panel.
- All Courses: the overall line ("Overall 67.7% · 341 of 504 classes") sits under the headline. A one-line banner above the list says when a full read shows a past correction (present up or down, or held classes down), with the exact change; it is also listed under Recent changes. Expanded rows explain "Attend next".
- New ring logo and icons. No S-VYASA marks.
Changed
- Dark theme only. No gradients, glow or shadows; colour means status only.
- Clear saved data now also removes the read history, calendar records, scores and the guard; the Auto-read setting is kept.
Fixed
- A CIA subject with printed marks (for example "22.0 /30", "13.33") was shown as "not published".
- Returning to a CIA or University Exam page with the same content left the panel on "Reading this page…".
- A comma decimal ("13,33") was read as 1333.
- Attend next / Miss next percentages now always add up to the shown values.
- Updating from a version before 1.2 drops the old unlabelled attendance record (its owner is unknown); the next visit to My Attendance reads it again. Later updates keep your saved data.
- Percentages are truncated everywhere (never rounded up), and the status colours use integer comparisons.
- Present, Absent and not-read days differ by shape as well as colour.
- Clear saved data waits for a write that is already running and stops the page writing it back; it also works when only marks or the history were saved.
- A click from a screen reader or switch now stops the calendar auto-read like a mouse click does.
- Stored calendar records that are malformed are ignored.
- The correction line shows the exact change cut to one decimal (43/59 to 44/59 is +1.6%). It can differ by 0.1 from subtracting the two truncated percentages shown on the bars (72.8% to 74.5%).
Permissions: unchanged (`storage` only, one host path). No network requests, no remote code.
