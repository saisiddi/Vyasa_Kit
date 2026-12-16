// Tiny fake DOM shared by the tests. SYNTHETIC: invented courses and numbers. Mirrors the real portal's select options.
const cell = (x) => ({ textContent: String(x), children: [] });
const opt = ([value, text]) => ({ value, textContent: text });
const sel = (pairs, at) => ({ options: pairs.map(opt), selectedIndex: at, value: at >= 0 && pairs[at] ? pairs[at][0] : '' });

const COURSES = [['all', 'All Courses'], ['AAA111', 'Course Alpha'], ['BBB222', 'Beta Studies']];
const MODE_ALL = [['ALL', 'all'], ['DECEMBER', 'december'], ['NOVEMBER', 'november'], ['OCTOBER', 'october']]; // All Courses: months, newest first
const MODE_COURSE = [['overall', 'Overall'], ['calendar', 'Calendar View']];                                   // a course is chosen

/** course: index in COURSES; mode: index in the mode list that the portal would show for that course. */
function makeDoc({ course = 0, mode = 0, labels = [], heads = ['Months', '# of Classes Taken', '# of Classes Present'], rows, cards = [], calendar = null, noApp = false, table = true }) {
  const data = rows || labels.map((l) => [l, 3, 2]);
  const trs = data.map((r) => ({ querySelector: () => cell(r[0]), querySelectorAll: () => r.map(cell) }));
  const tableEl = { querySelectorAll: (s) => (s === 'thead th' ? heads.map(cell) : s === 'tbody tr' ? trs : []) };
  const holder = { querySelector: (s) => (s === 'table' && table ? tableEl : null) };
  const selects = [sel(COURSES, course), sel(course === 0 ? MODE_ALL : MODE_COURSE, mode)];
  const appSelects = { querySelectorAll: (s) => (s === 'select' ? (noApp ? [] : selects) : []) };
  const cal = calendar; // {cells:[...], header:'December 2026', open:['Present',...]}
  return {
    querySelector: (s) => (s.startsWith('div[aria-label') ? (table ? holder : null) : s === 'app-subject-wise-attendance' ? (noApp ? appSelects : appSelects) : s.startsWith('mwl-calendar') ? (cal ? {} : null) : null),
    querySelectorAll: (s) => {
      if (s === 'select') return selects;
      if (s === '.summary-card-item') { // real structure: an icon <p>, a value <p> and a label <p> per card, all inside one .summary-card
        return cards.flatMap((c) => { const m = /^(\d+)\s*(.*)$/.exec(String(c)); const g = { textContent: String(c) }; const it = (t) => ({ textContent: t, children: [], closest: (q) => (q === '.summary-card' ? g : null) }); return m ? [it(''), it(m[1]), it(m[2])] : [it(String(c))]; });
      }
      if (s === 'mwl-calendar-month-cell') return cal ? cal.cells : [];
      if (s === '.cal-open-day-events .cal-event-title') return cal && cal.open ? cal.open.map(cell) : [];
      if (s === '.cal-open-day-events') return cal && cal.open ? [{ querySelectorAll: (q) => (q === '.cal-event-title' ? cal.open.map(cell) : []) }] : [];
      if (/^h1,h2/.test(s)) return cal && cal.header ? [cell(cal.header)] : [];
      return [];
    },
  };
}

/** A calendar day cell: day number, class count (0 = none), flags. */
function calCell(d, n, { open = false, inMonth = true } = {}) {
  const cls = new Set(['cal-cell', 'cal-day-cell', inMonth ? 'cal-in-month' : 'cal-out-month']);
  if (n) cls.add('cal-has-events');
  if (open) cls.add('cal-open');
  return {
    classList: { contains: (c) => cls.has(c) },
    querySelector: (s) => (s === '.cal-day-number' ? cell(d) : s === '.cal-day-badge' ? (n ? cell(n) : null) : null),
  };
}

module.exports = { cell, sel, makeDoc, calCell, COURSES, MODE_ALL, MODE_COURSE };
