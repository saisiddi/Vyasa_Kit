# Bunk Calculator for S-VYASA (Unofficial) (Chrome Extension)

> Unofficial student utility. Not affiliated with or endorsed by S-VYASA or the portal provider.

## Quick Install (Chrome/Edge/Brave)

1. Download or clone this repository to your computer.
2. Open your browser extensions page:

- Chrome: `chrome://extensions/`
- Edge: `edge://extensions/`
- Brave: `brave://extensions/`

3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select this project folder (`svyasa-bunk-ext`).
6. Pin the extension from the toolbar if you want quick access.
7. Open the S-VYASA attendance page and use the popup/panel.

A lightweight Chrome extension for S-VYASA students to view subject-wise attendance and estimate attendance impact before skipping classes.

This tool is intended for **responsible academic planning**, not for bypassing institutional rules.

## What It Does

- Reads attendance data from the S-VYASA portal attendance page.
- Calculates overall and subject-wise attendance percentages.
- Shows how many classes can be missed while staying at or above **75%**.
- Shows how many classes must be attended to recover to **75%** if below threshold.
- Shows the effect of one more attended or missed class on each subject (+4.0% in one, +0.9% in another).
- Includes a what-if planner: pick a subject and a number of classes to see the result.
- Displays results in:
  - a right-side in-page panel
  - the extension popup
  - a badge percentage on the extension icon

## How It Works (High Level)

The extension reads the attendance chart's accessibility table on the portal's attendance page. It makes no network requests and injects no page scripts.

No automation is performed on your behalf. It only reads and computes attendance statistics.

## Ethical Use Policy

Use this project ethically and legally.

- Do not use this extension to cheat, impersonate, or misrepresent attendance.
- Do not use it to violate S-VYASA policies, university rules, or local laws.
- Do not attempt to alter portal data, tamper with APIs, or exploit systems.
- Use it only as a planning/awareness aid to make better attendance decisions.

If your institution updates policy requirements, always follow official policy over calculator output.

## Privacy and Data Handling

- Attendance data is stored locally in browser extension storage (`chrome.storage.local`).
- The extension does not include external analytics, telemetry, fonts or any other network requests.
- Data is scoped to your browser profile unless you manually share/export it.

You are responsible for device/browser security and account safety.

## Permissions Used

- `storage`: Save and update attendance values locally.
- Content script on `https://svyasauniversity.dhi-edu.com/svyasa_svyasa/*` only: reads the attendance figures shown on that page and draws the side panel. No other site is accessed.

## Usage

1. Log in to the S-VYASA portal.
2. Navigate to the subject-wise attendance page.
3. Wait a moment for data to load.
4. Check:
   - overall attendance
   - subject-wise status
   - bunk/attend recommendations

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
