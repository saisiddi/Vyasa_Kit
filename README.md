# Vyasa Kit (Unofficial) (Chrome Extension)

> Unofficial student utility. Not affiliated with or endorsed by S-VYASA or the portal provider.

## Quick Install (Chrome/Edge/Brave)

1. Download or clone this repository to your computer.
2. Open your browser extensions page:

- Chrome: `chrome://extensions/`
- Edge: `edge://extensions/`
- Brave: `brave://extensions/`

3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select this project folder (`Vyasa_Kit`).
6. Pin the extension from the toolbar if you want quick access.
7. Open the S-VYASA attendance page and use the popup/panel.

A lightweight Chrome extension for S-VYASA students to view subject-wise attendance and estimate attendance impact before skipping classes.

This tool is intended for **responsible academic planning**, not for bypassing institutional rules.

## What It Does

- **My Attendance:** "N of M subjects below 75%", every subject worst first with how many classes you need to attend or can skip (per subject, integer arithmetic), "Next class: attend +x.x% · miss −x.x%", and a what-if planner.
- **Month and course views**, and a **Calendar** with Present / Absent per class. By default it opens the day cells for you while you are idle (stops at your first click or key press; setting "Auto-read calendar days" turns it off).
- **CIA Overall** (IA-1, IA-2, IA total as printed; "not published" only for a dash) and **University Exam** (grades, grade points, credits, SGPA when published).
- A **toolbar badge**: red count below 75%, amber "!" (a miss would drop one below), green "+N" skippable classes, grey "?" (no data or older than 3 days), with a tooltip.
- Everything shows in a right-side panel (dark theme), the popup and the toolbar icon.

## How It Works (High Level)

A content script reads the tables the portal already shows on the page you are viewing. It makes no network requests and injects no page scripts. The only clicks it makes on the portal are the calendar day cells of your own calendar (see above); it never submits or saves anything.

## Ethical Use Policy

Use this project ethically and legally.

- Do not use this extension to cheat, impersonate, or misrepresent attendance.
- Do not use it to violate S-VYASA policies, university rules, or local laws.
- Do not attempt to alter portal data, tamper with APIs, or exploit systems.
- Use it only as a planning/awareness aid to make better attendance decisions.

If your institution updates policy requirements, always follow official policy over calculator output.

## Privacy and Data Handling

- Stored locally in `chrome.storage.local`: attendance figures and read history, per-date Present/Absent, CIA and University Exam values, a random salt plus a salted SHA-256 hash of your display name (used only to notice a different student on the same browser), and the setting "Auto-read calendar days". The name itself is never stored.
- No analytics, telemetry, remote fonts or any other network requests.
- "Clear saved data" (panel footer and popup) removes all of it except the setting. See `PRIVACY.md`.

## Permissions Used

- `storage`: save what is read, locally.
- Content script on `https://svyasauniversity.dhi-edu.com/svyasa_svyasa/*` only. No `host_permissions`, `tabs`, `alarms` or `scripting`.

## Usage

1. Log in to the S-VYASA portal.
2. Navigate to the subject-wise attendance page.
3. Wait a moment for data to load.
4. Check:
   - how many subjects are below 75%
   - each subject's need/skip number and next-class effect

## Accuracy Notes

- Calculations are based on detected present/total class counts.
- If portal structure or API contracts change, parsing may temporarily break.
- Treat outputs as guidance, and verify with official records when needed.

## Formula Reference

Target attendance is fixed at **75%**.

- If currently above target:
  - Maximum additional classes you can miss:
  - `b <= present / 0.75 - total`
- If currently below target:
  - Minimum additional classes you must attend:
  - `a >= (0.75 * total - present) / 0.25`

## Disclaimer

This is an unofficial student utility and is not affiliated with S-VYASA or the portal provider.

Use at your own discretion and at your own risk.

## Contributing

Contributions are welcome for:

- parser reliability improvements
- UI improvements
- bug fixes and compatibility updates

Please keep contributions aligned with the ethical-use policy above.
