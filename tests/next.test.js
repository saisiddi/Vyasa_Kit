// Run: node tests/next.test.js   (synthetic numbers only)
const fs = require('fs'), vm = require('vm'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(['shared.js', 'detect-view.js', 'ledger.js', 'scores.js', 'modes.js'].map(read).join('\n') + '\n({ svNext, svSanitize, svAllMode, svPctDown })', { console });
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n     ' + e.message); } };
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const pick = (x) => [x.attend, x.attendTo, x.miss, x.missTo, x.dropsBelow];

t('21 of 31: attend (22/32 - 21/31) = +1.0, miss (21/32 - 21/31) = -2.1, results cut not rounded up', () => {
  eq(pick(k.svNext(21, 31)), [1, 68.7, -2.1, 65.6, false]); // 67.7 -> 68.7 -> 65.6
});
t('the numbers a student sees add up: shown current + shown delta == shown new, for 1,000 random pairs (and both directions)', () => {
  let seed = 12345; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const tenths = (txt) => Math.round(parseFloat(txt) * 10);
  for (let i = 0; i < 1000; i++) {
    const t = 1 + rnd(400), a = rnd(t + 1), w = 1 + rnd(3);
    const x = k.svNext(a, t, w), cur = tenths(k.svPctDown(a, t));
    if (cur + Math.round(x.attend * 10) !== tenths(k.svPctDown(a + w, t + w))) throw new Error(`attend ${a}/${t} w${w}`);
    if (cur + Math.round(x.miss * 10) !== tenths(k.svPctDown(a, t + w))) throw new Error(`miss ${a}/${t} w${w}`);
    if (x.attendTo !== parseFloat(k.svPctDown(a + w, t + w)) || x.missTo !== parseFloat(k.svPctDown(a, t + w))) throw new Error(`result ${a}/${t}`);
    if (Object.is(x.attend, -0) || Object.is(x.miss, -0)) throw new Error('-0');
  }
});
t('the rendered row adds up too: the bar % plus the shown deltas equal the shown results', () => {
  const subs = [[21, 31], [3, 4], [10, 10], [0, 10], [749, 1000], [17, 23], [5, 7], [88, 120]].map(([p, q], i) => ({ name: 'S' + i, code: 'CODE' + i, present: p, total: q }));
  const text = k.svAllMode(subs).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  subs.forEach((s) => {
    const cur = k.svPctDown(s.present, s.total), m = new RegExp(`${s.code} ${cur.replace('.', '\\.')}.*?Attend next → ([\\d.]+)% \\(([+−]?[\\d.]+)%\\) Miss next → ([\\d.]+)% \\(([+−]?[\\d.]+)%\\)`).exec(text);
    if (!m) throw new Error('row not found for ' + s.code + ' in ' + text.slice(0, 400));
    const num = (x) => parseFloat(x.replace('−', '-'));
    const c = Math.round(parseFloat(cur) * 10);
    if (c + Math.round(num(m[2]) * 10) !== Math.round(num(m[1]) * 10)) throw new Error(`attend row ${s.code}`);
    if (c + Math.round(num(m[4]) * 10) !== Math.round(num(m[3]) * 10)) throw new Error(`miss row ${s.code}`);
  });
});
t('t = 0: no numbers at all', () => { eq(k.svNext(0, 0), { none: true }); eq(k.svNext(0, -3), { none: true }); });
t('100%: attending changes nothing (0, never -0.0), missing costs 9.1', () => {
  const x = k.svNext(10, 10); eq(pick(x), [0, 100, -9.1, 90.9, false]); if (Object.is(x.attend, -0)) throw new Error('-0');
});
t('0 of 10: missing next is 0, not -0.0', () => { const x = k.svNext(0, 10); eq(x.miss, 0); if (Object.is(x.miss, -0)) throw new Error('-0'); eq(x.attend, 9); }); // 1/11 = 9.09 cut to 9.0
t('right at 75% (3 of 4): attend +5.0 to 80, miss -15.0 to 60, and it is flagged', () => { eq(pick(k.svNext(3, 4)), [5, 80, -15, 60, true]); });
t('flag only when it meets the threshold now and a miss pushes it below: 80% stays, 75% flagged, 74% (already below) not flagged', () => {
  eq(k.svNext(16, 20).dropsBelow, false);  // 100*16=1600 >= 75*21=1575
  eq(k.svNext(15, 20).dropsBelow, true);
  eq(k.svNext(74, 100).dropsBelow, false);
  eq(k.svNext(749, 1000).dropsBelow, false);
  eq(k.svNext(750, 1000).dropsBelow, true);
});
t('weight 2 (a lab): t+2 for both, a+2 when attending', () => { eq(pick(k.svNext(3, 4, 2)), [8.3, 83.3, -25, 50, true]); eq(k.svNext(3, 4, 2).w, 2); eq(pick(k.svNext(3, 4, 1)), pick(k.svNext(3, 4))); });
t('a bad weight falls back to 1', () => { eq(k.svNext(3, 4, 0).w, 1); eq(k.svNext(3, 4, NaN).w, 1); });
t('weight is kept only when the data says 2-4', () => {
  eq(k.svSanitize([{ name: 'A', present: 3, total: 4, weight: 2 }, { name: 'B', present: 3, total: 4 }, { name: 'C', present: 3, total: 4, weight: 9 }]).map((s) => s.weight), [2, undefined, undefined]);
});
t('the panel row shows both lines, the resulting %, the warning, and the existing overall numbers', () => {
  const h = k.svAllMode([{ name: 'Alpha', code: 'AAA111', present: 21, total: 31 }, { name: 'Beta', code: 'BBB222', present: 3, total: 4 }]);
  const text = h.replace(/<[^>]+>/g, '');
  for (const x of ['Next class: attend +1.0% · miss −2.1%', 'Next class: attend +5.0% · miss −15.0%', 'Attend next → 68.7% (+1.0%)', 'Miss next → 65.6% (−2.1%)', 'Attend next → 80.0% (+5.0%)', 'Miss next → 60.0% (−15.0%)', 'below 75%', 'Overall: 24 present of 35 classes']) if (!text.includes(x)) throw new Error('missing ' + x + ' in ' + text.slice(0, 700));
  if ((h.match(/sv-nx-warn/g) || []).length !== 1) throw new Error('exactly one subject should carry the warning');
  if (text.includes('−0.0') || text.includes('-0.0')) throw new Error('-0.0 shown');
});
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
