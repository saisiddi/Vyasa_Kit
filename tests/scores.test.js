// Run: node tests/scores.test.js   (synthetic tables only; no real marks)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(read('scores.js') + '\n({ svParseCia, svIaTotal, svParseUniExam, svParsePerf, svSgpa, svCgpa, svRulesReady, svNum, svReadTables })');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } };
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const near = (a, b) => { if (Math.abs(a - b) > 1e-9) throw new Error(`got ${a} want ${b}`); };
const tbl = (heads, ...rows) => ({ heads, rows: rows.map((cells) => ({ cells })) });

const CIA_H = ['Sl #', 'Subjects', 'Attendance %', 'IA-1', 'IA-2', 'Internal Assessment (out of 20)', 'CIA (out of 30)', 'Total (out of 50)'];
t('CIA: columns by header name; "-" is unpublished; IA total /20 = (IA1+IA2)/60*20', () => {
  const r = k.svParseCia([tbl(CIA_H, ['1', 'Sample Theory', '80', '24', '18', '-', '-', '-'], ['2', 'Sample Two', '71', '30', '-', '-', '-', '-'])]);
  eq(r[0].name, 'Sample Theory'); eq([r[0].ia1, r[0].ia2, r[0].ia20], [24, 18, 14]); eq(r[0].cia, null);
  eq([r[1].ia1, r[1].ia2, r[1].ia20], [30, null, null]); // only one IA published: no total
});
t('CIA: a different column order or a smaller table still maps by header; short rows are refused', () => {
  const r = k.svParseCia([tbl(['Sl #', 'Subjects', 'Attendance %', 'CIA (out of 30)', 'Total (out of 50)'], ['1', 'Lab One', '90', '-', '-'], ['2', 'Broken row', '1'])]);
  eq(r.length, 1); eq([r[0].att, r[0].ia1, r[0].cia], [90, null, null]);
});
t('IA total: out-of-range marks give no total', () => { eq(k.svIaTotal(31, 10), null); eq(k.svIaTotal(-1, 10), null); near(k.svIaTotal(30, 30), 20); near(k.svIaTotal(0, 0), 0); });

const UNI_H = ['Course Code', 'Course Title', 'Grade Point', 'Result/Grade', 'Credits', 'Credit Points'];
const PERF_H = ['Current Semester Performance', 'Credits Offered', 'Credits Earned', 'Grade Points Earned', 'Credit Points Earned', 'SGPA', 'Backlog'];
const PROG_H = ['Progressive Performance', 'Credits Offered', 'Credits Earned', 'Grade Points Earned', 'Credit Points Earned'];
const uni = (perfCells) => [
  tbl(UNI_H, ['AAA111', 'Sample Course One', '8', 'A', '4', '32'], ['BBB222', 'Sample Course Two', '4', 'F', '2', '8']),
  tbl(['Subject', 'Grade Point', 'Result/Grade', 'Credits', 'Credit Points'], ['Sample Course One', '8', 'A', '4', '32']), // responsive duplicate: ignored
  tbl(PERF_H, perfCells), tbl(PROG_H, ['20', '18', '70', '200']),
];
t('University Exam: courses by header; the duplicate table is ignored', () => {
  const r = k.svParseUniExam(uni(['6', '6', '6', '40'.concat(''), '40']));
  eq(r.courses.length, 2); eq(r.courses[1], { code: 'BBB222', title: 'Sample Course Two', gp: 4, grade: 'F', credits: 2, cp: 8 });
});
t('University Exam: 7 headers but 5 cells -> nothing guessed, SGPA "not published", CGPA not on the page', () => {
  const r = k.svParseUniExam(uni(['6', '6', '6', '40', '9']));
  eq(r.current.complete, false); eq(r.current.values, {}); eq(r.sgpaPublished, false); eq(r.cgpaPublished, false);
});
t('University Exam: when the cell count matches the headers, values map by position; an empty SGPA cell is still not published', () => {
  const full = k.svParseUniExam(uni(['Semester 1', '6', '6', '60', '40', '6.5', '0']));
  eq(full.current.complete, true); near(full.current.values.sgpa, 6.5); eq(full.sgpaPublished, true);
  const empty = k.svParseUniExam(uni(['Semester 1', '6', '6', '60', '40', '', '0']));
  eq(empty.sgpaPublished, false);
  eq(k.svParsePerf(tbl(PERF_H, ['6', '6', '60', '40', '6.5', '0'])).values.offered, 6); // label only in the header
  eq(k.svParsePerf(tbl(PERF_H)), null);
});
const COURSES = [{ gp: 8, credits: 4, grade: 'A' }, { gp: 4, credits: 2, grade: 'F' }, { gp: 10, credits: 3, grade: 'O' }];
t('SGPA calculator is DISABLED until the rules are entered', () => {
  for (const rules of [undefined, {}, { denominator: 'x' }, { denominator: 'earned' }, { denominator: 'earned', failGrades: [] }]) eq(k.svSgpa(COURSES, rules).enabled, false);
});
t('SGPA: credit points / credits offered, or / credits of courses not failed', () => {
  near(k.svSgpa(COURSES, { denominator: 'offered' }).value, (32 + 8 + 30) / 9);
  near(k.svSgpa(COURSES, { denominator: 'earned', failGrades: ['f'] }).value, 70 / 7);
  eq(k.svSgpa([], { denominator: 'offered' }).value, null);
  eq(k.svSgpa([{ gp: 8, credits: 0, grade: 'A' }], { denominator: 'offered' }).value, null);
});
t('CGPA calculator is DISABLED until the student confirms the formula; then credit-weighted', () => {
  eq(k.svCgpa([{ sgpa: 8, credits: 20 }], {}).enabled, false); eq(k.svCgpa([{ sgpa: 8, credits: 20 }], { cgpaConfirmed: 'yes' }).enabled, false);
  near(k.svCgpa([{ sgpa: 8, credits: 20 }, { sgpa: 6, credits: 20 }], { cgpaConfirmed: true }).value, 7);
  eq(k.svCgpa([], { cgpaConfirmed: true }).value, null);
  eq(k.svCgpa([{ sgpa: -1, credits: 5 }, { sgpa: 7, credits: 0 }], { cgpaConfirmed: true }).value, null);
});
t('svNum: numbers only', () => { eq([k.svNum('8'), k.svNum(' 7.5 '), k.svNum('-'), k.svNum(''), k.svNum('N/A')], [8, 7.5, null, null, null]); });
t('scores.js has no network, eval or storage calls of its own', () => {
  for (const bad of ['fetch(', 'XMLHttpRequest', 'eval(', 'chrome.storage', 'localStorage']) if (read('scores.js').includes(bad)) throw new Error('found ' + bad);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
