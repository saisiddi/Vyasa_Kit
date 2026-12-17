// Run: node tests/ledger.test.js   (synthetic data only)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const nodeCrypto = require('crypto');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// fake chrome.storage + navigator.locks (serialises, like the real lock)
const mem = {};
let setCalls = 0;
let chain = Promise.resolve();
const chromeStub = { runtime: {}, storage: { local: {
  get: (key, cb) => setTimeout(() => cb({ [key]: mem[key] ? JSON.parse(mem[key]) : undefined }), 1),
  set: (obj, cb) => setTimeout(() => { for (const [k, v] of Object.entries(obj)) mem[k] = JSON.stringify(v); setCalls++; cb && cb(); }, 1),
  remove: () => {},
} } };
const navigatorStub = { locks: { request: (_n, fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; } } };
const k = vm.runInNewContext(read('shared.js') + '\n' + read('detect-view.js') + '\n' + read('ledger.js') +
  '\n({ svMakeSnap, svSnapSame, svClassify, svDiff, svWhy, svSaneDays, svCorrections, svLatestCorrections, svDeltaPct, svRecentChanges, svRecordSnapshot, svWorkingDays, svBanner, svMergeDays, svThin, svLedgerSane, svLedgerEmpty, svLedgerUpdate, svHashName, svGuardCheck, svReadDisplayName, SV_STALE_MS, svChangesHTML })',
  { chrome: chromeStub, navigator: navigatorStub, crypto: nodeCrypto.webcrypto, TextEncoder, Date });

let pass = 0, fail = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

const subs = (a) => a.map(([code, total, present]) => ({ code, name: code, total, present }));
const snap = (t0, a, na = 0) => k.svMakeSnap(subs(a), { notApplicable: na }, t0);

t('decision table: ordered, first match wins', () => {
  const C = k.svClassify;
  eq(C(-1, 0), 'decrease'); eq(C(0, -1), 'decrease'); eq(C(2, 2, 1), 'not-applicable'); eq(C(0, 0, -1), 'not-applicable');
  eq(C(0, 0, 0), 'unchanged'); eq(C(0, 2, 0), 'present-only'); eq(C(3, 3), 'all-present'); eq(C(3, 0), 'all-absent'); eq(C(3, 1), 'mixed');
  eq(C(-1, 5, 1), 'decrease'); // decrease outranks Not Applicable
});
t('diff: totals, per-subject changes, percentage before and after (truncated)', () => {
  const d = k.svDiff(snap(1, [['AA', 10, 8], ['BB', 10, 10]]), snap(2, [['AA', 12, 9], ['BB', 10, 10]]));
  eq([d.dT, d.dP, d.rule, d.before, d.after], [2, 1, 'mixed', '90.0%', '86.3%']);
  eq(d.subs, [{ k: 'AA', dT: 2, dP: 1, rule: 'mixed', was: [10, 8], now: [12, 9] }]);
});
t('why: plain facts, including "percentage did not move"', () => {
  const d = k.svDiff(snap(1, [['AA', 10, 10]]), snap(2, [['AA', 12, 12]]));
  eq(k.svWhy(d), '2 new classes held, all attended. The percentage did not change at one decimal (100.0%).');
  eq(k.svWhy(k.svDiff(snap(1, [['AA', 4, 3]]), snap(2, [['AA', 5, 3]]))), '1 new class held, 0 attended.'.replace('0 attended', 'none attended'));
  eq(k.svWhy(k.svDiff(snap(1, [['AA', 4, 3]], 0), snap(2, [['AA', 4, 3]], 2))), 'Classes marked Not Applicable changed by +2. The portal does not say how these count.');
});
t('recording: first snapshot, unchanged read, changed read; seen time always moves', () => {
  const L = k.svLedgerEmpty();
  eq(k.svRecordSnapshot(L, snap(10, [['AA', 4, 3]])), { added: true, diff: null });
  eq(k.svRecordSnapshot(L, snap(20, [['AA', 4, 3]])), { added: false, diff: null });
  eq(L.seen, 20); eq(L.snaps.length, 1);
  const r = k.svRecordSnapshot(L, snap(30, [['AA', 5, 4]]));
  eq([r.added, r.diff.rule, L.snaps.length], [true, 'all-present', 2]);
});
t('recent changes: newest first, unchanged pairs skipped', () => {
  const L = k.svLedgerEmpty();
  [[1, [['AA', 4, 3]]], [2, [['AA', 5, 4]]], [3, [['AA', 5, 4]]], [4, [['AA', 7, 5]]]].forEach(([t0, a]) => k.svRecordSnapshot(L, snap(t0, a)));
  eq(k.svRecentChanges(L).map((c) => c.rule), ['mixed', 'all-present']);
  eq(k.svRecentChanges(L, 1).length, 1);
});
t('working days skip weekends (Fri 2026-12-11 to Mon 12-14 = 1; to Tue = 2; Sat to Sun = 0; same day = 0)', () => {
  const D = (d, h = 12) => new Date(2026, 11, d, h).getTime();
  eq(k.svWorkingDays(D(11), D(14)), 1); eq(k.svWorkingDays(D(11), D(15)), 2); eq(k.svWorkingDays(D(12), D(13)), 0);
  eq(k.svWorkingDays(D(14, 8), D(14, 18)), 0); eq(k.svWorkingDays(D(14), D(11)), 0); eq(k.svWorkingDays(D(7), D(14)), 5);
});
t('banner priority: stale > Not Applicable > unchanged / N working days', () => {
  const now = new Date(2026, 11, 14, 12).getTime(); // Monday
  const L = k.svLedgerEmpty(); k.svRecordSnapshot(L, snap(new Date(2026, 11, 8, 12).getTime(), [['AA', 4, 3]])); // Tuesday
  const na = { added: true, diff: { dNA: 2 } }, unch = { added: false, diff: null };
  eq(k.svBanner({ scrapedAt: now - k.SV_STALE_MS - 1, ledger: L, visit: na, now }).kind, 'stale');
  eq(k.svBanner({ scrapedAt: now, ledger: L, visit: na, now }).kind, 'not-applicable');
  eq(k.svBanner({ scrapedAt: now, ledger: L, visit: unch, now }).kind, 'nday'); // Tue to Mon = 4 working days
  const L2 = k.svLedgerEmpty(); k.svRecordSnapshot(L2, snap(new Date(2026, 11, 14, 9).getTime(), [['AA', 4, 3]]));
  eq(k.svBanner({ scrapedAt: now, ledger: L2, visit: unch, now }).kind, 'unchanged');
  eq(k.svBanner({ scrapedAt: now, ledger: L2, visit: { added: true, diff: { dNA: 0 } }, now }), null);
});
t('per-date record: month replaced, Present/Absent list kept only while the count still matches', () => {
  const L = k.svLedgerEmpty();
  k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 2, s: 'PA' }, { d: 9, n: 1, s: null }] });
  eq(L.days.AAA111, { '2026-12-02': { n: 2, s: 'PA' }, '2026-12-09': { n: 1 } });
  eq(k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 2, s: null }, { d: 9, n: 1, s: null }] }), false); // nothing new
  eq(L.days.AAA111['2026-12-02'].s, 'PA');
  k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 3, s: null }] }); // count changed: list no longer trusted; Dec 9 gone
  eq(L.days.AAA111, { '2026-12-02': { n: 3 } });
  k.svMergeDays(L, 'AAA111', { year: 2026, month: 11, days: [{ d: 5, n: 1, s: 'P' }] }); // other months untouched
  eq(Object.keys(L.days.AAA111).sort(), ['2026-11-05', '2026-12-02']);
  eq(L.days.BBB222, undefined);
});
t('storage cap: oldest snapshots are thinned (first and newest kept), then oldest dates', () => {
  const L = k.svLedgerEmpty();
  for (let i = 0; i < 400; i++) L.snaps.push(snap(i, [['AA', 100 + i, 50 + i], ['BB', 90 + i, 40 + i]]));
  const first = L.snaps[0], last = L.snaps[399];
  k.svThin(L, 20000);
  if (JSON.stringify(L).length > 20000) throw new Error('still over the cap');
  eq([L.snaps[0].t, L.snaps[L.snaps.length - 1].t], [first.t, last.t]);
  if (L.snaps.length < 3) throw new Error('thinned too far');
  const D = k.svLedgerEmpty(); for (let d = 1; d <= 28; d++) k.svMergeDays(D, 'C', { year: 2026, month: 1 + (d % 12), days: [{ d, n: 1, s: null }] });
  k.svThin(D, 400); if (JSON.stringify(D).length > 400) throw new Error('dates not thinned');
});
t('malformed stored ledgers become empty ones', () => {
  for (const bad of [null, 5, {}, { v: 2, snaps: [], days: {} }, { v: 1, snaps: 'x', days: {} }]) eq(k.svLedgerSane(bad), k.svLedgerEmpty());
  eq(k.svLedgerSane({ v: 1, snaps: [{ t: 1 }, { t: 2, tk: 1, pr: 1, s: {} }], days: {} }).snaps.length, 1);
});
t('two tabs updating at once: both changes survive (lock serialises read-modify-write)', async () => {
  const A = k.svLedgerUpdate((L) => k.svRecordSnapshot(L, snap(1, [['AA', 4, 3]])));
  const B = k.svLedgerUpdate((L) => k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 1, s: 'P' }] }));
  await Promise.all([A, B]);
  const L = JSON.parse(mem.svyasaLedger);
  eq([L.snaps.length, Object.keys(L.days.AAA111).length], [1, 1]);
});
t('guard: new, same, different, no name; the name is never stored; salt differs per install', async () => {
  const a = await k.svGuardCheck(undefined, 'Sample Student [ STUDENT ]'.replace(/\[.*\]/, ''));
  eq(a.state, 'new'); eq(a.record.hash.length, 64);
  if (JSON.stringify(a.record).toLowerCase().includes('sample')) throw new Error('name leaked into the record');
  eq((await k.svGuardCheck(a.record, '  sample   STUDENT ')).state, 'same'); // spacing and case do not matter
  eq((await k.svGuardCheck(a.record, 'Other Person')).state, 'different');
  eq((await k.svGuardCheck(a.record, '')).state, 'noname');
  const b = await k.svGuardCheck(undefined, 'Sample Student');
  if (a.record.hash === b.record.hash) throw new Error('same hash across installs');
});
t('display name is read from the top bar only, brackets stripped', () => {
  const doc = { querySelector: (s) => (s === 'header .role-menu' ? { textContent: ' Sample Student  [ STUDENT ] ' } : null) };
  eq(k.svReadDisplayName(doc), 'Sample Student'); eq(k.svReadDisplayName({ querySelector: () => null }), '');
});
t('no USN, Marks Card or network anywhere in ledger.js', () => {
  const src = read('ledger.js');
  for (const bad of ['usn', 'marks card', 'fetch(', 'XMLHttpRequest', 'localStorage', 'document.cookie']) if (src.toLowerCase().replace(/the usn is never read/g, '').includes(bad.toLowerCase())) throw new Error('found ' + bad);
});
t('panel markup: recent changes are labelled, escaped, and use real data only', () => {
  const L = k.svLedgerEmpty();
  k.svRecordSnapshot(L, snap(Date.now() - 5000, [['<b>X', 4, 3]])); k.svRecordSnapshot(L, snap(Date.now(), [['<b>X', 6, 4]]));
  const h = k.svChangesHTML(L);
  if (!h.includes('inferred from your visits') || !h.includes('2 new classes held, 1 attended.') || h.includes('<b>X')) throw new Error(h);
  eq(k.svChangesHTML(k.svLedgerEmpty()), '');
  k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 2, s: 'PA' }, { d: 9, n: 1, s: null }] });
  eq(L.days.AAA111, { '2026-12-02': { n: 2, s: 'PA' }, '2026-12-09': { n: 1 } });
});
t('extension code on the portal: only calendar day cells are ever clicked; no synthetic events, submits or network', () => {
  for (const f of ['content.js', 'detect-view.js', 'ledger.js', 'scores.js', 'shared.js']) {
    const src = read(f).replace(/^\s*\/\/.*$/gm, '');
    for (const bad of ['dispatchEvent(', '.submit(', 'requestSubmit', 'XMLHttpRequest', 'fetch(', 'sendBeacon', 'WebSocket', 'eval(', 'new Function']) if (src.includes(bad)) throw new Error(f + ' uses ' + bad);
    if (f !== 'content.js' && src.includes('.click(')) throw new Error(f + ' clicks');
  }
  // content.js: the only .click() targets are the open calendar day (c / o) and the day to restore, all taken from mwl-calendar-month-cell
  const calls = read('content.js').replace(/^\s*\/\/.*$/gm, '').match(/[^\n]*\.click\([^\n]*/g) || [];
  for (const line of calls) if (!/\bc\.click\(|\bo\.click\(|dayCells\(\)/.test(line)) throw new Error('unexpected click: ' + line.trim());
  const c = read('content.js');
  if (!c.includes("querySelector('mwl-calendar-month-cell.cal-open')") || !c.includes('mwl-calendar-month-cell.cal-in-month.cal-has-events')) throw new Error('day cell selectors changed');
});
t('content.js: every storage write sits behind the guard (writesAllowed) and the USN / Marks Card are never touched', () => {
  const c = read('content.js');
  for (const fn of ['function recordFull', 'function recordCalendar', 'function scanScores']) {
    const at = c.indexOf(fn), end = c.indexOf('\nfunction ', at + 10);
    const body = c.slice(at, end < 0 ? at + 1500 : end);
    if (!body.includes('writesAllowed()')) throw new Error(fn + ' does not check the guard');
    const w = body.search(/safeStorageSet|svLedgerUpdate/);
    if (w >= 0 && body.indexOf('writesAllowed()') > w) throw new Error(fn + ' writes before it checks the guard');
  }
  if (!c.includes('if (writesAllowed()) { safeStorageSet({ svyasaAttendance')) throw new Error('commit not guarded');
  for (const f of ['content.js', 'ledger.js', 'scores.js']) if (/marks\s*card|\busn\b/i.test(read(f).replace(/the USN is never read/gi, '').replace(/The USN is never read\./g, ''))) throw new Error(f + ' mentions USN or Marks Card');
});

const fix = (a, b) => k.svCorrections(k.svDiff(snap(1, [['DD', ...a]]), snap(2, [['DD', ...b]])));
t('corrections: present up, 43/59 -> 44/59 = +1.6% (cut, not rounded)', () => eq(fix([59, 43], [59, 44]), ['DD: 1 past class changed to present (+1.6%)']));
t('corrections: several at once, 43/59 -> 45/59 = +3.3%', () => eq(fix([59, 43], [59, 45]), ['DD: 2 past classes changed to present (+3.3%)']));
t('corrections: present down, 44/59 -> 43/59 = \u22121.6%', () => eq(fix([59, 44], [59, 43]), ['DD: 1 past class changed to absent (\u22121.6%)']));
t('corrections: held classes down, 44/59 -> 44/58 = +1.2%', () => eq(fix([59, 44], [58, 44]), ['DD: 1 class removed or marked Not Applicable (+1.2%)']));
t('corrections: two classes removed, 44/59 -> 44/57', () => eq(fix([59, 44], [57, 44]), ['DD: 2 classes removed or marked Not Applicable (+2.6%)']));
t('corrections: new classes held are not corrections; unchanged is empty', () => { eq(fix([59, 43], [60, 44]), []); eq(fix([59, 43], [59, 43]), []); });
t('corrections: one line per corrected subject', () => {
  const d = k.svDiff(snap(1, [['AA', 10, 5], ['BB', 59, 43], ['CC', 8, 8]]), snap(2, [['AA', 10, 6], ['BB', 59, 44], ['CC', 8, 8]]));
  eq(k.svCorrections(d), ['AA: 1 past class changed to present (+10.0%)', 'BB: 1 past class changed to present (+1.6%)']);
});
t('corrections: shown only while the latest read made the latest snapshot ("until the next full read")', () => {
  const L = k.svLedgerEmpty ? k.svLedgerEmpty() : { v: 1, snaps: [], seen: 0, days: {} };
  const a = snap(1000, [['DD', 59, 43]]), b = snap(2000, [['DD', 59, 44]]);
  k.svRecordSnapshot(L, a); k.svRecordSnapshot(L, b);
  eq(k.svLatestCorrections(L), ['DD: 1 past class changed to present (+1.6%)']);
  k.svRecordSnapshot(L, snap(3000, [['DD', 59, 44]])); // next full read, nothing new
  eq(k.svLatestCorrections(L), []);
});
t('corrections: also listed under Recent changes', () => {
  const L = { v: 1, snaps: [snap(1000, [['DD', 59, 43]]), snap(2000, [['DD', 59, 44]])], seen: 2000, days: {} };
  if (!k.svChangesHTML(L).includes('DD: 1 past class changed to present (+1.6%)')) throw new Error('missing in Recent changes');
});

t('sanitize: stored days are clamped (count 1-12, P/A string of the same length, date keys)', () => {
  const d = k.svSaneDays({ FDS: { '2026-12-01': { n: 1, s: 'P' }, '2026-12-02': { n: 1e9, s: 'P' }, '2026-12-03': { n: 2, s: 'PX' }, '2026-12-04': { n: 2, s: 'P' }, bad: { n: 1 } }, XX: 5 });
  eq(d, { FDS: { '2026-12-01': { n: 1, s: 'P' }, '2026-12-03': { n: 2 }, '2026-12-04': { n: 2 } } });
});
t('why: present rising by more than the new classes is not described as all attended', () => {
  const w = k.svWhy(k.svDiff(snap(1, [['DD', 59, 43]]), snap(2, [['DD', 60, 46]])));
  if (/3 attended/.test(w) || !/present rose by 3/.test(w)) throw new Error(w);
});
t('ledger write is skipped while the clear gate is up', async () => {
  const before = setCalls;
  const r = await k.svLedgerUpdate((L) => { L.seen = 5; return 'x'; }, () => true);
  eq(r.result, null); eq(setCalls, before);
  const r2 = await k.svLedgerUpdate((L) => 'y', () => false);
  eq(r2.result, 'y');
});
(async () => {
  for (const [name, fn] of tests) { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
