// detect-view.js — which view of My Attendance is on screen, and a guard against suspicious new numbers.
// Pure (no chrome.* calls); loaded before content.js and by tests.
// Portal facts (read live 2026-12-16): the page has two native <select>s inside app-subject-wise-attendance.
//   course select:  "all|All Courses", then "<CODE>|<FULL NAME>".
//   mode select:    with All Courses: "ALL|all" plus month names (newest first);
//                   with a course chosen: ONLY "overall|Overall" and "calendar|Calendar View".
// A course + Overall view is a per-month table (month names as row labels, NOT in chronological order).
// A course + Calendar View is an angular-calendar month grid. Only All Courses + ALL may write stored data.

const SV_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const svIsMonthName = (t) => SV_MONTHS.includes(String(t).trim().toLowerCase());
const SV_MODE_VALUES = new Set(['all', 'overall', 'calendar', ...SV_MONTHS]);

/** Read the facts the view logic needs from the page. Small and DOM-only so tests can fake it. */
function svReadViewState(doc) {
  const root = doc.querySelector('app-subject-wise-attendance') || doc;
  let found = Array.from(root.querySelectorAll('select'));
  if (!found.length && root !== doc) found = Array.from(doc.querySelectorAll('select')); // never depend on the app element
  const selects = found.map((sel) => {
    const opts = Array.from(sel.options || []);
    const cur = opts[sel.selectedIndex];
    const text = String((cur && cur.textContent) || '').trim().toLowerCase();
    return {
      index: sel.selectedIndex,
      value: String(sel.value ?? '').trim().toLowerCase(),
      text,
      selected: text || String(sel.value ?? '').trim().toLowerCase(),
      options: opts.map((o) => String(o.textContent).trim().toLowerCase()),
      values: opts.map((o) => String(o.value ?? '').trim().toLowerCase()),
      names: opts.map((o) => String(o.textContent).trim()), // original case, for the course's full name
    };
  });
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  const labels = table
    ? Array.from(table.querySelectorAll('tbody tr')).map((r) => String(r.querySelector('td')?.textContent ?? '').trim()).filter(Boolean)
    : [];
  const calendar = !!doc.querySelector('mwl-calendar-month-view, mwl-calendar-month-cell');
  return { selects, labels, calendar, chart: !!table };
}

/** Mode select = the one whose option VALUES are all mode words (all/overall/calendar/month names); course select = the other. */
function svFindSelects(state) {
  const mode = state.selects.find((s) => s.values.length > 0 && s.values.every((v) => SV_MODE_VALUES.has(v)));
  const course = state.selects.find((s) => s !== mode && s.options.length > 0);
  return { mode, course, month: mode };
}

const svIsAllCourses = (course) => course.value === 'all';

/** Which view the two dropdowns ask for, whatever the table currently shows. null when the dropdowns are not found. */
function svExpectedView(state) {
  const { mode, course } = svFindSelects(state);
  if (!mode || !course || course.index < 0 || mode.index < 0) return null;
  if (!svIsAllCourses(course)) return mode.value === 'calendar' ? 'calendar' : 'course-by-month';
  return mode.value === 'all' ? 'all' : 'month';
}

/**
 * -> 'all' | 'month' | 'course-by-month' | 'calendar'   the table on screen matches the dropdowns
 *    'stale'   the dropdowns changed but the table has not redrawn yet (e.g. subject rows while a course is chosen)
 *    'empty'   nothing to read yet     'unsupported'   dropdowns not found
 */
function svDetectView(state) {
  const want = svExpectedView(state);
  if (want === null) return 'unsupported';
  if (want === 'calendar') return state.calendar ? 'calendar' : 'empty';
  if (state.labels.length === 0) return 'empty';
  const monthRows = state.labels.every(svIsMonthName);
  return (want === 'course-by-month') === monthRows ? want : 'stale';
}

/** Stable string of both selects' values, to reject a parse if either changed while it ran. */
function svViewKey(state) {
  const { mode, course } = svFindSelects(state);
  return JSON.stringify([mode && [mode.value, mode.text], course && [course.value, course.text]]);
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
  // The real portal puts each card's value and label in two sibling <p class="summary-card-item"> inside one .summary-card, so read per card.
  const groups = new Map();
  for (const el of Array.from(doc.querySelectorAll('.summary-card-item'))) {
    const g = (el.closest && el.closest('.summary-card')) || el;
    groups.set(g, (groups.get(g) || '') + ' ' + String(el.textContent || ''));
  }
  for (const raw of groups.values()) {
    const text = raw.replace(/\s+/g, ' ').trim();
    const num = text.match(/\d+/);
    if (!num) continue;
    const key = /not\s*applicable/i.test(text) ? 'notApplicable' : /absent/i.test(text) ? 'absent' : /taken/i.test(text) ? 'taken' : /present/i.test(text) ? 'present' : null;
    if (key && !(key in out)) out[key] = parseInt(num[0], 10);
  }
  return Number.isFinite(out.taken) && Number.isFinite(out.present) ? out : null;
}

/** Academic-year order of month names (August first), so a semester that crosses New Year still sorts right. Unknown labels go last. */
const SV_ACADEMIC_MONTHS = ['august', 'september', 'october', 'november', 'december', 'january', 'february', 'march', 'april', 'may', 'june', 'july'];
const svAcademicIndex = (label) => { const i = SV_ACADEMIC_MONTHS.indexOf(String(label).trim().toLowerCase()); return i < 0 ? 99 : i; };

/** For a month or course-by-month view: {view, courseName, monthName, rows:[{label,taken,present}], cards}. Else null. */
function svReadViewData(doc, state = svReadViewState(doc)) {
  const view = svDetectView(state);
  if (view !== 'month' && view !== 'course-by-month') return null;
  const { mode, course } = svFindSelects(state);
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
  if (view === 'course-by-month') rows.sort((x, y) => svAcademicIndex(x.label) - svAcademicIndex(y.label)); // the portal's row order is not chronological
  return {
    view,
    courseName: view === 'course-by-month' ? course.names[course.index] || '' : '',
    monthName: view === 'month' ? cap(mode.text) : '',
    rows,
    cards: view === 'month' ? svParseCards(doc) : null,
  };
}

/** Match the selected course's FULL NAME to ONE stored subject by exact (case-insensitive) name. Never guesses from initials. */
function svMatchSubject(fullName, subs) {
  const t = String(fullName || '').trim().toLowerCase();
  if (!t || !Array.isArray(subs)) return { kind: 'none' };
  const hits = subs.filter((s) => String(s.name || '').trim().toLowerCase() === t);
  return hits.length === 1 ? { kind: 'unique', sub: hits[0] } : { kind: hits.length ? 'ambiguous' : 'none' };
}

// ── Stable reads (v1.1.9) ──────────────────────────────────────────
// The dropdowns re-render the table in place and the portal can take seconds. So: read until two consecutive reads match
// AND the table is the one the dropdowns ask for, instead of waiting a fixed time.

/** Everything a stable read must agree on: dropdown values, table rows and counts, card values. */
function svSignature(doc, state = svReadViewState(doc)) {
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  const rows = table ? Array.from(table.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => String(td.textContent).trim()).join('|')) : [];
  const cards = Array.from(doc.querySelectorAll('.summary-card-item')).map((c) => String(c.textContent || '').replace(/\s+/g, ' ').trim());
  // every table's text size: the score pages (CIA Overall, University Exam) settle on this too
  const tables = Array.from(doc.querySelectorAll('table')).map((t) => String(t.textContent || '').length);
  return JSON.stringify([svViewKey(state), rows, cards, state.calendar ? svReadCalendar(doc) : null, tables]);
}

/** True when the table on screen is the one the dropdowns ask for (or the dropdowns do not exist: nothing to wait for). */
function svViewReady(doc, state = svReadViewState(doc)) {
  const expected = svExpectedView(state);
  return expected === null || svDetectView(state) === expected;
}

/** "Viewing: <course> / <mode>", e.g. "Viewing: All subjects / Overall". null when the dropdowns are not found. */
function svViewingText(state) {
  const { mode, course } = svFindSelects(state);
  if (!mode || !course) return null;
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  const c = svIsAllCourses(course) ? 'All subjects' : course.names[course.index] || course.text;
  const m = mode.value === 'all' || mode.value === 'overall' ? 'Overall' : cap(mode.names[mode.index] || mode.text);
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

// ── Calendar View (passive, v1.2) ──────────────────────────────────
// Course + Calendar View is an angular-calendar month grid: each day with classes has `.cal-day-badge` (the number of
// classes that day); a day the student has clicked open lists one `.cal-event-title` per class, "Present" or "Absent".
// This file only reads what is rendered; the calendar auto-read that opens day cells lives in content.js.
const SV_MONTH_YEAR = new RegExp('^(' + SV_MONTHS.join('|') + ')\\s+(\\d{4})$', 'i');

/** {year, month (1-12), days:[{d, n, s}]} for the month on screen, or null. `s` = "PAA" style status string, only when the day's list is open and matches the badge. */
function svReadCalendar(doc) {
  const cells = Array.from(doc.querySelectorAll('mwl-calendar-month-cell'));
  if (!cells.length) return null;
  let ym = null;
  for (const el of Array.from(doc.querySelectorAll('h1,h2,h3,h4,h5,h6,span,div,p'))) {
    if (el.children && el.children.length) continue;
    const m = SV_MONTH_YEAR.exec(String(el.textContent || '').replace(/\s+/g, ' ').trim());
    if (m) { ym = { year: parseInt(m[2], 10), month: SV_MONTHS.indexOf(m[1].toLowerCase()) + 1 }; break; }
  }
  if (!ym) return null; // no year on screen: cannot date the days, so store nothing
  // The open day's list sits in the same row wrapper as the open cell. Angular can leave the block of an earlier day behind
  // (stuck while collapsing), so only the block in the open cell's own row counts; without that structure, only settled blocks do.
  const blocks = Array.from(doc.querySelectorAll('.cal-open-day-events'));
  const openCell = cells.find((c) => c.classList.contains('cal-open'));
  const rowWrap = openCell && typeof openCell.closest === 'function' ? (openCell.closest('.cal-cell-row') || {}).parentElement : null;
  const own = rowWrap ? blocks.filter((x) => rowWrap.contains(x)) : [];
  const shown = rowWrap ? own : blocks.filter((x) => !(x.classList && (x.classList.contains('ng-animating') || x.classList.contains('ng-leave'))));
  const statuses = shown.flatMap((b) => Array.from(b.querySelectorAll('.cal-event-title'))).map((e) => String(e.textContent || '').trim());
  const days = [];
  for (const c of cells) {
    if (!c.classList.contains('cal-in-month') || !c.classList.contains('cal-has-events')) continue;
    const d = parseInt(c.querySelector('.cal-day-number')?.textContent, 10);
    const n = parseInt(c.querySelector('.cal-day-badge')?.textContent, 10);
    if (!(d >= 1 && d <= 31) || !(n >= 1 && n <= 12)) continue;
    let s = null;
    if (c.classList.contains('cal-open') && statuses.length === n && statuses.every((x) => x === 'Present' || x === 'Absent')) s = statuses.map((x) => x[0]).join('');
    days.push({ d, n, s });
  }
  return { ...ym, days };
}
