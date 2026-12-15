// Run: node tests/view.test.js   (all data here is synthetic)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(read('shared.js') + '\n' + read('detect-view.js') +
  '\n({ svReadViewState, svDetectView, svViewKey, svGuard, svBadge, svViewFiltered, svWhen })');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); }
}
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

// ── tiny fake DOM ──
const sel = (texts, at) => ({ options: texts.map((x) => ({ textContent: x, value: x })), selectedIndex: at, value: texts[at] });
const MONTHS = ['all', 'december', 'november', 'october'];
const COURSES = ['All Courses', 'Course A', 'Course B'];
function doc({ selects, labels, table = true }) {
  const rows = (labels || []).map((l) => ({ querySelector: () => ({ textContent: l }) }));
  const tableEl = { querySelectorAll: () => rows };
  const holder = { querySelector: (s) => (s === 'table' && table ? tableEl : null) };
  return {
    querySelector: (s) => (s.startsWith('div[aria-label') ? (table ? holder : null) : null),
    querySelectorAll: (s) => (s === 'select' ? selects : []),
  };
}
const view = (d) => k.svDetectView(k.svReadViewState(d));

t('all view: month on "all", subject labels', () => {
  eq(view(doc({ selects: [sel(COURSES, 0), sel(MONTHS, 0)], labels: ['AA', 'BB', 'CC'] })), 'all');
});
t('month view: month on december, subject labels', () => {
  eq(view(doc({ selects: [sel(COURSES, 0), sel(MONTHS, 1)], labels: ['AA', 'BB'] })), 'month');
});
t('course-by-month: labels are month names (primary signal), course picked', () => {
  eq(view(doc({ selects: [sel(COURSES, 1), sel(MONTHS, 0)], labels: ['August', 'september', 'OCTOBER'] })), 'course-by-month');
});
t('course-by-month wins even if the month select reads "all"', () => {
  eq(view(doc({ selects: [sel(COURSES, 2), sel(MONTHS, 0)], labels: ['december'] })), 'course-by-month');
});
t('month select is found by its option contents, not its position', () => {
  eq(view(doc({ selects: [sel(MONTHS, 1), sel(COURSES, 0)], labels: ['AA', 'BB'] })), 'month');
});
t('mixed labels (some month names, some subjects) are not course-by-month', () => {
  eq(view(doc({ selects: [sel(COURSES, 0), sel(MONTHS, 0)], labels: ['december', 'AA'] })), 'all');
});
t('missing selects -> unsupported', () => {
  eq(view(doc({ selects: [], labels: ['AA'] })), 'unsupported');
  eq(view(doc({ selects: [sel(COURSES, 0)], labels: ['AA'] })), 'unsupported');          // no month select
  eq(view(doc({ selects: [sel(MONTHS, 0)], labels: ['AA'] })), 'unsupported');           // no course select
  eq(view(doc({ selects: [sel(['x', 'y'], 0), sel(['p'], 0)], labels: ['AA'] })), 'unsupported');
});
t('unreadable select value -> unsupported', () => {
  const bad = sel(MONTHS, 0); bad.selectedIndex = -1; bad.value = '';
  eq(view(doc({ selects: [sel(COURSES, 0), bad], labels: ['AA'] })), 'unsupported');
});
t('empty state (no table or no rows) -> empty, never a filtered banner', () => {
  eq(view(doc({ selects: [sel(COURSES, 0), sel(MONTHS, 0)], table: false })), 'empty');
  eq(view(doc({ selects: [sel(COURSES, 0), sel(MONTHS, 0)], labels: [] })), 'empty');
});
t('select value changing mid-parse changes the view key', () => {
  const month = sel(MONTHS, 0), course = sel(COURSES, 0);
  const d = doc({ selects: [course, month], labels: ['AA'] });
  const before = k.svViewKey(k.svReadViewState(d));
  eq(before, k.svViewKey(k.svReadViewState(d)));            // stable when nothing changes
  month.selectedIndex = 2; month.value = 'november';
  if (before === k.svViewKey(k.svReadViewState(d))) throw new Error('month change not detected');
  month.selectedIndex = 0; month.value = 'all'; course.selectedIndex = 1;
  if (before === k.svViewKey(k.svReadViewState(d))) throw new Error('course change not detected');
});

// ── decrease / course-set guard ──
const S = (code, present, total) => ({ name: code, code, present, total });
const prev = [S('A', 30, 40), S('B', 20, 30)];
t('guard: first read (nothing stored) is ok', () => eq(k.svGuard(null, prev), 'ok'));
t('guard: identical numbers are ok', () => eq(k.svGuard(prev, prev), 'ok'));
t('guard: a normal increase is ok', () => eq(k.svGuard(prev, [S('A', 31, 41), S('B', 20, 31)]), 'ok'));
t('guard: taken lower -> decrease', () => eq(k.svGuard(prev, [S('A', 30, 39), S('B', 20, 30)]), 'decrease'));
t('guard: present lower -> decrease', () => eq(k.svGuard(prev, [S('A', 29, 40), S('B', 20, 30)]), 'decrease'));
t('guard: a course added -> set-changed', () => eq(k.svGuard(prev, [...prev, S('C', 1, 2)]), 'set-changed'));
t('guard: a course removed -> set-changed', () => eq(k.svGuard(prev, [prev[0]]), 'set-changed'));
t('guard: same count but different course -> set-changed', () => eq(k.svGuard(prev, [prev[0], S('Z', 25, 30)]), 'set-changed'));

// ── popup/badge side ──
const T0 = new Date(2026, 11, 15, 14, 0).getTime();
t('svViewFiltered: only a fresh filtered report counts', () => {
  eq(k.svViewFiltered({ filtered: true, at: T0 }, T0 + 60000), true);
  eq(k.svViewFiltered({ filtered: true, at: T0 }, T0 + 601000), false);
  eq(k.svViewFiltered({ filtered: false, at: T0 }, T0), false);
  eq(k.svViewFiltered(null), false);
  eq(k.svViewFiltered({ filtered: true }), false);
});
t('badge while filtered: grey, same text, tooltip says last full data from <when>', () => {
  const subs = [S('A', 30, 40), S('B', 20, 30)];
  const normal = k.svBadge(subs);
  const b = k.svBadge(subs, 'per-subject', { filteredFrom: T0 });
  eq(b.text, normal.text);
  eq(b.color, '#6b7280');
  if (!b.title.startsWith('Filtered view on the portal: showing your last full data from ')) throw new Error(b.title);
  if (!b.title.includes(normal.title)) throw new Error('verdict text missing from tooltip');
});
t('badge without a filtered view is unchanged', () => {
  const subs = [S('A', 30, 40)];
  eq(k.svBadge(subs, 'per-subject', {}), k.svBadge(subs));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
