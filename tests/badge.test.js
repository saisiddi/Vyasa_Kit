// Run: node tests/badge.test.js   (synthetic numbers only)
const fs = require('fs'), vm = require('vm'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(['shared.js', 'badge.js'].map(read).join('\n') + '\n({ svBadgeState })', { console });
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n     ' + e.message); } };
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const now = new Date(2026, 11, 16, 12, 0).getTime(), H = 3600e3, D = 24 * H;
const sub = (code, present, total, extra) => ({ name: code + ' course', code, present, total, ...extra });
const data = (subjects, ago = H) => ({ subjects, scrapedAt: now - ago });
const B = (d, v) => k.svBadgeState(d, v, now);
const lines = (b) => b.title.split('\n');

t('no data -> ? grey', () => { for (const d of [null, undefined, {}, data([])]) { const b = B(d); eq([b.text, b.color, b.state, b.iconKey], ['?', '#75757d', 'unknown', 'unknown']); } });
t('missing scrapedAt -> unknown', () => eq(B({ subjects: [sub('OS', 90, 100)] }).state, 'unknown'));
t('stale: exactly 3 days is fresh, 1 ms more is unknown', () => {
  eq(B(data([sub('OS', 90, 100)], 3 * D)).state, 'safe');
  const b = B(data([sub('OS', 90, 100)], 3 * D + 1)); eq([b.text, b.state], ['?', 'unknown']);
});
t('stale beats below', () => eq(B(data([sub('OS', 1, 100)], 4 * D)).state, 'unknown'));
t('below: count, red; 74/100 is below', () => {
  const b = B(data([sub('OS', 74, 100), sub('DS', 50, 100), sub('CN', 90, 100)]));
  eq([b.text, b.color, b.state], ['2', '#E24B4A', 'below']);
});
t('multiple below: tooltip names worst and closest-to-safe', () => {
  const l = lines(B(data([sub('OS', 74, 100), sub('DS', 50, 100)]))); // OS needs 4, DS needs 100
  eq(l, ['2 subjects below 75%', 'DS needs 100 more', 'Closest to safe: OS needs 4 more', 'Updated today']);
});
t('one below: singular, no closest line', () => eq(lines(B(data([sub('OS', 74, 100), sub('DS', 90, 100)]))), ['1 subject below 75%', 'OS needs 4 more', 'Updated today']));
t('exactly 75% is not below; missing next class drops it -> ! amber', () => {
  const b = B(data([sub('OS', 75, 100), sub('DS', 90, 100)]));
  eq([b.text, b.color, b.state], ['!', '#E5A12A', 'edge']);
  eq(lines(b)[0], 'One miss away: OS');
});
t('one miss away: 76/100 drops (76/101=75.2 ok) -> safe; 3/4 drops; 6/8 drops', () => {
  eq(B(data([sub('OS', 76, 100)])).state, 'safe');
  eq(B(data([sub('OS', 3, 4)])).state, 'edge');
  eq(B(data([sub('OS', 75, 100), sub('DS', 76, 100)])).state, 'edge');
});
t('weight 2 period makes a subject one miss away', () => eq(B(data([sub('LAB', 76, 100, { weight: 2 })])).state, 'edge'));
t('safe: +N of tightest subject, floored', () => {
  const b = B(data([sub('OS', 90, 100), sub('DS', 80, 100), sub('CN', 100, 100)])); // DS floor(8000/75)-100 = 6
  eq([b.text, b.color, b.state, b.iconKey], ['+6', '#1D9E75', 'safe', 'safe']);
  eq(lines(b), ['All subjects safe', 'DS can skip 6', 'Updated today']);
});
t('tightest-subject skip count is the minimum', () => eq(B(data([sub('A', 100, 100), sub('B', 78, 100)])).text, '+4')); // floor(7800/75)=104
t('updated line: yesterday and older date', () => {
  eq(lines(B(data([sub('OS', 90, 100)], 30 * H))).pop(), 'Updated yesterday');
  const old = lines(B(data([sub('OS', 90, 100)], 2 * D + 6 * H))).pop();
  if (!/^Updated .*\d/.test(old) || /today|yesterday/.test(old)) throw new Error(old);
});
t('filtered view never changes the badge', () => {
  const d = data([sub('OS', 74, 100)]);
  eq(B(d, { filtered: true, at: now - 1000 }), B(d, undefined));
  eq(B(d, { filtered: true, at: now - 1000 }).state, 'below');
});
t('tooltip has no more than 4 lines and uses code only', () => {
  const b = B(data([sub('OS', 74, 100), sub('DS', 50, 100)])); if (lines(b).length > 4 || /course/.test(b.title)) throw new Error(b.title);
});
t('stale badge: re-checked on popup open and portal page load by message (no timers, no alarms permission)', () => {
  const bg = read('background.js'), m = JSON.parse(read('manifest.json'));
  if (!/onMessage\.addListener\(\(msg, sender\) => \{\s*if \(sender\.id === chrome\.runtime\.id && msg && msg\.type === 'vk-recheck'\) refreshBadge/.test(bg)) throw new Error('background does not re-check on message from itself only');
  if (!read('popup.js').includes("type: 'vk-recheck'") || !read('content.js').includes("type: 'vk-recheck'")) throw new Error('popup or content script does not send the re-check');
  if (/setInterval|setTimeout|alarms/.test(bg) || (m.permissions || []).includes('alarms')) throw new Error('timer or alarms used');
});
t('release: the CHANGELOG top entry equals the manifest version', () => {
  const v = JSON.parse(read('manifest.json')).version, top = /^## (\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'));
  if (!top || top[1] !== v) throw new Error(`manifest ${v} vs CHANGELOG ${top && top[1]}`);
});
t('popup: renders with the panel view (svAllMode) and loads modes.js after shared.js', () => {
  const h = read('popup.html'), j = read('popup.js');
  if (!/shared\.js[\s\S]*detect-view\.js[\s\S]*ledger\.js[\s\S]*scores\.js[\s\S]*modes\.js[\s\S]*popup\.js/.test(h)) throw new Error('popup.html must load the files modes.js uses (svPctDown, svPad ...) in order');
  if (!j.includes('svAllMode(subs') || j.includes('svReportHTML(')) throw new Error('popup.js still renders the old report');
});
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
