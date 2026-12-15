// Run: node tests/verdict.test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'shared.js'), 'utf8');
const load = (src) => vm.runInNewContext(src + '\n({ svVerdict, svVerdictHTML, svStats, svReportHTML, svSanitize, svBadge, svFreshness, svRuleNote, svCaptureRows, svRestoreRows })');
const { svVerdict, svVerdictHTML, svStats, svReportHTML, svSanitize, svBadge, svFreshness, svRuleNote, svCaptureRows, svRestoreRows } = load(code);

const sub = (code, present, total) => ({ name: code, code, present, total });
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); }
}
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const pick = (v, ...k) => Object.fromEntries(k.map((x) => [x, v[x]]));

// Screenshot case: EC 5/16 -> needs 3*16-4*5 = 28
const shot = [sub('EC', 5, 16), sub('YOGA', 30, 30), sub('ENG', 40, 45)];

t('per-subject: subject needing 28 more -> do not skip', () => {
  eq(pick(svVerdict(shot, 'per-subject'), 'kind', 'subject', 'n'), { kind: 'attend', subject: 'EC', n: 28 });
});
t('per-subject: overall still positive but headline says do not skip', () => {
  const v = svVerdict(shot, 'per-subject');
  if (!(v.overall.canBunk > 0)) throw new Error('overall should have spare');
  if (!svVerdictHTML(v).head.startsWith('Do not skip')) throw new Error(svVerdictHTML(v).head);
});
t('per-subject: picks the worst of several below-75 subjects', () => {
  eq(pick(svVerdict([sub('A', 10, 16), sub('B', 5, 16), sub('C', 40, 40)], 'per-subject'), 'subject', 'n'), { subject: 'B', n: 28 });
});
t('per-subject: all safe -> skip in the least-buffer subject', () => {
  // A 30/30 -> floor(40)-30 = 10 ; B 18/20 -> floor(24)-20 = 4
  eq(pick(svVerdict([sub('A', 30, 30), sub('B', 18, 20)], 'per-subject'), 'kind', 'subject', 'n'), { kind: 'skip', subject: 'B', n: 4 });
});
t('exactly 75% in one subject -> edge, do not skip it', () => {
  eq(pick(svVerdict([sub('A', 30, 40), sub('B', 40, 40)], 'per-subject'), 'kind', 'subject', 'n'), { kind: 'edge', subject: 'A', n: 0 });
});
t('exactly 75%: svStats says meets, 0 spare, 0 needed', () => {
  const s = svStats(3, 4);
  eq([s.canBunk, s.needToAttend, s.pct], [0, 0, 75]);
});
t('rounding: safe-skips round DOWN (p=10,t=12 -> 13.33-12 = 1)', () => {
  eq(svStats(10, 12).canBunk, 1);
});
t('rounding: needed classes round UP (p=1,t=2 -> (150-100)/25 = 2; p=7,t=10 -> 1.0->1; p=2,t=3 -> ceil(0.25*... )', () => {
  eq(svStats(1, 2).needToAttend, 2);   // (1+2)/(2+2)=75%
  eq(svStats(7, 10).needToAttend, 2);  // 3*10-28 = 2 -> (7+2)/(10+2)=75%
  eq(svStats(2, 3).needToAttend, 1);   // 3*3-8 = 1 -> 3/4
});
t('needed count is sufficient and minimal', () => {
  for (let tot = 1; tot <= 40; tot++) for (let p = 0; p <= tot; p++) {
    const { needToAttend: a, canBunk: b } = svStats(p, tot);
    if (a > 0) {
      if (4 * (p + a) < 3 * (tot + a)) throw new Error(`insufficient ${p}/${tot} a=${a}`);
      if (4 * (p + a - 1) >= 3 * (tot + a - 1)) throw new Error(`not minimal ${p}/${tot} a=${a}`);
    } else {
      if (4 * p < 3 * (tot + b)) throw new Error(`skip too many ${p}/${tot} b=${b}`);
      if (4 * p >= 3 * (tot + b + 1)) throw new Error(`skip not maximal ${p}/${tot} b=${b}`);
    }
  }
});
t('zero classes held: subject is ignored, others still decide', () => {
  eq(pick(svVerdict([sub('Z', 0, 0), sub('A', 30, 30)], 'per-subject'), 'kind', 'subject'), { kind: 'skip', subject: 'A' });
});
t('zero classes held in every subject -> none', () => {
  eq(svVerdict([sub('Z', 0, 0)], 'per-subject').kind, 'none');
});
t('missing data (undefined, null, junk) -> none, no throw', () => {
  for (const bad of [undefined, null, 'x', [], [null, {}, { name: 'A', present: 'a', total: 5 }]]) eq(svVerdict(bad, 'per-subject').kind, 'none');
});
t('present > total is clamped', () => {
  eq(svSanitize([sub('A', 50, 40)])[0].present, 40);
});
t('overall mode: aggregate headline, warning names the low subject', () => {
  const v = svVerdict(shot, 'overall');
  eq(pick(v, 'kind', 'n'), { kind: 'skip', n: v.overall.canBunk });
  eq(pick(v.warn, 'subject', 'n'), { subject: 'EC', n: 28 });
  if (!svVerdictHTML(v).sub.includes('Warning')) throw new Error('no warning line');
});
t('overall mode: nothing below 75 -> tightest-subject secondary line, no warning', () => {
  const v = svVerdict([sub('A', 30, 30), sub('B', 18, 20)], 'overall');
  eq([v.warn, v.tight.subject, v.tight.n], [null, 'B', 4]);
});
t('overall mode: aggregate below 75 -> attend', () => {
  eq(pick(svVerdict([sub('A', 5, 16), sub('B', 10, 20)], 'overall'), 'kind', 'n'), { kind: 'attend', n: 3 * 36 - 4 * 15 });
});
t('HTML escapes a hostile subject name', () => {
  const html = svVerdictHTML(svVerdict([sub('<img onerror=x>', 1, 10)], 'per-subject')).head;
  if (html.includes('<img')) throw new Error(html);
});
t('full report renders in both rules without throwing and shows the rule note', () => {
  const html = svReportHTML(svSanitize(shot));
  if (!html.includes('Rule: 75% per subject (confirmed)')) throw new Error('note missing');
});

// ── Toolbar badge ─────────────────────────────────────────────────
const RED = '#dc2626', GREEN = '#16a34a', AMBER = '#b45309';
const b = (subs, rule) => { const x = svBadge(subs, rule); return [x.text, x.color]; };

t('badge per-subject: 2 subjects below -> red "2"', () => {
  eq(b([sub('A', 5, 16), sub('B', 10, 20), sub('C', 40, 40)], 'per-subject'), ['2', RED]);
});
t('badge per-subject: screenshot case (one below) -> red "1" even though overall is fine', () => {
  eq(b(shot, 'per-subject'), ['1', RED]);
});
t('badge per-subject: all safe -> green, least-buffer skip count', () => {
  eq(b([sub('A', 30, 30), sub('B', 18, 20)], 'per-subject'), ['4', GREEN]);
});
t('badge per-subject: exactly 75% -> amber "0"', () => {
  eq(b([sub('A', 30, 40), sub('B', 40, 40)], 'per-subject'), ['0', AMBER]);
});
t('badge: no data / zero classes -> empty text', () => {
  eq(b(undefined, 'per-subject')[0], '');
  eq(b([sub('Z', 0, 0)], 'overall')[0], '');
});
t('badge overall: healthy overall + one subject below -> amber, overall %', () => {
  eq(b([sub('A', 5, 16), sub('B', 40, 40), sub('C', 40, 40)], 'overall'), ['88%', AMBER]);
});
t('badge overall: everything fine -> green %', () => {
  eq(b([sub('A', 40, 40), sub('B', 38, 40)], 'overall'), ['97%', GREEN]);
});
t('badge overall: overall far below -> red', () => {
  eq(b([sub('A', 5, 20)], 'overall'), ['25%', RED]);
});
t('badge title equals the popup headline as plain text', () => {
  const v = svVerdict(shot, 'per-subject');
  const title = svBadge(shot, 'per-subject').title;
  if (!title.startsWith('Do not skip: EC needs 28 more classes to reach 75%')) throw new Error(title);
  if (/[<>]/.test(title)) throw new Error('html in title');
  if (!title.includes(svVerdictHTML(v, true).sub)) throw new Error('sub missing');
});
t('MIN_PERCENT drives everything: at 80 the ruler and maths follow', () => {
  const k = load(code.replace('const MIN_PERCENT = 75;', 'const MIN_PERCENT = 80;'));
  eq(k.svStats(4, 5).needToAttend, 0);          // exactly 80%
  eq(k.svStats(3, 5).needToAttend, 5);          // (3+5)/(5+5)=80%
  const html = k.svReportHTML(k.svSanitize([sub('A', 3, 5)]));
  if (!html.includes('>80%<') || html.includes('>75%<')) throw new Error('ruler label not 80');
  if (!html.includes('data-cols=')) throw new Error('cols missing');
});

// ── Freshness / stale label ───────────────────────────────────────
const T0 = new Date(2026, 11, 15, 14, 32).getTime();
t('freshness: 5 minutes old -> not stale, "Data read from the portal at"', () => {
  const f = svFreshness(T0, T0 + 5 * 60000);
  eq(f.stale, false);
  if (!f.label.startsWith('Data read from the portal at ') || f.label.includes('out of date')) throw new Error(f.label);
});
t('freshness: exactly 10 minutes -> not stale; 10 min + 1 s -> stale', () => {
  eq(svFreshness(T0, T0 + 600000).stale, false);
  const f = svFreshness(T0, T0 + 601000);
  eq(f.stale, true);
  if (!f.label.endsWith('may be out of date')) throw new Error(f.label);
});
t('freshness: read yesterday -> stale and shows a date', () => {
  const f = svFreshness(T0, T0 + 24 * 3600000);
  eq(f.stale, true);
  if (!/Dec/.test(f.label) && !/15/.test(f.label)) throw new Error(f.label);
});
t('freshness: missing / junk timestamp -> stale, no throw', () => {
  for (const bad of [undefined, null, NaN, 'x']) eq(svFreshness(bad, T0).stale, true);
});
t('freshness: future timestamp (clock skew) is not stale', () => {
  eq(svFreshness(T0 + 60000, T0).stale, false);
});
t('rule note wording is definite', () => {
  eq(svRuleNote(), 'Rule: 75% per subject (confirmed)');
});

// ── Row state survives a re-render (fake DOM: no browser needed) ──
function fakeRow(k, p, tt, n = 1, open = false) {
  const el = (extra = {}) => ({ innerHTML: '', hidden: true, attrs: {}, setAttribute(a, v) { this.attrs[a] = v; }, ...extra });
  const parts = { '.sv-n': el(), '.sv-results': el(), '.sv-row-btn': el(), '.sv-plan': el() };
  const cls = new Set(open ? ['sv-row', 'sv-open'] : ['sv-row']);
  return { dataset: { k, p, t: tt, n }, classList: { contains: (c) => cls.has(c), add: (c) => cls.add(c) }, querySelector: (s) => parts[s], parts, cls };
}
const rootOf = (rows) => ({ querySelectorAll: () => rows });

t('re-render: open row and stepper count are restored by subject key', () => {
  const old = [fakeRow('EC', 5, 16, 3, true), fakeRow('ENG', 40, 45, 1, false)];
  const state = svCaptureRows(rootOf(old));
  eq(Object.keys(state), ['EC']);                       // untouched rows are not stored
  const fresh = [fakeRow('ENG', 40, 45), fakeRow('EC', 5, 16)]; // order changed after new data
  svRestoreRows(rootOf(fresh), state);
  const ec = fresh[1];
  eq([ec.dataset.n, ec.cls.has('sv-open'), ec.parts['.sv-plan'].hidden, ec.parts['.sv-row-btn'].attrs['aria-expanded']], [3, true, false, 'true']);
  if (!ec.parts['.sv-n'].innerHTML.includes('<b>3</b> classes')) throw new Error(ec.parts['.sv-n'].innerHTML);
  if (!ec.parts['.sv-results'].innerHTML.includes('Skip 3 classes')) throw new Error('what-if not recomputed');
  eq(fresh[0].cls.has('sv-open'), false);
});
t('re-render: a subject that disappeared is ignored; a closed row with n>1 keeps n', () => {
  const state = svCaptureRows(rootOf([fakeRow('GONE', 1, 2, 2, true), fakeRow('EC', 5, 16, 4, false)]));
  const fresh = [fakeRow('EC', 5, 16)];
  svRestoreRows(rootOf(fresh), state);
  eq([fresh[0].dataset.n, fresh[0].cls.has('sv-open')], [4, false]);
});
t('re-render: the real report markup carries data-k per subject', () => {
  const html = svReportHTML(svSanitize([sub('EC', 5, 16)]));
  if (!html.includes('data-k="EC"')) throw new Error('data-k missing');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
