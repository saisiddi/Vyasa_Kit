// Harness test: runs the REAL extension scripts against a synthetic page that mirrors the real portal's DOM facts, in headless Chromium.
// This is NOT a live check on the real portal. Screenshots go to private/evidence/harness-*.png (git-ignored).
import fs from 'node:fs';
import { startServer } from './server.mjs';
import { launch } from './cdp.mjs';

const B = 'http://127.0.0.1:8777';
const srv = await startServer(8777);
const b = await launch({ width: 1280, height: 900, port: 9444 });
const errors = [];
b.on('Runtime.exceptionThrown', (p) => errors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 200)));
b.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') errors.push('console.error: ' + p.args.map((a) => a.value || a.description).join(' ').slice(0, 200)); });
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { cond ? ok++ : bad++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + extra)); };
const panel = () => b.eval(`document.getElementById('sv-panel')?.innerText.replace(/\\n+/g,' | ') || ''`);
const store = () => b.eval(`(()=>{const o={};for(const k of Object.keys(localStorage))if(k.startsWith('stub:'))o[k.slice(5)]=JSON.parse(localStorage.getItem(k));return o})()`);
const pick = (id, v) => b.eval(`(()=>{const s=document.getElementById('${id}');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
const dayClick = async (d) => { const r = await b.eval(`(()=>{const q=document.querySelector('mwl-calendar-month-cell[data-d="${d}"]').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`); await b.click(r.x, r.y); };
const open = async (q = '') => { await b.goto(`${B}/tools/demo/portal.html${q}`); await b.sleep(2200); };
const evid = (n) => b.shot(`private/evidence/harness-${n}.png`);
fs.mkdirSync('private/evidence', { recursive: true });
try {
  await b.viewport(1280, 900);
  await b.goto(`${B}/tools/demo/portal.html`); await b.eval('localStorage.clear()'); await open();

  let p = await panel(), st = await store();
  check('all view: context line "Attendance · All courses"', await b.eval(`document.getElementById('sv-reading').textContent`) === 'Attendance · All courses', p.slice(0, 200));
  check('all view: headline counts subjects below 75%, three tiles, one bar row per subject', /\d of 3 subjects below 75%/.test(p) && (await b.eval(`document.querySelectorAll('#sv-panel .sv-count').length === 3 && document.querySelectorAll('#sv-panel .sv-arow').length === 3`)), p.slice(0, 300));
  await evid('1-all');
  check('all view: attendance stored (3 subjects)', st.svyasaAttendance?.subjects.length === 3);
  check('all view: first snapshot in the ledger', st.svyasaLedger?.snaps.length === 1);
  check('guard stored as salt+hash; the display name is nowhere in storage', st.svyasaGuard?.hash?.length === 64 && !JSON.stringify(st).toLowerCase().includes('sample student'));
  await evid('1-all');

  const before = JSON.stringify(st.svyasaAttendance);
  await pick('course', 'AAA111'); await b.sleep(1800); p = await panel();
  check('course + Overall: banner and filtered notice', (await b.eval(`document.getElementById('sv-reading').textContent`)).startsWith('Attendance · ') && (await b.eval(`document.getElementById('sv-reading').textContent`)).endsWith(' · Overall') && p.includes('Filtered view: showing your last full read'), p.slice(0, 300));
  check('course + Overall: headline names the subject and its verdict; reading line names the page', p.includes('SAMPLE COURSE ONE: ') && (await b.eval(`document.getElementById('sv-reading').textContent`)).startsWith('Attendance'), p.slice(0, 400));
  check('course + Overall: month bars in academic order (August before December)', p.indexOf('August') > -1 && p.indexOf('August') < p.indexOf('December'), p.slice(300, 900));
  check('course + Overall: stored attendance untouched', JSON.stringify((await store()).svyasaAttendance) === before);
  await evid('2-course');

  await b.eval(`window.__clicks = 0`);
  await pick('mode', 'calendar'); await b.sleep(1800); p = await panel(); st = await store();
  check('course + Calendar: banner + calendar grid for the month', (await b.eval(`document.getElementById('sv-reading').textContent`)).endsWith(' · Calendar') && p.includes('December 2026: 5 classes on 4 days.'), p.slice(0, 400));
  check('calendar: waits for 2 s of quiet before it opens any day', (await b.eval('window.__clicks')) === 0);
  await b.sleep(8000); st = await store(); p = await panel();
  const dec = st.svyasaLedger?.days?.AAA111 || {};
  check('auto-read: every day with classes saved with its Present/Absent list, no clicks by the test', Object.keys(dec).length === 4 && dec['2026-12-09']?.s === 'PP' && dec['2026-12-02']?.s === 'A' && Object.values(dec).every((x) => x.s?.length === x.n), JSON.stringify(dec));
  check('auto-read: the extension (not the test) clicked day cells, and left none open', (await b.eval('window.__clicks')) >= 4 && (await b.eval(`document.querySelectorAll('.cal-open').length`)) === 0);
  check('auto-read: the panel shows the grid with dots and no leftover progress line', p.includes('2 of 4') === false && !p.includes('Reading days') && p.includes('4 of 4 days read'), p.slice(0, 500));
  await evid('3-calendar');
  // a student's click during a run stops it
  await b.eval(`__month(2026, 11)`); await b.sleep(2900);
  await dayClick(3); await b.sleep(2500); st = await store();
  const nov = st.svyasaLedger.days.AAA111, novKeys = Object.keys(nov).filter((k) => k.startsWith('2026-11'));
  check('a student click stops the run, and it does not start again by itself', !(await panel()).includes('Reading days') && (await b.eval('window.__clicks')) < 8, (await panel()).slice(0, 200));
  await b.sleep(4000); check('...still stopped 4 s later', !(await panel()).includes('Reading days'));
  // setting OFF: the extension clicks nothing
  await b.eval(`document.getElementById('sv-autocal').click()`); await b.sleep(400);
  await b.eval(`window.__clicks = 0; __month(2026, 10)`);
  await b.sleep(7000);
  check('Auto-read OFF: the extension clicks nothing and says why', (await b.eval('window.__clicks')) === 0 && (await panel()).includes('Auto-read is off'), (await panel()).slice(0, 300));
  check('Auto-read OFF: the choice is saved as a setting', (await store()).svyasaSettings?.autoCalendar === false);
  await b.eval(`document.getElementById('sv-autocal').click()`); await b.sleep(400);

  await pick('course', 'BBB222'); setTimeoutNoop(); await pick('course', 'all'); await b.sleep(2200); p = await panel();
  check('rapid changes: the last one wins (All subjects / Overall)', (await b.eval(`document.getElementById('sv-reading').textContent`)) === 'Attendance · All courses' && !p.includes('Reading selected view'), p.slice(0, 300));

  await open(); p = await panel();
  check('reload with the same numbers: "No change since your last visit"', p.includes('No change since your last visit'), p.slice(0, 400));

  await open('?shift=2'); p = await panel(); st = await store();
  check('new visit with more classes: a second snapshot and a diff', st.svyasaLedger.snaps.length === 2 && p.includes('Recent changes'), p.slice(0, 500));
  await b.eval(`document.querySelector('.sv-changes')?.setAttribute('open','')`); p = await panel();
  check('recent changes explains the change in plain words', p.includes('6 new classes held, all attended.'), p.slice(0, 900));
  await evid('4-changes');

  await open('?shift=2&na=1'); p = await panel();
  check('Not Applicable change: banner outranks "unchanged"', p.includes('marked Not Applicable since your last visit'), p.slice(0, 500));

  const snapsBefore = (await store()).svyasaLedger.snaps.length, attBefore = JSON.stringify((await store()).svyasaAttendance);
  await open('?shift=2&na=1&who=Other%20Person'); p = await panel(); st = await store();
  check('different student: prompt shown, nothing merged or overwritten', p.includes('Different student detected. Start a new record?') && JSON.stringify(st.svyasaAttendance) === attBefore && st.svyasaLedger.snaps.length === snapsBefore, p.slice(0, 400));
  await evid('5-different');
  await b.eval(`document.getElementById('sv-newrec').click()`); await b.sleep(2500); st = await store(); p = await panel();
  check('"Start a new record": old data dropped, new guard, one fresh snapshot', st.svyasaLedger?.snaps.length === 1 && st.svyasaGuard?.hash && !p.includes('Different student detected'), JSON.stringify(Object.keys(st)));

  // CIA page: the panel changes mode, reads the page, and follows the semester dropdown
  await b.eval(`localStorage.setItem('stub:svyasaSettings', JSON.stringify({ autoCalendar: true }))`);
  await b.eval(`location.hash = '#/assessment-angular/assessment/student/scores/overall'`); await b.sleep(2500); p = await panel();
  check('CIA page: header names the page and semester', p.includes('CIA Overall · Semester 1'), p.slice(0, 300));
  check('CIA page: headline, IA bars out of 30, not published for "-"', p.includes('IA published for 1 of 2 subjects.') && p.includes('24.0 of 30') && p.includes('14.00 of 20') && p.includes('not published'), p.slice(0, 600));
  check('CIA page: no attendance verdict shown here', !p.includes('Do not skip') && !p.includes('Recent changes'), p.slice(0, 300));
  await evid('4-cia');
  await b.eval(`const s=document.getElementById('sem'); s.value='Semester 2'; s.dispatchEvent(new Event('change',{bubbles:true}))`); await b.sleep(2500); p = await panel();
  check('CIA semester change: the panel follows', p.includes('CIA Overall · Semester 2') && p.includes('28.0 of 30'), p.slice(0, 300));
  // another page: slim tab
  await b.eval(`location.hash = '#/somewhere-else'`); await b.sleep(2500);
  const slim = await b.eval(`({ hidden: document.getElementById('sv-panel').classList.contains('sv-panel-hidden'), slim: document.getElementById('sv-toggle').classList.contains('sv-slim'), text: document.getElementById('sv-toggle').textContent })`);
  check('other page: panel collapses to a slim tab with the last verdict', slim.hidden && slim.slim && /needs|skip|at 75/.test(slim.text), JSON.stringify(slim));
  await evid('5-slim');
  await b.eval(`location.hash = '#/attendance-angular/attendance/student/subjectwise'`); await b.sleep(2500); p = await panel();
  const back = await b.eval(`!document.getElementById('sv-panel').classList.contains('sv-panel-hidden')`);
  check('back on My Attendance: the panel comes back with the attendance view', back && (await b.eval(`document.getElementById('sv-reading').textContent`)).startsWith('Attendance'), p.slice(0, 200));
} finally { await b.close(); srv.close(); }
function setTimeoutNoop() {}
check('zero console errors / exceptions through the whole run', errors.length === 0, errors.slice(0, 5).join(' || '));
console.log(`\n${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
