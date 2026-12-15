// background.js — S-VYASA Bunk Calculator Service Worker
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
