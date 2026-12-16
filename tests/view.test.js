// Run: node tests/view.test.js   (all data here is synthetic; option values mirror the real portal)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { makeDoc, calCell, sel, COURSES, MODE_ALL, MODE_COURSE } = require('./fakedom');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(read('shared.js') + '\n' + read('detect-view.js') +
  '\n({ svReadViewState, svDetectView, svExpectedView, svViewKey, svGuard, svBadge, svViewFiltered, svWhen, svReadCalendar, svViewingText, svFindSelects, svParseCards })');

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const view = (d) => k.svDetectView(k.svReadViewState(d));
const SUBJ = ['AA', 'BB', 'CC'], MON = ['NOVEMBER', 'SEPTEMBER', 'AUGUST', 'DECEMBER', 'OCTOBER']; // month rows are NOT in chronological order

t('All Courses + ALL, subject rows -> all', () => eq(view(makeDoc({ course: 0, mode: 0, labels: SUBJ })), 'all'));
t('All Courses + a month, subject rows -> month', () => eq(view(makeDoc({ course: 0, mode: 1, labels: SUBJ })), 'month'));
t('course + Overall, month-name rows (any order) -> course-by-month', () => eq(view(makeDoc({ course: 1, mode: 0, labels: MON })), 'course-by-month'));
t('course + Calendar View with a calendar on screen -> calendar', () => {
  eq(view(makeDoc({ course: 2, mode: 1, labels: MON, calendar: { cells: [calCell(2, 1)], header: 'December 2026' } })), 'calendar');
});
t('course + Calendar View before the calendar renders -> empty (wait)', () => eq(view(makeDoc({ course: 1, mode: 1, labels: MON })), 'empty'));
t('stale table: course picked but rows are still subjects -> stale, never "all"', () => eq(view(makeDoc({ course: 1, mode: 0, labels: SUBJ })), 'stale'));
t('stale table: All Courses + month picked but rows are still month names -> stale', () => eq(view(makeDoc({ course: 0, mode: 1, labels: MON })), 'stale'));
t('mode select is found by its option VALUES, not position, and the course select is the other', () => {
  const s = k.svReadViewState(makeDoc({ course: 1, mode: 0, labels: MON }));
  s.selects.reverse();
  const f = k.svFindSelects(s);
  eq(f.mode.values, ['overall', 'calendar']); eq(f.course.value, 'aaa111');
  eq(k.svDetectView(s), 'course-by-month');
});
t('dropdowns outside app-subject-wise-attendance are still found (fallback to the document)', () => {
  eq(view(makeDoc({ course: 1, mode: 0, labels: MON, noApp: true })), 'course-by-month');
});
t('missing or unreadable selects -> unsupported', () => {
  eq(k.svDetectView({ selects: [], labels: ['AA'], calendar: false }), 'unsupported');
  const only = k.svReadViewState(makeDoc({ labels: SUBJ })); only.selects.pop();
  eq(k.svDetectView(only), 'unsupported'); // no mode select
  const bad = k.svReadViewState(makeDoc({ labels: SUBJ })); bad.selects[1].index = -1;
  eq(k.svDetectView(bad), 'unsupported');
});
t('no table / no rows while All Courses is chosen -> empty, never a filtered banner', () => {
  eq(view(makeDoc({ table: false })), 'empty'); eq(view(makeDoc({ labels: [] })), 'empty');
});
t('expected view comes from the dropdowns alone', () => {
  const E = (c, m) => k.svExpectedView(k.svReadViewState(makeDoc({ course: c, mode: m, labels: SUBJ })));
  eq(E(0, 0), 'all'); eq(E(0, 2), 'month'); eq(E(1, 0), 'course-by-month'); eq(E(2, 1), 'calendar');
});
t('view key changes with either dropdown (mid-parse rejection)', () => {
  const key = (c, m) => k.svViewKey(k.svReadViewState(makeDoc({ course: c, mode: m, labels: SUBJ })));
  eq(new Set([key(0, 0), key(0, 1), key(1, 0), key(1, 1), key(2, 0)]).size, 5);
});
t('Viewing banner text for each mode', () => {
  const V = (c, m) => k.svViewingText(k.svReadViewState(makeDoc({ course: c, mode: m, labels: SUBJ })));
  eq(V(0, 0), 'Viewing: All subjects / Overall'); eq(V(0, 1), 'Viewing: All subjects / December');
  eq(V(1, 0), 'Viewing: Course Alpha / Overall'); eq(V(2, 1), 'Viewing: Beta Studies / Calendar View');
});
t('calendar: day counts from badges; year and month from the header; out-of-month cells ignored', () => {
  const cal = { header: 'December 2026', cells: [calCell(29, 1, { inMonth: false }), calCell(2, 1), calCell(3, 0), calCell(9, 2)] };
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, calendar: cal })), { year: 2026, month: 12, days: [{ d: 2, n: 1, s: null }, { d: 9, n: 2, s: null }] });
});
t('calendar: an opened day list is stored only when it matches the badge and says exactly Present/Absent', () => {
  const ok = { header: 'December 2026', cells: [calCell(2, 2, { open: true })], open: ['Present', 'Absent'] };
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, calendar: ok })).days, [{ d: 2, n: 2, s: 'PA' }]);
  const short = { header: 'December 2026', cells: [calCell(2, 2, { open: true })], open: ['Present'] };
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, calendar: short })).days[0].s, null);
  const odd = { header: 'December 2026', cells: [calCell(2, 1, { open: true })], open: ['Late'] };
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, calendar: odd })).days[0].s, null);
});
t('calendar: no year in the header -> nothing is stored', () => {
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, calendar: { header: 'December', cells: [calCell(2, 1)] } })), null);
  eq(k.svReadCalendar(makeDoc({ course: 1, mode: 1, labels: MON })), null);
});
t('guard: decrease and course-set change are caught, growth is fine', () => {
  const a = [{ code: 'AA', total: 10, present: 8 }, { code: 'BB', total: 10, present: 9 }];
  eq(k.svGuard(a, [{ code: 'AA', total: 11, present: 8 }, { code: 'BB', total: 10, present: 9 }]), 'ok');
  eq(k.svGuard(a, [{ code: 'AA', total: 9, present: 8 }, { code: 'BB', total: 10, present: 9 }]), 'decrease');
  eq(k.svGuard(a, [{ code: 'AA', total: 11, present: 8 }]), 'set-changed');
  eq(k.svGuard(null, a), 'ok');
});

// Found live: the real portal splits each card into a value <p> and a label <p> inside one .summary-card
t('cards are read per .summary-card (value and label in separate elements), as on the real portal', () => {
  const d = makeDoc({ course: 1, mode: 0, labels: MON, cards: ['75Attendance %', '40# of Classes Taken', '30# of Classes Present', '10# of Classes Absent', '2# of Classes Not Applicable'] });
  eq(k.svParseCards(d), { taken: 40, present: 30, absent: 10, notApplicable: 2 });
});
t('cards: no taken/present card -> null', () => eq(k.svParseCards(makeDoc({ cards: ['75Attendance %'] })), null));

t('calendar: a stuck list of an earlier day in ANOTHER row is ignored; the open cell\'s own row list is read', () => {
  const cls = (...c) => ({ contains: (x) => c.includes(x) });
  const title = (x) => ({ textContent: x });
  const mkCell = (d, n, open) => ({ classList: cls('cal-in-month', 'cal-has-events', ...(open ? ['cal-open'] : [])), querySelector: (q) => ({ '.cal-day-number': { textContent: String(d) }, '.cal-day-badge': { textContent: String(n) } }[q] || null) });
  const rowA = { contains: (x) => x === blockA }, rowB = { contains: (x) => x === blockB };
  const blockA = { classList: cls('cal-open-day-events', 'ng-animating'), querySelectorAll: () => [title('Absent'), title('Absent')] }; // stale, other row
  const blockB = { classList: cls('cal-open-day-events'), querySelectorAll: () => [title('Present'), title('Absent')] };            // the open day
  const open = Object.assign(mkCell(9, 2, true), { closest: (q) => (q === '.cal-cell-row' ? { parentElement: rowB } : null) });
  const doc = { querySelectorAll: (q) => (q === 'mwl-calendar-month-cell' ? [mkCell(2, 2, false), open] : q === '.cal-open-day-events' ? [blockA, blockB] : q === 'h1,h2,h3,h4,h5,h6,span,div,p' ? [{ children: [], textContent: 'December 2026' }] : []) };
  const r = k.svReadCalendar(doc);
  eq(r.days.map((x) => x.s), [null, 'PA']);
  // no block in the open cell's row yet (still being drawn): nothing is guessed from another row
  const doc2 = { querySelectorAll: (q) => (q === '.cal-open-day-events' ? [blockA] : doc.querySelectorAll(q)) };
  eq(k.svReadCalendar(doc2).days.map((x) => x.s), [null, null]);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
