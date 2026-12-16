// Live acceptance: drives the rig's logged-in Chromium on the REAL portal. The page is the answer key.
// Read-only on the portal: it only sets the two dropdowns, clicks calendar day cells / Previous, and changes the hash route.
// Evidence goes to private/evidence/live/ (git-ignored). Nothing real is printed except on a FAIL, to debug it.
import fs from 'node:fs';
import path from 'node:path';
import { connect, extensionId } from './cdp.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const EVID = path.join(ROOT, 'private/evidence/live');
fs.mkdirSync(EVID, { recursive: true });
const EXT = extensionId(path.join(ROOT, 'private/rig-ext'));
const BASE = 'https://svyasauniversity.dhi-edu.com/svyasa_svyasa/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000, step = 250) { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (v) return { v, ms: Date.now() - t0 }; await sleep(step); } return { v: null, ms: Date.now() - t0 }; }

const br = await connect();
const tg = (await br.targets()).find((t) => t.type === 'page' && t.url.startsWith(BASE));
if (!tg) { console.log('STOP: no portal tab in the rig. Is the rig running and logged in?'); process.exit(2); }
const page = await br.attach(tg.targetId);
await page.send('Runtime.enable'); await page.send('Page.enable');
const errors = [];
const noteErr = (where, text, stack) => { if (/chrome-extension:\/\//.test(text + JSON.stringify(stack || ''))) errors.push(`${where}: ${text}`.slice(0, 240)); };
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') { const e = d.params.exceptionDetails; noteErr('page', e.exception?.description || e.text, e.stackTrace); if (e.url) noteErr('page', e.url + ' ' + (e.exception?.description || e.text)); }
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') noteErr('console', d.params.args.map((a) => a.value || a.description).join(' '), d.params.stackTrace);
});
// an extension page we keep open only to read chrome.storage.local
const store = await br.open(`chrome-extension://${EXT}/popup.html`);
await store.send('Runtime.enable');
store.on((d) => { if (d.method === 'Runtime.exceptionThrown') errors.push('popup: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)); });
const getStore = () => store.run(() => new Promise((r) => chrome.storage.local.get(null, r)));

const results = []; const panelTexts = [];
// textContent, so a collapsed panel still reads; whitespace is normalised
const panelText = async () => { const t = await page.run(() => (document.getElementById('sv-panel')?.textContent || '').replace(/\s+/g, ' ')); panelTexts.push(t); return t; };
const openPanel = () => page.run(() => { const p = document.getElementById('sv-panel'); if (p && p.classList.contains('sv-panel-hidden')) document.getElementById('sv-toggle').click(); });
async function check(id, title, fn) {
  if (process.env.ONLY && !id.startsWith(process.env.ONLY)) return;
  let r;
  try { r = await fn(); } catch (e) { r = { ok: false, why: 'threw: ' + e.message.slice(0, 200) }; }
  try { await page.shot(path.join(EVID, `${id}.png`)); } catch (_) {}
  results.push({ id, title, status: r.ok ? 'PASS' : 'FAIL', detail: r.detail || r.why || '' });
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${id} ${title}${r.ok ? '' : '  <- ' + (r.why || '')}${r.note ? '  (' + r.note + ')' : ''}`);
}

// ── helpers that read the page itself ───────────────────────────────
const readPage = () => page.run(() => {
  const int = (s) => { const m = /^\s*(\d+)/.exec(s || ''); return m ? parseInt(m[1], 10) : null; };
  const t = document.querySelector('div[aria-label="A tabular representation of the data in the chart."] table');
  const rows = t ? Array.from(t.querySelectorAll('tbody tr')).map((r) => Array.from(r.querySelectorAll('td')).map((c) => c.textContent.trim())).filter((c) => c.length === 3).map((c) => ({ label: c[0], taken: int(c[1]), present: int(c[2]) })) : [];
  const cards = {}; document.querySelectorAll('.summary-card').forEach((c) => { const x = c.innerText.replace(/\s+/g, ' ').trim(); if (/Taken/i.test(x)) cards.taken = int(x); else if (/Present/i.test(x)) cards.present = int(x); });
  const sels = Array.from(document.querySelectorAll('app-subject-wise-attendance select')).map((s) => ({ value: s.value, opts: Array.from(s.options).map((o) => ({ v: o.value, t: o.textContent.trim() })), sel: s.options[s.selectedIndex]?.textContent.trim() }));
  return { rows, cards, sels };
});
const setSel = (i, v) => page.run((i, v) => { const s = document.querySelectorAll('app-subject-wise-attendance select')[i]; if (!s) return false; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === v; }, i, v);
const goHash = async (h) => { await page.run((h) => { location.hash = h; }, h); await sleep(3500); };
const SUBJECTWISE = '#/attendance-angular/attendance/student/subjectwise';
const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// order-insensitive: the panel lists months in academic order, the page does not
const rowsMap = (rows) => JSON.stringify(rows.map((r) => [String(r.label).toLowerCase(), r.taken, r.present]).sort());
const panelMini = () => page.run(() => Array.from(document.querySelectorAll('#sv-panel table.sv-mini tbody tr')).map((tr) => { const c = Array.from(tr.children).map((x) => x.textContent.trim()); return { label: c[0], taken: parseInt(c[1], 10), present: parseInt(c[2], 10) }; }));
const isMonth = (l) => /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(l);
/** The page is settled when its table has the wanted kind of rows and two reads 600 ms apart are identical. */
async function settlePage(kind /* 'months' | 'subjects' */, ms = 9000) {
  let prev = null; const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const pg = await readPage();
    const kindOk = pg.rows.length > 0 && pg.rows.every((r) => isMonth(r.label)) === (kind === 'months');
    const cur = JSON.stringify([pg.rows, pg.cards]);
    if (kindOk && cur === prev) return { pg, ms: Date.now() - t0 };
    prev = kindOk ? cur : null; await sleep(600);
  }
  return null;
}
const toAll = async () => { await setSel(0, 'all'); await until(async () => (await readPage()).sels[1]?.opts.some((o) => o.v.toLowerCase() === 'all')); await setSel(1, 'all'); await sleep(1500); };

// ── B0: is this the v1.2 build? ─────────────────────────────────────
await page.run((h) => { if (!location.href.includes('subjectwise')) location.hash = h; }, SUBJECTWISE);
await sleep(3500);
await openPanel(); await sleep(800);
await check('B0', 'rig runs the v1.2 build (Viewing banner, version footer)', async () => {
  const p = (await until(async () => { const t = await panelText(); return /Viewing:/.test(t) && t; }, 8000)).v || (await panelText());
  const ok = /Viewing: /.test(p) && /v\d+\.\d+\.\d+/.test(p);
  return { ok, why: ok ? '' : 'no "Viewing:" banner; first 120 chars: ' + p.slice(0, 120).replace(/\n/g, ' | ') };
});

// ── A1 ──────────────────────────────────────────────────────────────
let baseline;
await check('A1', 'All Courses + ALL: panel totals = sum of page rows; storage written', async () => {
  await toAll(); await sleep(1500);
  const pg = (await settlePage('subjects'))?.pg || { rows: [] }; const p = await panelText();
  const m = /(\d+) present of (\d+) classes/.exec(p.slice(p.indexOf('Viewing:')));
  const st = await getStore(); const subs = st.svyasaAttendance?.subjects || [];
  const T = sum(pg.rows, 'taken'), P = sum(pg.rows, 'present');
  baseline = { subjects: JSON.stringify(subs), snaps: st.svyasaLedger?.snaps?.length, T, P };
  const ok = pg.rows.length > 0 && m && +m[1] === P && +m[2] === T && sum(subs.map((s) => ({ t: s.total })), 't') === T && sum(subs.map((s) => ({ p: s.present })), 'p') === P && subs.length === pg.rows.length;
  return { ok, why: ok ? '' : `rows=${pg.rows.length} pageT=${T} pageP=${P} panel=${m && m[2]}/${m && m[1]} stored=${subs.length} subjects` };
});

// ── A2 ──────────────────────────────────────────────────────────────
for (const pick of [0, 1, 2]) {
  const id = `A2-${pick + 1}`;
  await check(id, 'course + Overall: banner within 3 s; selected-subject numbers = page cards; stored totals unchanged', async () => {
    await toAll();
    const opts = (await readPage()).sels[0].opts.filter((o) => o.v.toLowerCase() !== 'all');
    const o = opts[[0, Math.floor(opts.length / 2), opts.length - 1][pick]];
    const t0 = Date.now();
    await setSel(0, o.v);
    const gotMode = await until(async () => (await readPage()).sels[1]?.opts.some((x) => x.v.toLowerCase() === 'overall'), 4000, 100);
    if (!gotMode.v) return { ok: false, why: 'mode select never offered Overall' };
    await setSel(1, 'overall');
    const want = `viewing: ${o.t.toLowerCase()} / overall`;
    const b = await until(async () => (await panelText()).toLowerCase().includes(want), 3000, 100);
    const bannerMs = Date.now() - t0;
    const set = await settlePage('months');
    if (!set) return { ok: false, why: 'page never settled on month rows' };
    const pg = set.pg;
    // the panel must now follow the page: same numbers as the cards, same month rows, within 3 s of the page settling
    const follow = await until(async () => { const m = /(\d+) of (\d+) attended/.exec(await panelText()); const mini = await panelMini(); return m && +m[1] === pg.cards.present && +m[2] === pg.cards.taken && rowsMap(mini) === rowsMap(pg.rows) && mini.length === pg.rows.length; }, 3000, 200);
    const p = await panelText(); const m = /(\d+) of (\d+) attended/.exec(p); const mini = await panelMini();
    const st = await getStore();
    const unchanged = JSON.stringify(st.svyasaAttendance?.subjects) === baseline.subjects && st.svyasaLedger?.snaps?.length === baseline.snaps;
    const monthsOk = rowsMap(mini) === rowsMap(pg.rows) && mini.length === pg.rows.length;
    const elapsed = bannerMs;
    const ok = !!b.v && bannerMs <= 3000 && !!follow.v && unchanged;
    return { ok, note: `banner ${bannerMs} ms, page settled ${set.ms} ms, panel followed ${follow.ms} ms`, why: ok ? '' : `banner=${!!b.v} elapsed=${elapsed} panel=${m && m[1]}/${m && m[2]} cards=${pg.cards.present}/${pg.cards.taken} unchanged=${unchanged} monthRowsMatch=${monthsOk}` };
  });
}
await toAll();

// ── A3 ──────────────────────────────────────────────────────────────
await check('A3', 'All Courses + one month: month section numbers = page table', async () => {
  await toAll();
  const st0 = (await readPage()).sels[1].opts.filter((o) => !['all', 'overall', 'calendar'].includes(o.v.toLowerCase()));
  if (!st0.length) return { ok: false, why: 'no month option' };
  await setSel(1, st0[0].v);
  const ok1 = await until(async () => { const t = await panelText(); return t.toLowerCase().includes(`viewing: all subjects / ${st0[0].t.toLowerCase()}`) && t; }, 3000, 150);
  const set = await settlePage('subjects');
  if (!set) return { ok: false, why: 'page never settled on subject rows' };
  const pg = set.pg;
  await until(async () => /Month totals: taken (\d+), present (\d+)/.test(await panelText()) && (await panelMini()).length === pg.rows.length, 3000, 200);
  const p = await panelText(); const mini = await panelMini();
  const m = /Month totals: taken (\d+), present (\d+)/.exec(p);
  const ok = !!ok1.v && !!m && +m[1] === pg.cards.taken && +m[2] === pg.cards.present && rowsMap(mini) === rowsMap(pg.rows) && mini.length === pg.rows.length && pg.rows.length > 0;
  return { ok, why: ok ? '' : `banner=${!!ok1.v} totals=${m && m[1]}/${m && m[2]} cards=${pg.cards.taken}/${pg.cards.present} rows page=${pg.rows.length} panel=${mini.length}` };
});
await toAll();

// ── A4 ──────────────────────────────────────────────────────────────
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
await check('A4', 'Calendar View: the extension reads every day by itself; each stored list equals what the day shows; no day left open', async () => {
  const opts = (await readPage()).sels[0].opts.filter((o) => o.v.toLowerCase() !== 'all');
  const course = opts[0]; const code = course.v.toUpperCase();
  // forget this course's saved days first, so only the extension's own reading can fill them (rig profile data only)
  await store.run((code) => new Promise((r) => chrome.storage.local.get('svyasaLedger', (o) => { const L = o.svyasaLedger; if (L && L.days) delete L.days[code]; chrome.storage.local.set({ svyasaLedger: L }, r); })), code);
  await setSel(0, course.v);
  await until(async () => (await readPage()).sels[1]?.opts.some((x) => x.v.toLowerCase() === 'calendar'), 4000, 100);
  await setSel(1, 'calendar');          // from here the script clicks NOTHING until the extension has finished
  await sleep(2500);
  const days = await page.run(() => Array.from(document.querySelectorAll('mwl-calendar-month-cell.cal-in-month.cal-has-events')).map((c) => ({ d: parseInt(c.querySelector('.cal-day-number').textContent, 10), n: parseInt(c.querySelector('.cal-day-badge')?.textContent, 10) })).filter((x) => x.n >= 1));
  const ym = await page.run(() => { for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,span,div,p')) { if (el.children.length) continue; const m = /^(\w+)\s+(\d{4})$/.exec(el.textContent.replace(/\s+/g, ' ').trim()); if (m) return [m[1].toLowerCase(), +m[2]]; } return null; });
  if (!days.length || !ym) return { ok: false, why: `no days with classes on screen (days=${days.length}, header=${!!ym})` };
  const pre = `${ym[1]}-${String(MONTHS.indexOf(ym[0]) + 1).padStart(2, '0')}-`;
  const keyOf = (d) => pre + String(d).padStart(2, '0');
  const t0 = Date.now();
  const full = await until(async () => { const rec = (await getStore()).svyasaLedger?.days?.[code] || {}; return days.every((x) => rec[keyOf(x.d)]?.s?.length === x.n); }, 30000, 500);
  const readMs = Date.now() - t0;
  const openAfter = await until(async () => (await page.run(() => document.querySelectorAll('mwl-calendar-month-cell.cal-open').length)) === 0, 4000, 250);
  await page.shot(path.join(EVID, 'A4-after-auto-read.png'));
  if (!full.v) return { ok: false, why: `extension did not store every day within 30 s (${days.length} days with classes)` };
  // answer key: now the SCRIPT opens each day and reads what the page shows
  const rec = (await getStore()).svyasaLedger.days[code]; let mismatches = 0;
  for (const x of days) {
    const pos = await page.run((d) => { const c = Array.from(document.querySelectorAll('mwl-calendar-month-cell.cal-in-month.cal-has-events')).find((e) => parseInt(e.querySelector('.cal-day-number').textContent, 10) === d); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, x.d);
    await page.click(pos.x, pos.y); await sleep(900);
    const shown = (await page.run(() => Array.from(document.querySelectorAll('.cal-open-day-events .cal-event-title')).map((e) => e.textContent.trim()))).map((t) => t[0]).join('');
    if (shown !== rec[keyOf(x.d)].s) mismatches++;
    const again = await page.run(() => { const q = document.querySelector('mwl-calendar-month-cell.cal-open')?.getBoundingClientRect(); return q && { x: q.x + q.width / 2, y: q.y + q.height / 2 }; });
    if (again) { await page.click(again.x, again.y); await until(async () => !(await page.run(() => document.querySelector('mwl-calendar-month-cell.cal-open'))), 2000, 200); }
  }
  const ok = !!openAfter.v && mismatches === 0;
  return { ok, note: `${days.length} days read by the extension in ${readMs} ms`, why: ok ? '' : `leftOpenByExtension=${!openAfter.v} mismatches=${mismatches}/${days.length}` };
});
await toAll();

// ── A5 ──────────────────────────────────────────────────────────────
const tablesOf = () => page.run(() => Array.from(document.querySelectorAll('table')).map((t) => ({ heads: Array.from(t.querySelectorAll('thead th')).map((h) => h.textContent.replace(/\s+/g, ' ').trim()), rows: Array.from(t.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent.replace(/\s+/g, ' ').trim())) })));
const num = (x) => { const s = String(x).replace(/[\s,]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const hi = (h, re) => h.findIndex((x) => re.test(x.toLowerCase()));
await check('A5', 'CIA Overall: stored attendance % and IA values = page cells; "-" stored as not published', async () => {
  await goHash('#/assessment-angular/assessment/student/scores/overall');
  await sleep(2500); await panelText();
  const exp = [];
  for (const t of await tablesOf()) {
    const iN = hi(t.heads, /^subjects?$/); if (iN < 0) continue;
    const ix = { att: hi(t.heads, /^attendance/), a1: hi(t.heads, /^ia-?\s*1$/), a2: hi(t.heads, /^ia-?\s*2$/) };
    for (const r of t.rows) if (r.length === t.heads.length) exp.push({ name: r[iN], att: ix.att >= 0 ? num(r[ix.att]) : null, ia1: ix.a1 >= 0 ? num(r[ix.a1]) : null, ia2: ix.a2 >= 0 ? num(r[ix.a2]) : null });
  }
  await until(async () => (await getStore()).svyasaScores?.cia?.rows?.length === exp.length, 5000);
  const got = ((await getStore()).svyasaScores?.cia?.rows || []).map((r) => ({ name: r.name, att: r.att, ia1: r.ia1, ia2: r.ia2 }));
  const ok = exp.length > 0 && same(got, exp);
  return { ok, why: ok ? '' : `page rows=${exp.length} stored=${got.length}` + (got.length === exp.length ? ' (values differ)' : '') };
});

// ── A6 ──────────────────────────────────────────────────────────────
await check('A6', 'University Exam: values by header; missing SGPA stored as not published', async () => {
  await goHash('#/assessment-angular/assessment/student/scores/universityexam');
  await sleep(1500);
  await page.run(() => { const s = document.querySelectorAll('select')[0]; s.selectedIndex = s.options.length - 1; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(4500); await panelText();
  const tabs = await tablesOf(); const exp = [];
  for (const t of tabs) {
    if (!t.heads.map((x) => x.toLowerCase()).includes('course code') || hi(t.heads, /^grade point/) < 0) continue;
    const ix = { code: hi(t.heads, /^course code/), gp: hi(t.heads, /^grade point/), cr: hi(t.heads, /^credits$/), cp: hi(t.heads, /^credit points/) };
    for (const r of t.rows) if (r.length === t.heads.length) exp.push({ code: r[ix.code], gp: num(r[ix.gp]), credits: num(r[ix.cr]), cp: ix.cp >= 0 ? num(r[ix.cp]) : null });
  }
  const cur = tabs.find((t) => /^current semester performance/i.test(t.heads[0] || ''));
  const cells = cur?.rows[0]?.length ?? -1, heads = cur?.heads.length ?? -1;
  const complete = cells === heads || cells === heads - 1;
  const off = cells === heads ? 0 : 1; const si = cur ? hi(cur.heads, /sgpa/) : -1;
  const expPublished = !!(complete && si >= 0 && num(cur.rows[0][si - off]) !== null);
  await until(async () => (await getStore()).svyasaScores?.uni?.courses?.length === exp.length, 5000);
  const u = (await getStore()).svyasaScores?.uni;
  const got = (u?.courses || []).map((c) => ({ code: c.code, gp: c.gp, credits: c.credits, cp: c.cp }));
  const ok = exp.length > 0 && same(got, exp) && u.sgpaPublished === expPublished && (!!u.current?.complete === complete);
  return { ok, note: expPublished ? 'SGPA is published on the page' : 'SGPA missing on the page -> not published', why: ok ? '' : `page courses=${exp.length} stored=${got.length} valuesEqual=${same(got, exp)} sgpaPublished stored=${u?.sgpaPublished} expected=${expPublished}; cells/heads=${cells}/${heads}` };
});

// ── A7 + A8 ─────────────────────────────────────────────────────────
await goHash(SUBJECTWISE); await toAll(); await sleep(1500);
await check('A7', 'dashboard opens; totals equal the panel and the page; "SGPA not published" shown when missing', async () => {
  const pg = await readPage(); const T = sum(pg.rows, 'taken'), P = sum(pg.rows, 'present');
  const p = await panelText(); const pm = /(\d+) present of (\d+) classes/.exec(p.slice(p.indexOf('Viewing:')));
  const d = await br.open(`chrome-extension://${EXT}/dashboard.html`);
  await d.send('Runtime.enable'); d.on((e) => { if (e.method === 'Runtime.exceptionThrown') errors.push('dashboard: ' + (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text).slice(0, 200)); });
  await sleep(2500);
  const text = await d.run(() => document.body.innerText);
  await d.shot(path.join(EVID, 'A7-dashboard.png'));
  const u = (await getStore()).svyasaScores?.uni;
  await br.send('Target.closeTarget', { targetId: d.targetId });
  const dm = new RegExp(`${P} present of ${T} classes`).test(text);
  const sg = !u || u.sgpaPublished || /SGPA not published/.test(text);
  const ok = dm && !!pm && +pm[1] === P && +pm[2] === T && sg;
  return { ok, why: ok ? '' : `dashboardHasTotals=${dm} panelEqualsPage=${!!pm && +pm[1] === P && +pm[2] === T} sgpaNote=${sg}` };
});
await check('A8', 'own account: never a "Different student detected" prompt; guard stored as a hash', async () => {
  const st = await getStore(); const g = st.svyasaGuard;
  const noPrompt = !panelTexts.some((t) => /Different student detected/.test(t));
  const hashed = !!g && /^[0-9a-f]{64}$/.test(g.hash || '');
  const nameLeak = JSON.stringify(st).toLowerCase().includes((await page.run(() => (document.querySelector('header .role-menu')?.textContent || '').replace(/\[.*\]/, '').trim().toLowerCase())) || '\u0000');
  const ok = noPrompt && hashed && !nameLeak;
  return { ok, why: ok ? '' : `noPrompt=${noPrompt} hashStored=${hashed} nameInStorage=${nameLeak}` };
});
await check('A9', 'no console errors from the extension during the run', async () => ({ ok: errors.length === 0, why: errors.slice(0, 4).join(' || ') }));

fs.writeFileSync(path.join(EVID, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.filter((r) => r.status !== 'PASS');
console.log(`\n${results.length - bad.length}/${results.length} PASS` + (bad.length ? `; FAIL: ${bad.map((r) => r.id).join(', ')}` : ''));
await br.send('Target.closeTarget', { targetId: store.targetId }).catch(() => {});
br.close(); process.exit(bad.length ? 1 : 0);
