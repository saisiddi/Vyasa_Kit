/**
 * S-VYASA Bunk Calculator — Content Script (loaded after shared.js)
 * Reads the hidden Google Charts accessibility table on the attendance page.
 */

// ── State ──────────────────────────────────────────────────────────
let attendanceData = null;
let isLive = false; // true once data was read from this page load (not just the cache)
let panelEl = null;
let toggleEl = null;
let isPanelOpen = window.innerWidth >= 900; // don't cover a narrow portal by default
let domObserver = null;
let scrapeTimer = null;
let noteTimer = null;
let scanNote = '';
let hasAnimated = false;
let currentView = 'all'; // what My Attendance is showing; only 'all' may update stored data
let reading = null; // null | 'reading' | 'failed': shown at once when a dropdown changes, so the panel never looks stale
let lastRows = 0; // table rows seen on the last read (for the Details line)
let viewData = null; // read-only: what the visible filtered table shows right now. Never written to storage.
const clearGate = svClearGate(); // set when saved data is cleared; stops the page re-saving until reload or Refresh
let pendingData = null; // a new full read that looks different from the stored one, awaiting the student's OK

function teardownOnInvalidContext() {
  clearTimeout(scrapeTimer);
  if (domObserver) {
    domObserver.disconnect();
    domObserver = null;
  }
}

function isExtensionContextAlive() {
  try {
    return typeof chrome !== 'undefined' && !!chrome.runtime?.id;
  } catch (_) {
    return false;
  }
}

function safeStorageSet(value) {
  if (!isExtensionContextAlive()) return teardownOnInvalidContext();
  try {
    chrome.storage.local.set(value, () => void chrome.runtime?.lastError);
  } catch (err) {
    if (String(err).includes('Extension context invalidated')) return teardownOnInvalidContext();
    throw err;
  }
}

function safeStorageGet(key, onDone) {
  if (!isExtensionContextAlive()) {
    teardownOnInvalidContext();
    return onDone({});
  }
  try {
    chrome.storage.local.get(key, (result) => onDone(chrome.runtime?.lastError ? {} : result || {}));
  } catch (err) {
    if (String(err).includes('Extension context invalidated')) {
      teardownOnInvalidContext();
      return onDone({});
    }
    throw err;
  }
}

/** Single entry point for new data: skips no-op updates so we never loop render → scrape → render. */
function commit(data, live) {
  const prev = attendanceData;
  const same = prev && JSON.stringify(prev.subjects) === JSON.stringify(data.subjects);
  const becameLive = live && !isLive;
  if (live) isLive = true;
  // Unchanged re-read: keep the original read time, so "read at" stays honest about how old the numbers are.
  if (same && !becameLive) return false;

  attendanceData = data;
  if (!clearGate.isBlocked()) safeStorageSet({ svyasaAttendance: data });
  renderPanel();
  return true;
}

// ── DOM scraper ────────────────────────────────────────────────────
/**
 * <div aria-label="A tabular representation of the data in the chart.">
 *   <table><thead><tr><th></th><th># of Classes Taken</th><th># of Classes Present</th></tr></thead>
 *   <tbody><tr><td>EC</td><td>16</td><td>5</td></tr>…
 */
function scrapeDOM() {
  const table = document
    .querySelector('div[aria-label="A tabular representation of the data in the chart."]')
    ?.querySelector('table');
  if (!table) return null;

  const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim().toLowerCase());
  let takenIdx = -1;
  let presentIdx = -1;
  headers.forEach((h, i) => {
    if (/taken|conducted|total/.test(h)) takenIdx = i;
    if (/present|attended/.test(h)) presentIdx = i;
  });
  if (takenIdx === -1) takenIdx = 1; // fallback to the known layout
  if (presentIdx === -1) presentIdx = 2;

  const nameMap = buildNameMap();
  const raw = [];
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = row.querySelectorAll('td');
    if (cells.length <= Math.max(takenIdx, presentIdx)) continue;
    const code = cells[0].textContent.trim();
    if (!code) continue;
    raw.push({
      code,
      name: nameMap[code.toUpperCase()] || code,
      total: parseInt(cells[takenIdx].textContent, 10),
      present: parseInt(cells[presentIdx].textContent, 10),
    });
  }

  const subjects = svSanitize(raw); // rejects NaN, total <= 0 and clamps present <= total
  return subjects.length ? { subjects, source: 'dom', scrapedAt: Date.now() } : null;
}

/** Map subject abbreviation → full name using the page's course dropdown. */
function buildNameMap() {
  const map = {};
  let options = document.querySelectorAll('app-subject-wise-attendance mat-option, app-subject-wise-attendance option');
  if (options.length === 0) options = document.querySelectorAll('select option, .mat-option-text');

  options.forEach((opt) => {
    const text = opt.textContent.trim();
    if (!text || /^all( courses)?$/i.test(text)) return;
    const words = text.split(/\s+/);
    const long = words.filter((w) => w.length > 2).map((w) => w[0].toUpperCase()).join('').slice(0, 6);
    const all = words.map((w) => w[0]).join('').toUpperCase();
    if (long) map[long] = text;
    if (all) map[all] = text;
  });
  return map;
}

const isFilteredView = (v) => v === 'month' || v === 'course-by-month';

/** Tell the popup and badge (other contexts) whether a filtered view is on screen. */
function reportView() {
  if (clearGate.isBlocked()) return;
  safeStorageSet({ svyasaView: { filtered: isFilteredView(currentView), view: currentView, at: Date.now() } });
}

/** Update the in-memory view state; re-render when the view or the visible filtered table changed. */
function setView(view, vd = null) {
  const viewChanged = view !== currentView;
  const dataChanged = JSON.stringify(vd) !== JSON.stringify(viewData);
  viewData = vd;
  if (viewChanged) {
    currentView = view;
    reportView();
  }
  if (viewChanged || dataChanged) renderPanel();
}

// Read until stable (two matching reads of the table the dropdowns ask for), then scan. `loud`: the student changed a dropdown.
const settler = svCreateSettler({ sig: () => svSignature(document), ready: () => svViewReady(document) });
let loudSince = null; // when the student's last dropdown change began waiting; unrelated page mutations must not cancel or extend it
function settleScan(loud) {
  if (clearGate.isBlocked()) return;
  if (loud) { loudSince = Date.now(); reading = 'reading'; renderPanel(); }
  settler(
    () => { const was = loudSince !== null; loudSince = null; reading = null; scanNow(); if (was) renderPanel(); },
    () => { if (loudSince !== null) { loudSince = null; reading = 'failed'; renderPanel(); } },
    loudSince === null ? undefined : loudSince,
  );
}

function scanNow(explicit = false) {
  if (explicit) clearGate.release();
  // After "Clear saved data" the page must not read itself back in until a reload or an explicit Refresh.
  if (clearGate.isBlocked()) return { found: false, changed: false, view: currentView, blocked: true };
  const before = svReadViewState(document);
  lastRows = before.labels.length;
  const view = svDetectView(before);
  // Filtered views: read the visible table for display only (never stored). Reject it if a dropdown changed meanwhile.
  const vd = isFilteredView(view) ? svReadViewData(document, before) : null;
  if (svViewKey(svReadViewState(document)) !== svViewKey(before)) return { found: false, changed: false, view: 'changed' };
  setView(view, vd);
  if (view !== 'all') return { found: false, changed: false, view };

  const data = scrapeDOM();
  // The selects re-render the table in place; if one changed while we parsed, the rows may belong to another view.
  if (svViewKey(svReadViewState(document)) !== svViewKey(before)) return { found: false, changed: false, view: 'changed' };
  if (!data) return { found: false, changed: false, view };

  if (svGuard(attendanceData?.subjects, data.subjects) !== 'ok') {
    const isNew = JSON.stringify(pendingData?.subjects) !== JSON.stringify(data.subjects);
    pendingData = data;
    if (isNew) renderPanel();
    return { found: true, changed: false, view, pending: true };
  }
  pendingData = null;
  return { found: true, changed: commit(data, true), view };
}

function startDOMWatcher() {
  if (domObserver) domObserver.disconnect();

  domObserver = new MutationObserver((mutations) => {
    // Ignore our own panel's re-renders, otherwise render → mutation → scrape → render loops forever.
    const own = (n) => (panelEl && panelEl.contains(n)) || (toggleEl && toggleEl.contains(n));
    if (mutations.every((m) => own(m.target))) return;
    clearTimeout(scrapeTimer);
    scrapeTimer = setTimeout(() => settleScan(false), 250);
  });
  // characterData: the table's numbers can change in place without any node being added or removed
  domObserver.observe(document.body, { childList: true, subtree: true, characterData: true });

  setTimeout(() => settleScan(false), 800); // data may already be rendered
}

// ── Panel markup ───────────────────────────────────────────────────
function headerHTML(withActions) {
  const sourceChip = isLive
    ? `<span class="sv-source sv-source-live">Live</span>`
    : `<span class="sv-source">Saved ${svAgo(attendanceData?.scrapedAt)}</span>`;
  return `
    <header class="sv-header">
      <div class="sv-header-top">
        <div>
          <h1 class="sv-title">Bunk Calc</h1>
          <div class="sv-subtitle">S-VYASA University · by Kalmadi Saisiddi</div>
        </div>
        ${withActions
          ? `<div class="sv-header-actions">${sourceChip}
               <button class="sv-icon-btn" id="sv-refresh" type="button" aria-label="Refresh: re-read attendance from this page">${svIcon('refresh', 20)}<span>Refresh</span></button>
             </div>`
          : ''}
      </div>
      ${withActions ? `<div class="sv-header-meta" id="sv-fresh">${svEsc(svFreshness(attendanceData?.scrapedAt).label)}</div>
      <div class="sv-header-meta" id="sv-note" role="status" aria-live="polite">${svEsc(scanNote)}</div>` : ''}
    </header>`;
}

/** Filtered-view and "numbers look different" notices; both mute the verdict (see renderPanel). */
function noticeHTML() {
  const parts = [];
  const state = svReadViewState(document);
  const viewing = svViewingText(state);
  // Always say what the page is showing; on non-attendance pages (no dropdowns) stay quiet.
  if (viewing) parts.push(`<div class="sv-viewing" role="status">${svEsc(viewing)}</div>`);
  else if (/attendance/i.test(location.hash)) parts.push('<div class="sv-viewing" role="status">Viewing: unsupported view (dropdowns not found)</div>');
  if (reading === 'reading') parts.push('<div class="sv-notice" role="status">Reading selected view…</div>');
  if (reading === 'failed') parts.push('<div class="sv-notice" role="alert">Could not read this view. Press F5 and try again.</div>');
  if (isFilteredView(currentView)) {
    parts.push(`<div class="sv-notice" role="status">${attendanceData
      ? `Filtered view: showing your last full data from ${svEsc(svWhen(attendanceData.scrapedAt))}.`
      : 'Filtered view: set the dropdowns to "all" to read your attendance.'}</div>`);
  }
  if (isFilteredView(currentView) && viewData) {
    parts.push(svViewSectionHTML(viewData, svMatchSubject(viewData.courseName, svSanitize(attendanceData?.subjects)), attendanceData?.scrapedAt));
  }
  if (pendingData) {
    parts.push(`<div class="sv-notice sv-notice-ask" role="alert">
      <p>These numbers look different from your last read (a correction, or a different student). Use the new numbers?</p>
      <button class="sv-btn" id="sv-accept" type="button">Use the new numbers</button></div>`);
  }
  return parts.join('');
}

/** Collapsed, read-only: version, detected view type, table rows, matched subject key. */
function detailsHTML() {
  const m = viewData && currentView === 'course-by-month' ? svMatchSubject(viewData.courseName, svSanitize(attendanceData?.subjects)) : null;
  const key = m && m.kind === 'unique' ? (m.sub.code || m.sub.name) : '';
  return `<details class="sv-details"><summary>Details</summary><p>${svEsc(svDetailsText({ version: svVersion(), view: currentView, rows: lastRows, match: key }))}</p></details>`;
}

function buildPanelHTML() {
  const subs = svSanitize(attendanceData?.subjects);
  if (subs.length === 0) {
    return `
      ${headerHTML(false)}
      <div class="sv-empty">
        <div class="sv-empty-icon" aria-hidden="true">${svIcon('chart', 28)}</div>
        <h2 class="sv-empty-title">${clearGate.isBlocked() ? SV_EMPTY.title : 'Waiting for attendance data…'}</h2>
        <p class="sv-empty-hint">${clearGate.isBlocked()
          ? SV_EMPTY.hint
          : 'The extension reads the chart on <strong>My Attendance</strong>. Open that page and your numbers appear within a few seconds.'}</p>
        ${clearGate.isBlocked() ? '<button class="sv-btn" id="sv-refresh" type="button">Read this page again</button>' : ''}
        <button class="sv-btn" id="sv-goto" type="button">Open My Attendance ${svIcon('right', 16)}</button>
      </div>
      ${noticeHTML()}
      <div id="sv-note" class="sv-note" role="status" aria-live="polite">${svEsc(scanNote)}</div>
      ${detailsHTML()}`;
  }
  return `
    ${headerHTML(true)}
    ${noticeHTML()}
    ${svReportHTML(subs, { animate: !hasAnimated })}
    <footer class="sv-footer">
      <div class="sv-clear">
        <button class="sv-btn sv-btn-quiet" id="sv-clear" type="button"></button>
        <p class="sv-hint">${svEsc(SV_CLEAR_NOTE_SHORT)}</p>
      </div>
      Unofficial · not affiliated with S-VYASA · ${svEsc(svVersion())}
      ${detailsHTML()}
    </footer>`;
}

/** Course view with one unique match: mark that subject's card in "By subject" and open it (display only). */
function highlightSelected() {
  if (currentView !== 'course-by-month' || !viewData) return;
  const m = svMatchSubject(viewData.courseName, svSanitize(attendanceData?.subjects));
  if (m.kind !== 'unique') return;
  const key = m.sub.code || m.sub.name;
  const row = Array.from(panelEl.querySelectorAll('.sv-row')).find((r) => r.dataset.k === key);
  if (!row) return;
  row.classList.add('sv-selected');
  if (!row.classList.contains('sv-open')) {
    row.classList.add('sv-open');
    row.querySelector('.sv-row-btn')?.setAttribute('aria-expanded', 'true');
    const plan = row.querySelector('.sv-plan');
    if (plan) plan.hidden = false;
  }
}

// ── Panel DOM lifecycle ────────────────────────────────────────────
function setNote(text) {
  scanNote = text;
  const el = document.getElementById('sv-note');
  if (el) el.textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    scanNote = '';
    const n = document.getElementById('sv-note');
    if (n) n.textContent = '';
  }, 4000);
}

function renderPanel() {
  if (!panelEl) return;
  const rows = svCaptureRows(panelEl);
  const scroll = panelEl.scrollTop;
  const detailsOpen = !!panelEl.querySelector('.sv-details[open]');
  panelEl.innerHTML = buildPanelHTML();
  if (detailsOpen) panelEl.querySelectorAll('.sv-details').forEach((d) => { d.open = true; });
  svApplyWidths(panelEl);
  svRestoreRows(panelEl, rows); // keep open what-if rows and their class counts
  panelEl.scrollTop = scroll;
  panelEl.classList.toggle('sv-muted', isFilteredView(currentView) || !!pendingData);
  document.getElementById('sv-accept')?.addEventListener('click', () => {
    const d = pendingData;
    pendingData = null;
    if (d) commit(d, true);
    renderPanel();
  });
  highlightSelected();
  if (attendanceData) hasAnimated = true; // entrance plays once, not on every refresh

  document.getElementById('sv-refresh')?.addEventListener('click', () => {
    const r = scanNow(true); // an explicit Refresh is allowed to save again
    setNote(r.pending ? 'These numbers differ from your last read. See the question above.'
      : isFilteredView(r.view) ? 'Filtered view: set the dropdowns to "all" to refresh.'
      : !r.found ? 'No attendance chart on this page'
      : r.changed ? 'Re-read: numbers updated'
      : 'Re-read: unchanged on this page. Reload the page to fetch the latest from the portal.');
  });
  const clearBtn = document.getElementById('sv-clear');
  if (clearBtn) svBindClear(clearBtn, svClearData); // same two-step control and clear action as the popup
  document.getElementById('sv-goto')?.addEventListener('click', () => {
    clearGate.release(); // the student chose to read again
    window.location.hash = '#/attendance-angular/attendance/student/subjectwise';
    setNote('Opening My Attendance…');
  });
}

function applyOpenState() {
  panelEl.classList.toggle('sv-panel-hidden', !isPanelOpen);
  toggleEl.classList.toggle('sv-panel-hidden', !isPanelOpen);
  toggleEl.setAttribute('aria-expanded', String(isPanelOpen));
  toggleEl.setAttribute('aria-label', isPanelOpen ? 'Hide bunk calculator' : 'Show bunk calculator');
  toggleEl.innerHTML = svIcon(isPanelOpen ? 'right' : 'left', 20);
  panelEl.inert = !isPanelOpen; // hidden panel must not be tabbable
}

function togglePanel() {
  isPanelOpen = !isPanelOpen;
  applyOpenState();
}

function createPanel() {
  panelEl = document.createElement('aside');
  panelEl.id = 'sv-panel';
  panelEl.className = 'sv-root';
  panelEl.setAttribute('aria-label', 'Bunk calculator');
  panelEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPanelOpen) {
      togglePanel();
      toggleEl.focus();
    }
  });

  toggleEl = document.createElement('button');
  toggleEl.id = 'sv-toggle';
  toggleEl.type = 'button';
  toggleEl.addEventListener('click', togglePanel);

  svBind(panelEl);
  document.body.append(panelEl, toggleEl);
  applyOpenState();
  renderPanel();
}

// ── Bootstrap ──────────────────────────────────────────────────────
function init() {
  if (document.getElementById('sv-panel')) return; // never mount twice
  safeStorageGet('svyasaAttendance', (result) => {
    const cached = result.svyasaAttendance;
    if (cached && svSanitize(cached.subjects).length) attendanceData = cached;
    createPanel();
    startDOMWatcher();
  });

  setInterval(() => {
    const el = document.getElementById('sv-fresh');
    if (el && attendanceData) el.textContent = svFreshness(attendanceData.scrapedAt).label;
    if (isFilteredView(currentView)) reportView(); // keeps the popup and badge from timing the report out
  }, 30000);
  // "Clear saved data" in the popup (or another tab): drop everything held in memory and stay empty until reload or Refresh.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !clearGate.onChange(changes)) return;
      attendanceData = null;
      pendingData = null;
      isLive = false;
      currentView = 'all';
      renderPanel();
    });
  } catch (_) { /* context invalidated: the page keeps its last render */ }
  window.addEventListener('pagehide', () => !clearGate.isBlocked() && safeStorageSet({ svyasaView: { filtered: false, view: 'all', at: Date.now() } }));

  // A dropdown change re-renders the table in place: re-read after it settles (twice, the chart redraws late).
  document.addEventListener('change', (e) => {
    if (e.target && e.target.tagName === 'SELECT') settleScan(true);
  }, true);

  // Angular SPA navigation: re-scan once the new view has rendered.
  window.addEventListener('hashchange', () => setTimeout(() => settleScan(false), 800));
}

if (document.body) {
  init();
} else {
  const obs = new MutationObserver(() => {
    if (document.body) {
      obs.disconnect();
      init();
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
}
