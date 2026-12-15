// Run: node tests/viewsections.test.js   (synthetic fake DOM; all names and numbers are made up)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

let storageCalls = 0;
const trap = () => { storageCalls++; };
const chromeStub = { storage: { local: { set: trap, get: trap, remove: trap }, onChanged: { addListener: trap } } };
const k = vm.runInNewContext(
  read('shared.js') + '\n' + read('detect-view.js') +
  '\n({ svReadViewState, svDetectView, svViewKey, svReadViewData, svMatchSubject, svPctDown, svParseCards, svViewSectionHTML, svSubjectLine, svSanitize })',
  { chrome: chromeStub });

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const has = (s, x) => { if (!s.includes(x)) throw new Error(`missing "${x}" in ${s.slice(0, 400)}`); };

// ── fake DOM ──
const sel = (texts, at) => ({ options: texts.map((x) => ({ textContent: x })), selectedIndex: at, value: texts[at] });
const MONTHS = ['all', 'december', 'november', 'october'];
const cell = (x) => ({ textContent: String(x) });
function doc({ course, month, heads = ['Months', '# of Classes Taken', '# of Classes Present'], rows, cards = [] }) {
  const trs = rows.map((r) => ({ querySelector: () => cell(r[0]), querySelectorAll: () => r.map(cell) }));
  const table = { querySelectorAll: (s) => (s === 'thead th' ? heads.map(cell) : s === 'tbody tr' ? trs : []) };
  const holder = { querySelector: (s) => (s === 'table' ? table : null) };
  return {
    querySelector: (s) => (s.startsWith('div[aria-label') ? holder : null),
    querySelectorAll: (s) => (s === 'select' ? [course, month] : s === '.summary-card-item' ? cards.map(cell) : []),
  };
}
const COURSES = ['All Courses', 'Course Alpha', 'Beta Studies'];
const courseView = (at, rows) => doc({ course: sel(COURSES, at), month: sel(MONTHS, 0), rows });
const monthView = (rows, cards) => doc({ course: sel(COURSES, 0), month: sel(MONTHS, 1), heads: ['Months', '# of Classes Taken', '# of Classes Present'], rows, cards });
const MROWS = [['December', 10, 8], ['November', 12, 9], ['October', 7, 7]];
const stored = (name, code, present, total) => ({ name, code, present, total });
const SUBS = k.svSanitize([stored('Course Alpha', 'CA', 5, 8), stored('Beta Studies', 'BS', 20, 24), stored('Gamma', 'GA', 9, 10)]);
const T0 = new Date(2026, 11, 15, 14, 5).getTime();

t('course view: rows, selected name and view are read from the visible table', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  eq(vd.view, 'course-by-month'); eq(vd.courseName, 'Course Alpha');
  eq(vd.rows, [{ label: 'December', taken: 10, present: 8 }, { label: 'November', taken: 12, present: 9 }, { label: 'October', taken: 7, present: 7 }]);
});
t('course view with ONE match: verdict from the last full data, labelled, plus the month table', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, SUBS);
  eq(m.kind, 'unique'); eq(m.sub.code, 'CA');
  const h = k.svViewSectionHTML(vd, m, T0);
  has(h, 'Selected subject'); has(h, 'Course Alpha');
  has(h, 'Attend 4 more classes to reach 75%'); has(h, '5 of 8 attended');
  has(h, 'from your last full read at'); has(h, 'As shown on the page now. Not saved.');
  has(h, '<th scope="row">December</th><td>10</td><td>8</td><td>80.0%</td>');
  has(h, '<th scope="row">November</th><td>12</td><td>9</td><td>75.0%</td>');
});
t('course view with NO match: name and table, no verdict', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, k.svSanitize([stored('Delta', 'DE', 1, 2)]));
  eq(m.kind, 'none');
  const h = k.svViewSectionHTML(vd, m, T0);
  has(h, 'Course Alpha'); has(h, 'No single subject matches'); has(h, '<td>10</td>');
  if (/must attend|Can skip|Attend \d+ more|from your last full read/.test(h)) throw new Error('verdict shown without a match');
});
t('course view with TWO possible matches: no verdict', () => {
  const two = k.svSanitize([stored('Course Alpha', 'CA', 5, 8), stored('Creative Art', 'CA', 18, 20)]);
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, two);
  eq(m.kind, 'ambiguous');
  const h = k.svViewSectionHTML(vd, m, T0);
  has(h, 'No single subject matches');
  if (/Can skip|Attend \d+ more|from your last full read/.test(h)) throw new Error('verdict shown for an ambiguous match');
});
t('a single subject matches by exact name too, and only once', () => {
  eq(k.svMatchSubject('beta studies', SUBS).kind, 'unique');
  eq(k.svMatchSubject('', SUBS).kind, 'none');
});
t('month view: subject rows, month card totals, and the not-saved label', () => {
  const vd = k.svReadViewData(monthView([['AA', 4, 3], ['BB', 5, 5]], ['12 Taken', 'Present 9', '1 Absent', 'Not Applicable 2', '90 %']));
  eq(vd.view, 'month'); eq(vd.monthName, 'December');
  eq(vd.cards, { taken: 12, present: 9, absent: 1, notApplicable: 2 });
  const h = k.svViewSectionHTML(vd, null, T0);
  has(h, '>December<'); has(h, 'Month totals: taken 12, present 9, absent 1, not applicable 2');
  has(h, '<th scope="row">AA</th><td>4</td><td>3</td><td>75.0%</td>');
  has(h, 'December only. Not saved. Does not change your verdict.');
});
t('month view: unparseable cards are simply left out', () => {
  const vd = k.svReadViewData(monthView([['AA', 4, 3]], ['n/a', 'unknown']));
  eq(vd.cards, null);
  if (k.svViewSectionHTML(vd, null, T0).includes('Month totals')) throw new Error('totals shown without cards');
});
t('all view and unsupported views have no section', () => {
  eq(k.svReadViewData(doc({ course: sel(COURSES, 0), month: sel(MONTHS, 0), rows: [['AA', 4, 3]] })), null);
  eq(k.svReadViewData(doc({ course: sel(COURSES, 1), month: sel(['x', 'y'], 0), rows: [['AA', 4, 3]] })), null); // month select not found
  eq(k.svViewSectionHTML(null, null, T0), '');
});
t('switching views: the data follows the dropdown, and the view key changes (re-render + mid-parse check)', () => {
  const a = courseView(1, MROWS), b = courseView(2, [['December', 3, 3]]), c = monthView([['AA', 4, 3]]);
  const da = k.svReadViewData(a), db = k.svReadViewData(b), dc = k.svReadViewData(c);
  eq(da.courseName, 'Course Alpha'); eq(db.courseName, 'Beta Studies'); eq(dc.view, 'month');
  eq(JSON.stringify(da) === JSON.stringify(db), false);
  const keys = [a, b, c].map((d) => k.svViewKey(k.svReadViewState(d)));
  eq(new Set(keys).size, 3);
});
t('invalid visible rows (present > taken, non-numeric) are skipped, not shown', () => {
  const vd = k.svReadViewData(courseView(1, [['December', 5, 9], ['November', 'x', 2], ['October', 7, 7]]));
  eq(vd.rows, [{ label: 'October', taken: 7, present: 7 }]);
});
t('percentage arithmetic: integer-safe, truncated, never rounded up', () => {
  eq(k.svPctDown(2, 3), '66.6%'); eq(k.svPctDown(3, 4), '75.0%'); eq(k.svPctDown(0, 5), '0.0%');
  eq(k.svPctDown(1999, 2000), '99.9%'); eq(k.svPctDown(199, 200), '99.5%'); eq(k.svPctDown(7, 9), '77.7%');
  eq(k.svPctDown(5, 0), '–'); eq(k.svPctDown(9, 9), '100.0%');
});
t('page text is escaped in the sections', () => {
  const vd = { view: 'course-by-month', courseName: '<img src=x onerror=1>', monthName: '', rows: [{ label: '<b>', taken: 2, present: 1 }], cards: null };
  const h = k.svViewSectionHTML(vd, { kind: 'none' }, T0);
  if (h.includes('<img') || h.includes('<b>')) throw new Error('unescaped');
});
t('nothing is written to or read from storage by any of this', () => {
  eq(storageCalls, 0);
});
t('content.js: view data is never passed to storage, popup/badge do not see it', () => {
  const c = read('content.js');
  for (const line of c.split('\n')) if (/safeStorageSet|storage\.local/.test(line) && /viewData|svReadViewData|svViewSectionHTML/.test(line)) throw new Error('view data near a storage call: ' + line.trim());
  for (const f of ['popup.js', 'background.js']) if (/viewData|svReadViewData|svViewSectionHTML/.test(read(f))) throw new Error(f + ' uses view data');
  for (const s of ['highlightSelected', "m.kind !== 'unique'", "addEventListener('change'", 'svViewKey(svReadViewState(document)) !== svViewKey(before)']) if (!c.includes(s)) throw new Error('missing: ' + s);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
