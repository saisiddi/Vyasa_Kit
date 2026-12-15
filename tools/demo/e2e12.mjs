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
  check('all view: banner "Viewing: All subjects / Overall"', p.includes('Viewing: All subjects / Overall'), p.slice(0, 200));
  check('all view: attendance stored (3 subjects)', st.svyasaAttendance?.subjects.length === 3);
  check('all view: first snapshot in the ledger', st.svyasaLedger?.snaps.length === 1);
  check('guard stored as salt+hash; the display name is nowhere in storage', st.svyasaGuard?.hash?.length === 64 && !JSON.stringify(st).toLowerCase().includes('sample student'));
  await evid('1-all');

  const before = JSON.stringify(st.svyasaAttendance);
  await pick('course', 'AAA111'); await b.sleep(1800); p = await panel();
  check('course + Overall: banner and filtered notice', p.includes('Viewing: SAMPLE COURSE ONE / Overall') && p.includes('Filtered view: showing your last full read'), p.slice(0, 300));
  check('course + Overall: "Selected subject" section with exact-name match', p.includes('Selected subject') && p.includes('SAMPLE COURSE ONE'));
  check('course + Overall: month rows in academic order (August before December)', p.indexOf('AUGUST') > -1 && p.toUpperCase().indexOf('AUGUST') < p.toUpperCase().indexOf('DECEMBER'), p.slice(300, 700));
  check('course + Overall: stored attendance untouched', JSON.stringify((await store()).svyasaAttendance) === before);
  await evid('2-course');

  await pick('mode', 'calendar'); await b.sleep(1800); p = await panel(); st = await store();
  check('course + Calendar: banner + "seen on portal" section', p.includes('Viewing: SAMPLE COURSE ONE / Calendar View') && p.includes('seen on portal'), p.slice(0, 300));
  check('calendar: day counts saved from the badges (4 days, no statuses yet)', st.svyasaLedger?.days?.AAA111 && Object.keys(st.svyasaLedger.days.AAA111).length === 4 && !Object.values(st.svyasaLedger.days.AAA111).some((x) => x.s), JSON.stringify(st.svyasaLedger?.days));
  await dayClick(9); await b.sleep(1200); st = await store();
  check('calendar: opening a day saves its Present/Absent list', st.svyasaLedger.days.AAA111['2026-12-09']?.s === 'PP', JSON.stringify(st.svyasaLedger.days.AAA111));
  await b.eval(`__month(2026, 11)`); await b.sleep(1200); await dayClick(4); await b.sleep(1200); st = await store();
  check('calendar: another month saved without touching December', st.svyasaLedger.days.AAA111['2026-11-04']?.s === 'PA' && st.svyasaLedger.days.AAA111['2026-12-09']?.s === 'PP', JSON.stringify(st.svyasaLedger.days.AAA111));
  check('calendar: attendance and snapshots untouched', JSON.stringify(st.svyasaAttendance) === before && st.svyasaLedger.snaps.length === 1);
  await evid('3-calendar');

  await pick('course', 'BBB222'); setTimeoutNoop(); await pick('course', 'all'); await b.sleep(2200); p = await panel();
  check('rapid changes: the last one wins (All subjects / Overall)', p.includes('Viewing: All subjects / Overall') && !p.includes('Reading selected view'), p.slice(0, 300));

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

  // dashboard with synthetic scores
  await b.eval(`localStorage.setItem('stub:svyasaScores', JSON.stringify({cia:{semester:'Semester 1',at:Date.now(),rows:[{name:'Sample Theory',att:80,ia1:24,ia2:18,ia20:14,cia:null,total:null},{name:'Sample Lab',att:null,ia1:30,ia2:null,ia20:null,cia:null,total:null}]},uni:{year:'2025-26',semester:'Semester 1',session:'JUN_JULY_2026',at:Date.now(),courses:[{code:'AAA111',title:'Sample Course One',gp:8,grade:'A',credits:4,cp:32},{code:'BBB222',title:'Sample Course Two',gp:4,grade:'F',credits:2,cp:8}],current:{complete:false,values:{},cells:5,heads:7},progressive:null,sgpaPublished:false,cgpaPublished:false}}))`);
  await b.viewport(1280, 900); await b.goto(`${B}/dashboard.html`); await b.sleep(1200);
  const dash = await b.eval(`document.body.innerText.replace(/\\n+/g,' | ')`);
  for (const x of ['Attendance health', 'Recent changes', 'Calendar record', 'Internal marks', 'Results', 'IA total /20 (computed)', 'SGPA not published', 'SGPA calculator is off', 'CGPA calculator is off']) check('dashboard shows: ' + x, dash.includes(x), dash.slice(0, 200));
  await b.eval(`document.querySelector('input[name=den][value=offered]').click()`); await b.sleep(400);
  const out = await b.eval(`document.getElementById('sgpa-out').innerText`);
  check('dashboard: SGPA appears only after the rule is chosen, labelled not official', /SGPA by your rule: 6\.67/.test(out) && out.includes('not official'), out);
  check('dashboard: rule saved to storage', (await store()).svyasaRules?.denominator === 'offered');
  await evid('6-dashboard');
  await b.viewport(390, 800); await b.sleep(300);
  const overflow = await b.eval(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check('dashboard at 390px: no horizontal page scroll', overflow === false);
  await evid('7-dashboard-390');
} finally { await b.close(); srv.close(); }
function setTimeoutNoop() {}
check('zero console errors / exceptions through the whole run', errors.length === 0, errors.slice(0, 5).join(' || '));
console.log(`\n${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
