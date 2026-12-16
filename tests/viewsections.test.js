// Run: node tests/viewsections.test.js   (synthetic fake DOM; all names and numbers are made up)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

let storageCalls = 0;
const trap = () => { storageCalls++; };
const chromeStub = { storage: { local: { set: trap, get: trap, remove: trap }, onChanged: { addListener: trap } } };
const k = vm.runInNewContext(
  read('shared.js') + '\n' + read('detect-view.js') + '\n' + read('ledger.js') + '\n' + read('modes.js') +
  '\n({ svReadViewState, svDetectView, svViewKey, svReadViewData, svMatchSubject, svPctDown, svParseCards, svCourseMode, svMonthMode, svSubjectLine, svSanitize })',
  { chrome: chromeStub });

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const has = (s, x) => { if (!s.includes(x)) throw new Error(`missing "${x}" in ${s.slice(0, 400)}`); };

// ── fake DOM ──
const { makeDoc } = require('./fakedom');
const courseView = (at, rows) => makeDoc({ course: at, mode: 0, rows });
const monthView = (rows, cards) => makeDoc({ course: 0, mode: 1, rows, cards });
const MROWS = [['December', 10, 8], ['November', 12, 9], ['October', 7, 7]];
const stored = (name, code, present, total) => ({ name, code, present, total });
const SUBS = k.svSanitize([stored('Course Alpha', 'CA', 5, 8), stored('Beta Studies', 'BS', 20, 24), stored('Gamma', 'GA', 9, 10)]);
const T0 = new Date(2026, 11, 15, 14, 5).getTime();

t('course view: rows, selected name and view are read from the visible table', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  eq(vd.view, 'course-by-month'); eq(vd.courseName, 'Course Alpha');
  eq(vd.rows, [{ label: 'October', taken: 7, present: 7 }, { label: 'November', taken: 12, present: 9 }, { label: 'December', taken: 10, present: 8 }]); // academic month order, not the portal's row order
});
t('month rows are sorted in academic order whatever order the portal sends (August first, January after December)', () => {
  const vd = k.svReadViewData(courseView(1, [['NOVEMBER', 3, 2], ['JANUARY', 1, 1], ['SEPTEMBER', 4, 4], ['DECEMBER', 2, 1], ['AUGUST', 5, 3]]));
  eq(vd.rows.map((r) => r.label), ['AUGUST', 'SEPTEMBER', 'NOVEMBER', 'DECEMBER', 'JANUARY']);
});
t('course view with ONE match: verdict from the last full data, labelled, plus the month table', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, SUBS);
  eq(m.kind, 'unique'); eq(m.sub.code, 'CA');
  const h = k.svCourseMode(vd, m, T0);
  has(h, 'Course Alpha'); has(h, 'Attend 4 more classes to reach 75%'); has(h, '5 of 8 attended');
  has(h, 'from your last full read at');
  has(h, '8 of 10 attended · 80.0%'); has(h, 'sv-tone-ok');       // December: above 75
  has(h, '9 of 12 attended · 75.0%'); has(h, 'sv-tone-edge');     // November: exactly 75
  if (h.indexOf('October') > h.indexOf('November') || h.indexOf('November') > h.indexOf('December')) throw new Error('months not in academic order');
});
t('course view with NO match: name and table, no verdict', () => {
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, k.svSanitize([stored('Delta', 'DE', 1, 2)]));
  eq(m.kind, 'none');
  const h = k.svCourseMode(vd, m, T0);
  has(h, 'Course Alpha'); has(h, 'no verdict yet'); has(h, '8 of 10 attended');
  if (/must attend|Can skip|Attend \d+ more|from your last full read/.test(h)) throw new Error('verdict shown without a match');
});
t('course view with TWO possible matches: no verdict', () => {
  const two = k.svSanitize([stored('Course Alpha', 'CA', 5, 8), stored('Course Alpha', 'CB', 18, 20)]);
  const vd = k.svReadViewData(courseView(1, MROWS));
  const m = k.svMatchSubject(vd.courseName, two);
  eq(m.kind, 'ambiguous');
  const h = k.svCourseMode(vd, m, T0);
  has(h, 'no verdict yet');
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
  const h = k.svMonthMode(vd);
  has(h, 'December: you attended 8 of 9 classes (88.8%).');
  has(h, '3 of 4 attended · 75.0%'); has(h, 'exactly 75%'); has(h, '5 of 5 attended · 100.0%'); has(h, 'above 75%');
  has(h, 'does not change your overall verdict');
});
t('month view: unparseable cards are simply left out', () => {
  const vd = k.svReadViewData(monthView([['AA', 4, 3]], ['n/a', 'unknown']));
  eq(vd.cards, null);
  has(k.svMonthMode(vd), '3 of 4 attended'); // the headline comes from the subject rows, so a missing card changes nothing
});
t('all view and unsupported views have no section', () => {
  eq(k.svReadViewData(makeDoc({ course: 0, mode: 0, rows: [['AA', 4, 3]] })), null);
  eq(k.svReadViewData(makeDoc({ course: 1, mode: 1, rows: [['AA', 4, 3]] })), null); // calendar view: no table section
  has(k.svMonthMode(null), 'no classes marked yet');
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
  const h = k.svCourseMode(vd, { kind: 'none' }, T0);
  if (h.includes('<img') || h.includes('<b>')) throw new Error('unescaped');
});
t('nothing is written to or read from storage by any of this', () => {
  eq(storageCalls, 0);
});
t('content.js: view data is never passed to storage, popup/badge do not see it', () => {
  const c = read('content.js');
  for (const line of c.split('\n')) if (/safeStorageSet|storage\.local/.test(line) && /viewData|svReadViewData|svCourseMode/.test(line)) throw new Error('view data near a storage call: ' + line.trim());
  for (const f of ['popup.js', 'background.js']) if (/viewData|svReadViewData|svCourseMode/.test(read(f))) throw new Error(f + ' uses view data');
  for (const s of ['highlightSelected', "m.kind !== 'unique'", "addEventListener('change'", 'svViewKey(svReadViewState(document)) !== svViewKey(before)']) if (!c.includes(s)) throw new Error('missing: ' + s);
});


// Regression (A11): leaving a score page must forget what was shown, so coming back to the SAME content renders it again.
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');
  const leave = /if \(!which\) \{[^}]*scoreView = null;[^}]*lastScoreShown = '';/.test(src);
  t('score pages: leaving one resets the shown-key, so the same marks show again on return (A11 regression)', () => { if (!leave) throw new Error('lastScoreShown not reset when leaving a score page'); });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
