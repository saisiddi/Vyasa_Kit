// Run: node tests/modes.test.js   (synthetic data only)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const k = vm.runInNewContext(['shared.js', 'detect-view.js', 'ledger.js', 'scores.js', 'modes.js'].map(read).join('\n') +
  '\n({ svTone, svBarItem, svAllMode, svParseCia, svCalendarMode, svCiaMode, svUniMode, svSlimText, svReadingLine, svCourseChangesHTML, svLedgerEmpty, svRecordSnapshot, svMakeSnap, svMergeDays, svMonthMode })');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } };
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const has = (s, x) => { if (!s.includes(x)) throw new Error(`missing "${x}" in ${s.slice(0, 300)}`); };
const lacks = (s, x) => { if (s.includes(x)) throw new Error(`unexpected "${x}"`); };

t('colour rule: red below 75, amber at exactly 75, green above (integers, no rounding up)', () => {
  eq([k.svTone(4, 2), k.svTone(4, 3), k.svTone(4, 4), k.svTone(0, 0)], ['low', 'edge', 'ok', 'none']);
  eq([k.svTone(1000, 749), k.svTone(1000, 750), k.svTone(1000, 751)], ['low', 'edge', 'ok']); // 74.9 is not "75"
  eq([k.svTone(8, 6), k.svTone(12, 9), k.svTone(7, 5)], ['edge', 'edge', 'low']);
});
t('a bar says its numbers in words, with a mark at 75% and a width that is never rounded up', () => {
  const h = k.svBarItem('SCO', 749, 1000);
  has(h, 'sv-tone-low'); has(h, '749 of 1000 attended'); has(h, 'below 75%'); has(h, 'data-w="74"'); has(h, 'sv-bar-target');
  lacks(h, 'style=');
});
t('calendar mode: grid with a dot per class (Present / Absent / not read), headline, progress line with Stop', () => {
  const L = k.svLedgerEmpty();
  k.svMergeDays(L, 'AAA111', { year: 2026, month: 12, days: [{ d: 2, n: 2, s: 'PA' }, { d: 9, n: 1, s: null }, { d: 10, n: 1, s: 'P' }] });
  const cal = { year: 2026, month: 12, days: [{ d: 2, n: 2, s: null }, { d: 9, n: 1, s: null }, { d: 10, n: 1, s: null }] };
  const h = k.svCalendarMode(L, 'AAA111', cal, { running: true, done: 3, total: 7 });
  has(h, 'December 2026: 4 classes on 3 days.'); has(h, '2 of 3 days read from the calendar, 1 absence so far');
  has(h, 'Reading days… 3 of 7'); has(h, 'id="sv-cal-stop"');
  has(h, '2 Dec: 2 classes, present, absent'); has(h, '9 Dec: 1 class, not read yet');
  eq((h.match(/sv-dot-p/g) || []).length - 1, 2); // minus the legend
  has(h, 'sv-cal-wk'); lacks(h, 'style=');
  lacks(k.svCalendarMode(L, 'AAA111', cal, { running: false }), 'sv-cal-stop');
  eq(k.svCalendarMode(L, 'AAA111', null, {}), '');
});
t('calendar mode: a month with no classes says so; a changed class count is not trusted from an older read', () => {
  const L = k.svLedgerEmpty();
  has(k.svCalendarMode(L, 'X', { year: 2026, month: 12, days: [] }, {}), 'no classes marked');
  k.svMergeDays(L, 'X', { year: 2026, month: 12, days: [{ d: 2, n: 1, s: 'P' }] });
  const h = k.svCalendarMode(L, 'X', { year: 2026, month: 12, days: [{ d: 2, n: 2, s: null }] }, {}); // now 2 classes: the old 1-class list no longer fits
  has(h, '2 Dec: 2 classes, not read yet');
});
t('calendar mode: recent changes narrowed to this course only', () => {
  const L = k.svLedgerEmpty();
  const snap = (t, rows) => k.svMakeSnap(rows.map(([c, tot, pr]) => ({ code: c, name: c, total: tot, present: pr })), { taken: 0, present: 0, notApplicable: 0 }, t);
  k.svRecordSnapshot(L, snap(1000, [['AAA', 4, 3], ['BBB', 4, 3]])); k.svRecordSnapshot(L, snap(2000, [['AAA', 5, 4], ['BBB', 4, 3]]));
  const h = k.svCourseChangesHTML(L, 'AAA');
  has(h, 'AAA +1 held, +1 present'); lacks(h, 'BBB');
  eq(k.svCourseChangesHTML(L, 'BBB'), '');
});
t('CIA mode: published count, attendance colour, IA bars out of 30, IA total out of 20, "-" shown as not published', () => {
  const rows = [{ name: 'Sample A', att: 80, ia1: 24, ia2: 18, ia20: 14, cia: null, total: null }, { name: 'Sample B', att: 75, ia1: null, ia2: null, ia20: null }, { name: 'Sample C', att: 60, ia1: 30, ia2: null, ia20: null }];
  const h = k.svCiaMode({ semester: 'Semester 3', rows });
  has(h, 'IA published for 2 of 3 subjects.');
  has(h, '24 of 30'); has(h, '18 of 30'); has(h, '14 of 20'); has(h, 'worked out from IA-1 and IA-2');
  has(h, 'not published'); has(h, 'Attendance: <strong>75%</strong>'); has(h, 'exactly 75%'); has(h, 'sv-tone-low'); has(h, 'sv-tone-ok');
  has(k.svCiaMode({ rows: [{ name: 'S', att: 70, ia1: null, ia2: null, ia20: null }] }), 'IA not published yet for 1 subject.');
  has(k.svCiaMode({ rows: [] }), 'No internal marks on this page yet.');
});
t('University Exam mode: grade tiles; SGPA only when the page has it, else "not published"; CGPA never invented', () => {
  const courses = [{ code: 'AAA111', title: 'Sample One', gp: 8, grade: 'A', credits: 4, cp: 32 }, { code: 'BBB222', title: 'Sample Two', gp: 4, grade: 'F', credits: 2, cp: 8 }];
  let h = k.svUniMode({ courses, current: { complete: false, values: {} }, sgpaPublished: false, cgpaPublished: false });
  has(h, '2 courses, 6 credits. SGPA: not published.'); has(h, 'CGPA is not on this page.'); has(h, 'Grade A'); has(h, '8 grade points · 4 credits');
  h = k.svUniMode({ courses, current: { complete: true, values: { sgpa: 7.5 } }, sgpaPublished: true, cgpaPublished: true, progressive: { values: { cgpa: 7.1 } } });
  has(h, 'SGPA: 7.5.'); has(h, 'CGPA on the page: 7.1.');
  has(k.svUniMode({ courses: [] }), 'No results on this page yet.');
});
t('slim tab text: the last verdict in a few words, and in a full sentence', () => {
  const subs = [{ name: 'Sample Course One', code: 'SCO', present: 5, total: 8 }, { name: 'Dummy', code: 'DL', present: 9, total: 10 }];
  const s = k.svSlimText(subs);
  eq(s.short, 'SCO needs 4'); has(s.long, 'Do not skip: SCO needs 4 more classes to reach 75%');
  has(k.svSlimText([]).short, 'No attendance read yet');
});
t('header always names the page being read', () => {
  eq(k.svReadingLine('cia', { semester: 'Semester 3' }), 'CIA Overall · Semester 3');
  eq(k.svReadingLine('uni', { year: '2025-26', semester: 'Semester 1', session: 'JUN_JULY_2026' }), 'University Exam · 2025-26 · Semester 1 · JUN_JULY_2026');
  eq(k.svReadingLine('attendance'), 'Attendance');
  eq(k.svReadingLine('attendance', { course: 'All courses', mode: 'Overall' }), 'Attendance · All courses');
  eq(k.svReadingLine('attendance', { course: 'All courses', mode: 'August' }), 'Attendance · All courses · August');
  eq(k.svReadingLine('attendance', { course: 'FDS', mode: 'Calendar' }), 'Attendance · FDS · Calendar');
  eq(k.svReadingLine('attendance', { course: 'FDS', mode: 'Overall' }), 'Attendance · FDS · Overall');
  eq(k.svReadingLine('other'), 'Nothing to read on this page');
});
t('page text is escaped everywhere', () => {
  const evil = '<img src=x onerror=1>';
  const all = k.svCiaMode({ rows: [{ name: evil, att: 80, ia1: 1, ia2: 2, ia20: 1 }] }) + k.svUniMode({ courses: [{ code: evil, title: evil, grade: evil, gp: 1, credits: 1 }] }) + k.svBarItem(evil, 1, 2);
  lacks(all, '<img');
});
t('all-courses mode: overall line sits right under the headline (once, as text), expanded rows explain Attend next, corrections banner is above the list', () => {
  const subs = [{ name: 'Alpha', code: 'AAA', present: 9, total: 10 }, { name: 'Beta', code: 'BBB', present: 6, total: 10 }, { name: 'Gamma', code: 'CCC', present: 3, total: 4 }, { name: 'Delta', code: 'DDD', present: 749, total: 1000 }];
  const h = k.svAllMode(subs, { corrections: ['DDD: 1 past class changed to present (+1.6%)'] });
  has(h, '<p class="sv-overall">Overall 74.9% · 767 of 1024 classes</p>');
  if (h.split('class="sv-overall"').length !== 2) throw new Error('overall line must appear exactly once');
  if (h.indexOf('class="sv-headline"') > h.indexOf('class="sv-overall"') || h.indexOf('class="sv-overall"') > h.indexOf('class="sv-counts"')) throw new Error('overall line is not under the headline');
  lacks(h, 'Each subject counts on its own');
  has(h, 'Attend next = a new class you attend. A teacher correcting a past absence adds more (+1/taken).');
  has(h, 'class="sv-notice sv-correct"'); has(h, 'DDD: 1 past class changed to present (+1.6%)');
  if (h.indexOf('sv-correct') > h.indexOf('By subject, worst first')) throw new Error('banner must be above the subject list');
  lacks(k.svAllMode(subs), 'sv-correct');
});
t('all-courses mode: headline counts subjects below 75%, worst named with classes needed, worst-first rows, per-subject margins, no overall badge', () => {
  const subs = [{ name: 'Alpha Studies', code: 'AAA111', present: 9, total: 10 }, { name: 'Beta Lab', code: 'BBB222', present: 6, total: 10 }, { name: 'Gamma Theory', code: 'CCC333', present: 3, total: 4 }, { name: 'Delta', code: 'DDD444', present: 749, total: 1000 }];
  const h = k.svAllMode(subs);
  has(h, '2 of 4 subjects below 75%'); has(h, 'Attend the next 6 BBB222 classes to get back to 75%.');
  has(h, '−6 need'); has(h, '−4 need'); has(h, '+2 skip'); has(h, '0 spare'); // 9/10: 900>=75*(10+2); 3/4 is exactly 75
  has(h, 'data-w="74"'); has(h, 'class="sv-count sv-tone-edge"'); lacks(h, 'sv-overall-pct');
  if (h.indexOf('BBB222') > h.indexOf('DDD444') || h.indexOf('DDD444') > h.indexOf('CCC333') || h.indexOf('CCC333') > h.indexOf('AAA111')) throw new Error('rows are not worst first');
});
t('CIA panel wording per table shape: labs, full (22.0 /30, 13.33), subject-only, real dashes', () => {
  const tbl = (heads, ...rows) => ({ heads, rows: rows.map((cells) => ({ cells })) });
  const H = ['Sl #', 'Subjects', 'Attendance %', 'IA-1', 'IA-2', 'Internal Assessment (out of 20)', 'CIA (out of 30)', 'Total (out of 50)'];
  const rows = k.svParseCia([tbl(['Sl #', 'Subjects', 'Attendance %', 'CIA (out of 30)', 'Total (out of 50)'], ['1', 'Lab X', '81', '-', '-']),
    tbl(H, ['1', 'Theory Y', '70', '22.0 /30', '18.0 /30', '13.33', '-', '-'], ['2', 'Theory Z', '66', '-', '-', '-', '-', '-'], ['3', 'Theory W', '90', '22/30', '18/30', '14.5', '-', '-']),
    tbl(['Sl #', 'Subjects', 'Attendance %'], ['1', 'Holistic', '88']), tbl(['Sl #', 'Subjects'], ['1', 'Bare'])]);
  const h = k.svCiaMode({ rows }), text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  has(text, 'IA published for 2 of 3 subjects.');
  has(text, 'Lab X'); has(text, 'No internal assessment for this subject');
  has(text, '22.0 of 30'); has(text, '18.0 of 30'); has(text, '13.33 of 20'); has(text, 'matches IA-1 and IA-2');
  has(text, '14.5 of 20'); has(text, 'portal value');
  has(text, 'Holistic'); has(text, 'No marks on this page'); has(text, 'No attendance or marks on this page');
  const z = /Theory Z.*?IA total: not published/.exec(text); if (!z) throw new Error('real dashes must say not published: ' + text.slice(0, 900));
  if (/Theory Y[^]*?not published[^]*?Theory Z/.test(text.replace(/IA total.*$/, ''))) throw new Error('numeric cells shown as not published');
});
t('modes.js touches no storage, network or the DOM', () => {
  for (const bad of ['chrome.', 'fetch(', 'document.', 'localStorage', 'eval(', 'innerHTML']) if (read('modes.js').replace(/^\s*\/\/.*$/gm, '').includes(bad)) throw new Error('found ' + bad);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
