// background.js — Vyasa Kit service worker
importScripts('shared.js');

// Badge follows the same rule as the headline (svBadge in shared.js). While the portal shows a filtered
// view, the badge keeps the last full data, greyed, with that said in the tooltip.
function updateBadge(data, view) {
  const filteredFrom = svViewFiltered(view) && data ? data.scrapedAt : undefined;
  const b = svBadge(data && data.subjects, ATTENDANCE_RULE, { filteredFrom });
  chrome.action.setBadgeText({ text: b.text });
  chrome.action.setBadgeBackgroundColor({ color: b.color });
  chrome.action.setTitle({ title: b.title });
}

function refreshBadge() {
  chrome.storage.local.get(['svyasaAttendance', 'svyasaView'], (r) => {
    if (!chrome.runtime.lastError) updateBadge(r.svyasaAttendance, r.svyasaView);
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.svyasaAttendance || changes.svyasaView)) refreshBadge();
});

// Badge text does not survive a browser restart; restore it whenever the worker starts.
refreshBadge();

// The panel's "Open dashboard" button asks us to open the extension's own page (a web page cannot link to it directly).
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'open-dashboard' && sender.id === chrome.runtime.id) chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

// 1.1.x kept one unlabelled attendance record. v1.2 ties the record to a guard (see ledger.js); a record without one
// has an unknown owner, so it is dropped and the next read of My Attendance replaces it.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['svyasaGuard', 'svyasaAttendance'], (r) => {
    if (!chrome.runtime.lastError && r.svyasaAttendance && !r.svyasaGuard) chrome.storage.local.remove(['svyasaAttendance', 'svyasaView']);
  });
});
