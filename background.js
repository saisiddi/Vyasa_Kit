// background.js — Vyasa Kit service worker
importScripts('shared.js', 'badge.js');

function updateBadge(data, view) {
  const b = svBadgeState(data, view, Date.now());
  chrome.action.setBadgeText({ text: b.text });
  chrome.action.setBadgeBackgroundColor({ color: b.color });
  chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  chrome.action.setTitle({ title: b.title });
  chrome.action.setIcon({ path: { 16: `icons/badge-${b.iconKey}-16.png`, 32: `icons/badge-${b.iconKey}-32.png` } });
}

function refreshBadge() {
  chrome.storage.local.get(['svyasaAttendance', 'svyasaView'], (r) => {
    if (!chrome.runtime.lastError) updateBadge(r.svyasaAttendance, r.svyasaView);
  });
}

// A filtered view never changes the badge, so only a new full read (svyasaAttendance) triggers an update.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.svyasaAttendance) refreshBadge();
});

// The 3-day stale rule has no timer: it is re-checked when the popup opens and when a portal page loads (each sends one message).
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id === chrome.runtime.id && msg && msg.type === 'vk-recheck') refreshBadge();
});

// Badge text does not survive a browser restart, and the 3-day stale rule needs a clock tick: both run at worker start.
refreshBadge();
// 1.1.x kept one unlabelled attendance record. v1.2 ties the record to a guard (see ledger.js); a record without one
// has an unknown owner, so it is dropped and the next read of My Attendance replaces it.
chrome.runtime.onInstalled.addListener((d) => {
  // only when updating from before 1.2: later updates keep the saved record
  const [maj, min] = String(d && d.previousVersion || '0.0').split('.').map(Number);
  if (!d || d.reason !== 'update' || !(maj < 1 || (maj === 1 && min < 2))) return;
  chrome.storage.local.get(['svyasaGuard', 'svyasaAttendance'], (r) => {
    if (!chrome.runtime.lastError && r.svyasaAttendance && !r.svyasaGuard) chrome.storage.local.remove(['svyasaAttendance', 'svyasaView']);
  });
});
