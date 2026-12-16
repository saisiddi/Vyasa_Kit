// Run: node tests/scores.test.js   (synthetic tables only; no real marks)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(read('scores.js') + '\n({ svParseCia, svIaTotal, svParseUniExam, svParsePerf, svNum, svIsDash, svShown, svReadTables })');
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
  eq(k.svParsePerf(tbl(PERF_H, ['6', '6', '60', '40', '6.5', '0'])).complete, false); // one cell short: which one is missing is unknown, so nothing is read
  eq(k.svParsePerf(tbl(PERF_H)), null);
});
t('svNum: numbers only', () => { eq([k.svNum('8'), k.svNum(' 7.5 '), k.svNum('-'), k.svNum(''), k.svNum('N/A')], [8, 7.5, null, null, null]); });
t('scores.js has no network, eval or storage calls of its own', () => {
  for (const bad of ['fetch(', 'XMLHttpRequest', 'eval(', 'chrome.storage', 'localStorage']) if (read('scores.js').includes(bad)) throw new Error('found ' + bad);
});

// ── The four CIA table shapes the real page uses (synthetic values) ─────────────
const T_LABS = tbl(['Sl #', 'Subjects', 'Attendance %', 'CIA (out of 30)', 'Total (out of 50)'], ['1', 'Sample Lab One', '81', '25', '40'], ['2', 'Sample Lab Two', '77', '-', '-']);
const T_FULL = tbl(CIA_H, ['1', 'Sample Theory A', '70', '-', '-', '-', '-', '-'], ['2', 'Sample Theory B', '66', '22.0 /30', '18.0 /30', '13.33', '-', '-'], ['3', 'Sample Theory C', '90', '22/30', '18.0/30', '14.5', '-', '-']);
const T_FULL2 = tbl(CIA_H, ['1', 'Sample Theory D', '60', '-', '-', '-', '-', '-']);
const T_SUBJ = tbl(['Sl #', 'Subjects', 'Attendance %'], ['1', 'Sample Holistic', '88']);
const T_BARE = tbl(['Sl #', 'Subjects'], ['1', 'Sample Nothing']);
const ALL4 = () => k.svParseCia([T_LABS, T_FULL, T_FULL2, T_SUBJ]);
t('cells "22.0 /30", "22/30", "22.0/30" and "13.33" are numbers; only "-" or empty is not published', () => {
  eq(['22.0 /30', '22/30', '22.0/30', '13.33', '0', '-', '', '  '].map(k.svNum), [22, 22, 22, 13.33, 0, null, null, null]);
  eq(['22.0 /30', '13.33', '-', ''].map(k.svIsDash), [false, false, true, true]);
  eq(['22.0 /30', '22/30', '13.33', '-'].map(k.svShown), ['22.0', '22', '13.33', null]);
});
t('four table shapes: each maps by its own headers and never assumes a column', () => {
  const r = ALL4();
  eq(r.map((x) => x.shape), ['labs', 'labs', 'full', 'full', 'full', 'full', 'subject']);
  eq([r[0].att, r[0].cia, r[0].total, r[0].ia1, r[0].ia2], [81, 25, 40, null, null]);
  eq([r[1].cia, r[1].total], [null, null]);                       // real dashes
  eq([r[2].ia1, r[2].ia2, r[2].iaPage], [null, null, null]);      // real dashes: not published
  eq([r[3].ia1, r[3].ia2, r[3].iaPage, r[3].ia20], [22, 18, 13.33, 13.33]);
  eq([r[3].shown.ia1, r[3].shown.ia2, r[3].shown.ia], ['22.0', '18.0', '13.33']); // exactly as printed
  eq([r[4].ia1, r[4].ia2, r[4].iaPage], [22, 18, 14.5]);
  eq(r[6].shape, 'subject'); eq([r[6].hasAtt, r[6].att, r[6].ia1], [true, 88, null]);
  eq(k.svParseCia([T_BARE])[0].hasAtt, false);
});
t('IA total on the page is checked against (IA1+IA2)/60*20: 13.33 agrees, 14.5 is the portal value', () => {
  const r = ALL4();
  eq(r[3].iaDiffers, false); near(r[3].iaCalc, 40 / 3);
  eq(r[4].iaDiffers, true); eq(r[4].ia20, 14.5);                  // the page value wins
});
t('a number is never turned into "not published": every numeric cell of the fixture survives the parser', () => {
  for (const tb of [T_LABS, T_FULL, T_FULL2, T_SUBJ]) {
    const rows = k.svParseCia([tb]);
    tb.rows.forEach((row, i) => tb.heads.forEach((hd, j) => {
      if (!/^(attendance|ia-|internal|cia|total)/i.test(hd)) return;
      const n = k.svNum(row.cells[j]); if (n === null) return;
      const key = /^attendance/i.test(hd) ? 'att' : /^ia-?\s*1/i.test(hd) ? 'ia1' : /^ia-?\s*2/i.test(hd) ? 'ia2' : /^internal/i.test(hd) ? 'iaPage' : /^cia/i.test(hd) ? 'cia' : 'total';
      if (rows[i][key] !== n) throw new Error(`${hd} "${row.cells[j]}" -> ${rows[i][key]}`);
    }));
  }
});

// ── Edge cases ──
t('comma decimals, extra spaces and blank cells', () => {
  eq(['13,33', '22,0 /30', ' 22 . 0', '1 3.33', '\u00a0'].map(k.svNum), [13.33, 22, 22, 13.33, null]);
  eq(['13,33', ' 22.0   /  30 '].map(k.svShown), ['13.33', '22.0']);
  const r = k.svParseCia([tbl(CIA_H, ['1', ' Sample  ', ' 70 ', ' 22,0 /30', '18.0  /30', ' 13,33 ', '', ' '])])[0];
  eq([r.att, r.ia1, r.ia2, r.iaPage, r.cia, r.total], [70, 22, 18, 13.33, null, null]); eq(r.odd, {}); eq(r.iaDiffers, false);
});
t('out-of-range IA cells stay numbers as printed, give no calculated total, and are never "not published"', () => {
  const r = k.svParseCia([tbl(CIA_H, ['1', 'S', '70', '45 /30', '18', '19.5', '-', '-'])])[0];
  eq([r.ia1, r.iaCalc, r.iaPage, r.iaDiffers], [45, null, 19.5, false]); eq(r.shown.ia1, '45'); eq(r.ia20, 19.5);
});
t('text that is not a number is kept as printed, not turned into a dash', () => {
  const r = k.svParseCia([tbl(CIA_H, ['1', 'S', 'AB', 'Absent', '18', '-', '-', '-'])])[0];
  eq([r.odd.att, r.odd.ia1, r.ia1], ['AB', 'Absent', null]);
});
t('zero is a published mark', () => { const r = k.svParseCia([tbl(CIA_H, ['1', 'S', '0', '0 /30', '0.0 /30', '0', '0', '0'])])[0]; eq([r.att, r.ia1, r.ia2, r.iaPage, r.ia20, r.shown.ia2], [0, 0, 0, 0, 0, '0.0']); });
t('CGPA is never invented: a missing or out-of-range SGPA/CGPA is not published', () => {
  eq(k.svParseUniExam(uni(['6', '6', '60', '40', '12', '0'])).sgpaPublished, false);
  const r = k.svParseUniExam([tbl(UNI_H, ['A', 'T', '8', 'A', '4', '32']), tbl(PERF_H, ['Semester 1', '6', '6', '60', '40', '6.5', '0'])]);
  eq([r.sgpaPublished, r.cgpaPublished, r.progressive], [true, false, null]);
});


// ── University Exam: cells are tied to headers by position (colspan / rowspan), never by count ──
const cellEl = (text, attrs = {}) => ({ textContent: text, getAttribute: (n) => attrs[n] ?? null });
const tableEl = (heads, rows) => ({ querySelectorAll: (sel) => (sel === 'thead th' ? heads.map((h) => cellEl(h)) : sel === 'tbody tr' ? rows.map((cs) => ({ children: cs })) : []) });
const readT = (heads, rows) => k.svReadTables({ querySelectorAll: () => [tableEl(heads, rows)] });
const row6 = (...c) => c.map((x) => (Array.isArray(x) ? cellEl(x[0], x[1]) : cellEl(x)));
t('University Exam: a course row missing a MIDDLE cell is shown as unreadable, not guessed', () => {
  const tb = readT(UNI_H, [row6('AAA111', 'Sample Course One', '8', 'A', '4', '32'), row6('BBB222', 'Sample Course Two', 'A', '4', '32')]);
  const r = k.svParseUniExam(tb);
  eq(r.courses.length, 2); eq(r.courses[0].gp, 8); eq(r.courses[1].unreadable, true); eq(r.courses[1].code, '');
});
t('University Exam: a course row missing its LAST cell is shown as unreadable, not guessed', () => {
  const r = k.svParseUniExam(readT(UNI_H, [row6('AAA111', 'Sample Course One', '8', 'A', '4')]));
  eq(r.courses.length, 1); eq(r.courses[0].unreadable, true);
});
t('University Exam: a colspan cell covers the columns it spans; a rowspan cell carries into the next row', () => {
  const tb = readT(UNI_H, [row6('AAA111', ['Merged title', { colspan: '2' }], 'A', '4', '32'), row6(['BBB222', { rowspan: '2' }], 'T2', '4', 'B', '3', '24'), row6('T3', '5', 'C', '2', '10')]);
  const r = k.svParseUniExam(tb);
  eq(r.courses.map((c) => !!c.unreadable), [false, false, false]);
  eq(r.courses[0].grade, 'A'); eq(r.courses[0].gp, null); // gp column is covered by the colspan: "Merged title" is not a number
  eq(r.courses[2].code, 'BBB222'); eq(r.courses[2].title, 'T3'); eq(r.courses[2].gp, 5);
});
t('University Exam: summary row with a missing middle cell -> SGPA not published', () => {
  const tb = readT(PERF_H, [row6('Semester 1', '6', '6', '60', '6.5', '0')]).concat(readT(UNI_H, []));
  const r = k.svParseUniExam(tb);
  eq(r.current.complete, false); eq(r.sgpaPublished, false);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
