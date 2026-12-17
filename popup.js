// popup.js — Vyasa Kit popup (loaded after shared.js)

const PORTAL_URL = 'https://svyasauniversity.dhi-edu.com/svyasa_svyasa/#/attendance-angular/attendance/student/subjectwise';
const content = document.getElementById('content');
const updated = document.getElementById('updated');
let rendered = false;
let latest = { data: null, view: null }; // last stored attendance + the content script's view report
svBind(content);
const openBtn = document.getElementById('open-portal');
openBtn.insertAdjacentHTML('beforeend', svIcon('external', 16));

function showMessage(icon, title, hint) {
  content.classList.remove('sv-muted');
  content.innerHTML = `
    <div class="sv-empty">
      <span class="sv-empty-icon" aria-hidden="true">${svIcon(icon, 28)}</span>
      <h2 class="sv-empty-title">${svEsc(title)}</h2>
      <p class="sv-empty-hint">${hint}</p>
    </div>`;
  updated.textContent = '';
}

function render(data, view) {
  content.removeAttribute('aria-busy');
  const subs = svSanitize(data && data.subjects);
  if (subs.length === 0) {
    showMessage('chart', SV_EMPTY.title, SV_EMPTY.hint);
    openBtn.innerHTML = `Open portal${svIcon('external', 16)}`;
    return;
  }
  const rows = svCaptureRows(content);
  content.innerHTML = svAllMode(subs, { animate: !rendered }); // the same view as the in-page panel
  rendered = true;
  svApplyWidths(content);
  svRestoreRows(content, rows);
  const f = svFreshness(data.scrapedAt);
  const filtered = svViewFiltered(view);
  content.classList.toggle('sv-muted', filtered); // verdict muted while a filtered view is on screen
  updated.textContent = filtered ? `Filtered view on the portal. Showing your last full read from ${svWhen(data.scrapedAt)}.` : f.label;
  openBtn.innerHTML = `${f.stale || filtered ? 'Refresh in portal' : 'Open portal'}${svIcon('external', 16)}`;
}

const draw = () => render(latest.data, latest.view);

try { chrome.runtime.sendMessage({ type: 'vk-recheck' }); } catch (_) { /* the toolbar badge is refreshed next time */ }

chrome.storage.local.get(['svyasaAttendance', 'svyasaView'], (result) => {
  if (chrome.runtime.lastError) {
    content.removeAttribute('aria-busy');
    showMessage('alert', 'Could not load data', 'Reopen this popup. If it keeps happening, reload the extension.');
    return;
  }
  latest = { data: result.svyasaAttendance || null, view: result.svyasaView || null };
  draw();
});

// Live update while the popup is open
function handleStorageChange(changes, area) {
  if (area !== 'local' || !(changes.svyasaAttendance || changes.svyasaView)) return;
  if (changes.svyasaAttendance) latest.data = changes.svyasaAttendance.newValue || null;
  if (changes.svyasaView) latest.view = changes.svyasaView.newValue || null;
  draw();
}
chrome.storage.onChanged.addListener(handleStorageChange);
window.addEventListener('pagehide', () => chrome.storage.onChanged.removeListener(handleStorageChange));

document.getElementById('open-portal').addEventListener('click', () => {
  chrome.tabs.create({ url: PORTAL_URL });
});

document.getElementById('clear-note').textContent = SV_CLEAR_NOTE;
svBindClear(document.getElementById('clear-data'), svClearData);
document.getElementById('version-footer').textContent += ` · ${svVersion()}`;
