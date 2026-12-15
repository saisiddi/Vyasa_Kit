// detect-view.js — which view of My Attendance is on screen, and a guard against suspicious new numbers.
// Pure (no chrome.* calls); loaded before content.js and by tests. The two <select>s re-render the table in
// place: a course filter makes a per-month table (row labels are month names, first header still says "Months"),
// a month filter keeps subject rows but with that month's counts. Only the "all" view may update stored data.

const SV_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const svIsMonthName = (t) => SV_MONTHS.includes(String(t).trim().toLowerCase());

function svSelectedText(sel) {
  const opts = Array.from(sel.options || []);
  const o = opts[sel.selectedIndex];
  return String((o && o.textContent) || sel.value || '').trim();
}

/** Read the facts detectView needs from the page. Small and DOM-only so tests can fake it. */
function svReadViewState(doc) {
  const root = doc.querySelector('app-subject-wise-attendance') || doc;
  let found = Array.from(root.querySelectorAll('select'));
  if (!found.length && root !== doc) found = Array.from(doc.querySelectorAll('select')); // dropdowns may sit outside the app element
  const selects = found.map((sel) => ({
    index: sel.selectedIndex,
    value: String(sel.value ?? '').trim().toLowerCase(),
    text: svSelectedText(sel),
    selected: svSelectedText(sel).toLowerCase(),
    options: Array.from(sel.options || []).map((o) => String(o.textContent).trim().toLowerCase()),
  }));
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  const labels = table
    ? Array.from(table.querySelectorAll('tbody tr')).map((r) => String(r.querySelector('td')?.textContent ?? '').trim()).filter(Boolean)
    : [];
  return { selects, labels };
}

/** The month select is found by its option contents ("all" plus month names), never by position. */
function svFindSelects(state) {
  const month = state.selects.find((s) => {
    const rest = s.options.filter((o) => o !== 'all');
    return s.options.includes('all') && rest.length > 0 && rest.every(svIsMonthName);
  });
  const course = state.selects.find((s) => s !== month && s.options.length > 0);
  return { month, course };
}

/** -> 'all' | 'month' | 'course-by-month' | 'unsupported' | 'empty' */
function svDetectView(state) {
  const { month, course } = svFindSelects(state);
  if (!month || !course || !month.selected) return 'unsupported';
  if (state.labels.length === 0) return 'empty';
  // Primary signal: month names as row labels can only be a per-month table for one course.
  if (state.labels.every(svIsMonthName)) return 'course-by-month';
  return month.selected === 'all' ? 'all' : 'month';
}

/** Stable string of both selects' values, to reject a parse if either changed while it ran. */
function svViewKey(state) {
  const { month, course } = svFindSelects(state);
  return JSON.stringify([month && [month.value, month.selected], course && [course.value, course.selected]]);
}

/** Compare a new full read with the stored one. 'ok' | 'decrease' | 'set-changed'. */
function svGuard(prevSubjects, newSubjects) {
  if (!Array.isArray(prevSubjects) || prevSubjects.length === 0) return 'ok';
  const key = (s) => s.code || s.name;
  const prev = new Map(prevSubjects.map((s) => [key(s), s]));
  const next = new Map(newSubjects.map((s) => [key(s), s]));
  if (prev.size !== next.size || [...next.keys()].some((k) => !prev.has(k))) return 'set-changed';
  for (const [k, n] of next) {
    const p = prev.get(k);
    if (n.total < p.total || n.present < p.present) return 'decrease';
  }
  return 'ok';
}

// ── Read-only view data (v1.1.8) ───────────────────────────────────
// What the visible filtered table says, for display only. Never stored, never used for the verdict, badge or popup.

/** Percentage with one decimal, truncated with integers so it is never rounded up. "–" when nothing was taken. */
function svPctDown(present, taken) {
  if (!(taken > 0) || !(present >= 0)) return '–';
  const n = present * 1000;
  return ((n - (n % taken)) / taken / 10).toFixed(1) + '%';
}

/** The month card totals (Taken / Present / Absent / Not Applicable) if the page's cards can be read; else null. */
function svParseCards(doc) {
  const out = {};
  for (const el of Array.from(doc.querySelectorAll('.summary-card-item'))) {
    const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    const num = text.match(/\d+/);
    if (!num) continue;
    const key = /not\s*applicable/i.test(text) ? 'notApplicable' : /absent/i.test(text) ? 'absent' : /taken/i.test(text) ? 'taken' : /present/i.test(text) ? 'present' : null;
    if (key && !(key in out)) out[key] = parseInt(num[0], 10);
  }
  return Number.isFinite(out.taken) && Number.isFinite(out.present) ? out : null;
}

/** For a month or course-by-month view: {view, courseName, monthName, rows:[{label,taken,present}], cards}. Else null. */
function svReadViewData(doc, state = svReadViewState(doc)) {
  const view = svDetectView(state);
  if (view !== 'month' && view !== 'course-by-month') return null;
  const { month, course } = svFindSelects(state);
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  if (!table) return null;
  const heads = Array.from(table.querySelectorAll('thead th')).map((th) => String(th.textContent).trim().toLowerCase());
  let ti = -1, pi = -1;
  heads.forEach((h, i) => { if (/taken|conducted|total/.test(h)) ti = i; if (/present|attended/.test(h)) pi = i; });
  if (ti === -1) ti = 1;
  if (pi === -1) pi = 2;
  const rows = [];
  for (const tr of table.querySelectorAll('tbody tr')) {
    const td = tr.querySelectorAll('td');
    if (td.length <= Math.max(ti, pi)) continue;
    const label = String(td[0].textContent).trim();
    const taken = parseInt(td[ti].textContent, 10);
    const present = parseInt(td[pi].textContent, 10);
    if (!label || !Number.isFinite(taken) || !Number.isFinite(present) || taken < 0 || present < 0 || present > taken) continue;
    rows.push({ label, taken, present });
  }
  const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  return {
    view,
    courseName: view === 'course-by-month' ? course.text : '',
    monthName: view === 'month' ? cap(month.text) : '',
    rows,
    cards: view === 'month' ? svParseCards(doc) : null,
  };
}

/** Match a course-select option text to ONE stored subject (same abbreviation idea as the page's name map). */
function svMatchSubject(text, subs) {
  const t = String(text || '').trim();
  if (!t || !Array.isArray(subs)) return { kind: 'none' };
  const words = t.split(/\s+/);
  const keys = new Set([
    words.filter((w) => w.length > 2).map((w) => w[0].toUpperCase()).join('').slice(0, 6),
    words.map((w) => w[0]).join('').toUpperCase(),
  ].filter(Boolean));
  const hits = subs.filter((s) => s.name.toLowerCase() === t.toLowerCase() || keys.has(String(s.code || '').toUpperCase()));
  return hits.length === 1 ? { kind: 'unique', sub: hits[0] } : { kind: hits.length ? 'ambiguous' : 'none' };
}

// ── Stable reads (v1.1.9) ──────────────────────────────────────────
// The dropdowns re-render the table in place and the portal can take seconds. So: read until two consecutive reads match
// AND the table is the one the dropdowns ask for, instead of waiting a fixed time.

/** Which view the two dropdowns ask for, whatever the table currently shows. null if the dropdowns are not found. */
function svExpectedView(state) {
  const { month, course } = svFindSelects(state);
  if (!month || !course || !month.selected) return null;
  const isAll = (s) => s.index === 0 || s.value === 'all' || /^all\b/i.test(s.text);
  if (!isAll(course)) return 'course-by-month';
  return isAll(month) ? 'all' : 'month';
}

/** Everything a stable read must agree on: dropdown values, table rows and counts, card values. */
function svSignature(doc, state = svReadViewState(doc)) {
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  const rows = table ? Array.from(table.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => String(td.textContent).trim()).join('|')) : [];
  const cards = Array.from(doc.querySelectorAll('.summary-card-item')).map((c) => String(c.textContent || '').replace(/\s+/g, ' ').trim());
  return JSON.stringify([svViewKey(state), rows, cards]);
}

/** True when the table on screen is the one the dropdowns ask for (or the dropdowns do not exist: nothing to wait for). */
function svViewReady(doc, state = svReadViewState(doc)) {
  const expected = svExpectedView(state);
  return expected === null || svDetectView(state) === expected;
}

/** "Viewing: Applied Mathematics / Overall". null when the dropdowns are not found. */
function svViewingText(state) {
  const { month, course } = svFindSelects(state);
  if (!month || !course) return null;
  const isAll = (s) => s.index === 0 || s.value === 'all' || /^all\b/i.test(s.text);
  const c = isAll(course) ? 'All subjects' : course.text;
  const m = isAll(month) ? 'Overall' : month.text.charAt(0).toUpperCase() + month.text.slice(1);
  return `Viewing: ${c} / ${m}`;
}

/** The read-only line in the panel footer. No personal data: version, view type, row count, matched subject key. */
function svDetailsText({ version, view, rows, match }) {
  return `${version || 'v?'} · view: ${view} · table rows: ${rows} · matched subject: ${match || 'no match'}`;
}

/**
 * Re-read until two consecutive ready reads match; the latest start() wins; give up after `timeout`.
 * sig() -> string, ready() -> bool, setT/now are injectable for tests.
 */
function svCreateSettler({ sig, ready, setT = setTimeout, now = Date.now, interval = 250, timeout = 10000 }) {
  let token = 0;
  // `since`: when the wait began, so a restart caused by unrelated page changes does not extend the deadline
  return function start(onStable, onFail, since) {
    const mine = ++token;
    const t0 = since === undefined ? now() : since;
    let prev = null;
    const tick = () => {
      if (mine !== token) return; // a newer change replaced this one
      const ok = ready();
      const s = ok ? sig() : null;
      if (ok && s === prev) return onStable();
      prev = s; // a not-ready read never counts towards "two matching reads"
      if (now() - t0 >= timeout) return onFail();
      setT(tick, interval);
    };
    tick();
  };
}
