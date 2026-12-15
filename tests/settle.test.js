// Run: node tests/settle.test.js   (synthetic fake DOM and fake clock; nothing real)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(read('shared.js') + '\n' + read('detect-view.js') +
  '\n({ svReadViewState, svDetectView, svExpectedView, svSignature, svViewReady, svViewingText, svDetailsText, svCreateSettler })');

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

// ── fake DOM ──
const sel = (texts, at) => ({ options: texts.map((x) => ({ textContent: x })), selectedIndex: at, value: texts[at] });
const MONTHS = ['all', 'december', 'november'];
const COURSES = ['All Courses', 'Course Alpha', 'Beta Studies'];
const cell = (x) => ({ textContent: String(x) });
function doc({ course, month, labels, cards = [], appHasNoSelects = false }) {
  const trs = labels.map((l) => ({ querySelector: () => cell(l), querySelectorAll: () => [cell(l), cell(3), cell(2)] }));
  const table = { querySelectorAll: (s) => (s === 'tbody tr' ? trs : s === 'thead th' ? [cell(''), cell('Taken'), cell('Present')] : []) };
  const holder = { querySelector: (s) => (s === 'table' ? table : null) };
  const app = appHasNoSelects ? { querySelectorAll: () => [] } : null;
  return {
    querySelector: (s) => (s.startsWith('div[aria-label') ? holder : s === 'app-subject-wise-attendance' ? app : null),
    querySelectorAll: (s) => (s === 'select' ? [course, month] : s === '.summary-card-item' ? cards.map(cell) : []),
  };
}
const SUBJ = ['AA', 'BB'], MON = ['December', 'November'];

// ── fake clock ──
function clock() {
  let now = 0, id = 0, q = [];
  return {
    now: () => now,
    setT: (f, ms) => { q.push({ at: now + ms, f, id: ++id }); },
    run(until) { while (true) { q.sort((a, b) => a.at - b.at); if (!q.length || q[0].at > until) break; const n = q.shift(); now = n.at; n.f(); } now = until; },
  };
}

t('expected view follows the dropdowns, not the table', () => {
  const E = (c, m) => k.svExpectedView(k.svReadViewState(doc({ course: sel(COURSES, c), month: sel(MONTHS, m), labels: SUBJ })));
  eq(E(0, 0), 'all'); eq(E(1, 0), 'course-by-month'); eq(E(0, 1), 'month'); eq(E(2, 1), 'course-by-month');
  eq(k.svExpectedView(k.svReadViewState({ querySelector: () => null, querySelectorAll: () => [] })), null);
});
t('a stale table is not "ready": course picked but the rows are still subjects', () => {
  eq(k.svViewReady(doc({ course: sel(COURSES, 1), month: sel(MONTHS, 0), labels: SUBJ })), false);
  eq(k.svViewReady(doc({ course: sel(COURSES, 1), month: sel(MONTHS, 0), labels: MON })), true);
  eq(k.svViewReady(doc({ course: sel(COURSES, 0), month: sel(MONTHS, 1), labels: MON })), false); // month picked, table still a course table
  eq(k.svViewReady(doc({ course: sel(COURSES, 0), month: sel(MONTHS, 1), labels: SUBJ })), true);
});
t('no dropdowns: nothing to wait for (ready, quiet)', () => {
  eq(k.svViewReady({ querySelector: () => null, querySelectorAll: () => [] }), true);
});
t('dropdowns outside the app element are still found', () => {
  const d = doc({ course: sel(COURSES, 1), month: sel(MONTHS, 0), labels: MON, appHasNoSelects: true });
  eq(k.svDetectView(k.svReadViewState(d)), 'course-by-month');
});

function run(readyAt, sigFn, startsAt = [0], horizon = 20000) {
  const c = clock(); const log = [];
  const settler = k.svCreateSettler({ sig: () => sigFn(c.now()), ready: () => c.now() >= readyAt, setT: c.setT, now: c.now });
  startsAt.forEach((at, i) => c.setT(() => settler(() => log.push(['stable', i, c.now()]), () => log.push(['fail', i, c.now()])), at));
  c.run(horizon);
  return log;
}
t('change, then a slow redraw (3 s): stable only after the new table is on screen', () => {
  const log = run(3000, () => 'table');
  eq(log.length, 1); eq(log[0][0], 'stable');
  if (log[0][2] < 3000 || log[0][2] > 3600) throw new Error('stable at ' + log[0][2]);
});
t('stale table present when the change fires: identical stale reads never count as stable', () => {
  const log = run(2000, () => 'stale-table-then-new');
  eq(log[0][0], 'stable'); if (log[0][2] < 2000) throw new Error('accepted a stale table at ' + log[0][2]);
});
t('a table still changing is not stable until two reads match', () => {
  const log = run(0, (n) => (n < 1500 ? 'v' + n : 'final'));
  eq(log[0][0], 'stable'); if (log[0][2] < 1500) throw new Error('stable too early: ' + log[0][2]);
});
t('a view that never stabilises gives up at 10 s with onFail, never onStable', () => {
  const log = run(0, (n) => 'v' + n);
  eq(log.length, 1); eq(log[0][0], 'fail'); if (log[0][2] < 10000 || log[0][2] > 10300) throw new Error('failed at ' + log[0][2]);
});
t('a view that is never ready also times out', () => {
  const log = run(1e9, () => 'x');
  eq(log[0][0], 'fail');
});
t('rapid back-to-back changes: the last one wins, earlier ones never report', () => {
  const log = run(0, () => 'table', [0, 100, 200]);
  eq(log.map((l) => [l[0], l[1]]), [['stable', 2]]);
});
t('a change after a slow one restarts the wait (new timeout window)', () => {
  const log = run(5000, () => 'table', [0, 4000]);
  eq(log.map((l) => [l[0], l[1]]), [['stable', 1]]);
});
t('unrelated page changes that restart the read do not cancel or extend a pending wait', () => {
  const c = clock(); const log = [];
  const settler = k.svCreateSettler({ sig: () => 'x', ready: () => false, setT: c.setT, now: c.now });
  const since = 0;
  settler(() => log.push('stable'), () => log.push(['fail', c.now()]), since);
  for (let at = 1000; at <= 9000; at += 1000) c.setT(() => settler(() => log.push('stable'), () => log.push(['fail', c.now()]), since), at); // a mutation every second
  c.run(20000);
  eq(log.length, 1); eq(log[0][0], 'fail'); if (log[0][1] < 10000 || log[0][1] > 11000) throw new Error('failed at ' + log[0][1]);
});
t('the viewing banner text, including all-subjects and overall', () => {
  const V = (c, m) => k.svViewingText(k.svReadViewState(doc({ course: sel(COURSES, c), month: sel(MONTHS, m), labels: SUBJ })));
  eq(V(0, 0), 'Viewing: All subjects / Overall'); eq(V(1, 0), 'Viewing: Course Alpha / Overall'); eq(V(0, 1), 'Viewing: All subjects / December');
  eq(k.svViewingText(k.svReadViewState({ querySelector: () => null, querySelectorAll: () => [] })), null);
});
t('details line: version, view type, rows, matched key (no personal data)', () => {
  eq(k.svDetailsText({ version: 'v1.1.9', view: 'course-by-month', rows: 5, match: 'AA' }), 'v1.1.9 · view: course-by-month · table rows: 5 · matched subject: AA');
  eq(k.svDetailsText({ version: 'v1.1.9', view: 'all', rows: 8, match: '' }), 'v1.1.9 · view: all · table rows: 8 · matched subject: no match');
});
t('content.js wiring: loud change path, characterData observer, unsupported banner, no storage write in settleScan', () => {
  const c = read('content.js');
  for (const s of ['settleScan(true)', 'characterData: true', 'Reading selected view…', 'Could not read this view. Press F5 and try again.', 'Viewing: unsupported view', 'class="sv-details"']) if (!c.includes(s)) throw new Error('missing: ' + s);
  const fn = c.slice(c.indexOf('function settleScan'), c.indexOf('function scanNow'));
  if (/safeStorageSet|storage\.local/.test(fn)) throw new Error('settleScan writes storage');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
