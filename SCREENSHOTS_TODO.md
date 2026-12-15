# Screenshots (superseded: `store/screenshot-1..5.png` are now generated from synthetic data by `tools/demo/`)

Size: **1280x800**, PNG or JPEG, no alpha. Use the real extension on the real portal, but with **synthetic or blurred data**: blur or crop out your name, USN, photo, email and phone, and ideally use a test dataset (edit numbers in DevTools only for the screenshot, never in the stored data). Do not fake the extension UI.

The existing `store/screenshot-1..3.png` and `promo-440x280.png` are designed mock-ups: replace them.

| # | Screen | Must be on screen |
|---|---|---|
| 1 | **Popup with a subject below 75%** | Toolbar popup open over the portal. Headline "Do not skip: <subject> needs N more classes to reach 75%", the "Data read from the portal at <time>" line (fresh, not stale), the threshold ruler, the subject list with one red subject. |
| 2 | **In-page panel** | Portal My Attendance page with the panel on the right and the chart visible. Panel shows the verdict, ruler and subject rows; the "Live" chip and Refresh button visible; portal header blurred. |
| 3 | **What-if row open** | One subject expanded: stepper at 3 classes, "Skip 3 classes" and "Attend 3 classes" results visible, plus "Attend next / Miss next" impact chips. |
| 4 | **Per-subject warning headline** | Close view of the verdict card where overall is healthy but one subject is below: headline "Do not skip…", the "Overall:" secondary line, and the "Rule: 75% per subject (confirmed)" note at the bottom. Toolbar badge (red number) visible in the browser frame if possible. |
| 5 | **Empty / unsupported-page state** | Popup with "No data yet — Open the portal and go to My Attendance", or the panel's "Waiting for attendance data…" state. |

Tips: dark browser theme off; 100% zoom; crop to 1280x800 without upscaling; one short caption per screenshot is optional.

## Small promo tile (440x280, required)
- Background: the extension's maroon/near-black palette (from `panel.css`).
- Centre: the extension icon and the words "Bunk Calculator" and "for S-VYASA (Unofficial)".
- One line: "Know before you skip."
- No student data, no university logo, no portal screenshot. Keep text legible at 220x140.

## Marquee (1400x560, optional)
Same design, wider. Skip unless you want featuring.
