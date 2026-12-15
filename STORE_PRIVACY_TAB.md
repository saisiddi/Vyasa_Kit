# Chrome Web Store — Privacy practices tab

Privacy policy URL: `https://saisiddi.github.io/<repo-name>/privacy.html` (see commands at the bottom).

## Single purpose
Show S-VYASA students their attendance percentage and how many classes they can skip, or must attend, to stay at the 75% requirement, using the figures already displayed on the S-VYASA student portal.

## Permission justifications
**storage** — Saves the attendance figures read from the portal in `chrome.storage.local` so the toolbar popup and badge can show them without reopening the portal. Data never leaves the device.

**Host access (content script match `https://svyasauniversity.dhi-edu.com/svyasa_svyasa/*`; no `host_permissions` requested)** — Reads the attendance chart's data table on the student's own My Attendance page and draws the calculator panel on that page. The extension runs on this one path only, makes no network requests, and does not modify portal data.

**Remote code** — No. All code ships in the package. (No `web_accessible_resources`, no page-script injection.)

Not requested: `tabs`, `activeTab`, `cookies`, `scripting`, `<all_urls>`. (The popup's "Open portal" button uses `chrome.tabs.create`, which needs no permission.)

## Data usage checkboxes
- **Website content: CHECK.**
- Everything else (PII, health, financial, authentication, personal communications, location, web history, user activity): leave unchecked.

Why "Website content": the extension reads text from a web page (attendance counts and course names) and keeps it. It stays on the device and is never transmitted, and Chrome may not even count local-only data as "collected", but I could not verify the current wording of that rule. Disclosing it costs nothing and removes any mismatch if a reviewer reads the code. Do not check PII: no names, IDs or credentials are read. (The policy tells users that dropdown text may be stored as a subject name.)

## Certifications (all true; tick all three)
1. I do not sell or transfer user data to third parties, outside of the approved use cases.
2. I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
3. I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Enable GitHub Pages (not run; you run it)
```
git init && git add -A && git commit -m "Bunk Calculator"
gh repo create <repo-name> --public --source=. --push
gh api -X POST repos/saisiddi/<repo-name>/pages -f "source[branch]=main" -f "source[path]=/docs"
```
Final URL: `https://saisiddi.github.io/<repo-name>/privacy.html` (live after ~1-2 min; open it to confirm before pasting).
Note: a public repo publishes all source files and the email in `PRIVACY.md`. Add a `.gitignore` for `dist/` and `EXTENSION_AUDIT.md` first if you don't want those public.

## Data retention and control (matches PRIVACY.md and docs/privacy.html)
- Saved attendance data (`chrome.storage.local`, keys `svyasaAttendance` and `svyasaView`) is **replaced when the numbers change** and otherwise **stays until the student clears it**.
- To clear: **Clear saved data** in the toolbar popup (two-step confirm), or uninstall.
- Shared computers: the extension cannot tell when a different student logs in; the student must log out of the portal and clear saved data. This is stated in the popup, the privacy policy and the listing.
