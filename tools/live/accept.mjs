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
// an extension page we keep open only to read chrome.storage.local; if the browser drops it, it is opened again
const openStore = async () => { const x = await br.open(`chrome-extension://${EXT}/popup.html`); await x.send('Runtime.enable'); x.on((d) => { if (d.method === 'Runtime.exceptionThrown') errors.push('popup: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)); }); await sleep(800); return x; };
let storeTab = await openStore();
const store = { get targetId() { return storeTab.targetId; }, async run(...a) { try { return await storeTab.run(...a); } catch (e) { if (!/Session with given id|Target closed|Cannot find context/.test(e.message)) throw e; storeTab = await openStore(); return storeTab.run(...a); } } };
const getStore = () => store.run(() => new Promise((r) => chrome.storage.local.get(null, r)));

const results = []; const panelTexts = [];
const shortNames = (v, t = '') => { const c = v.split('|')[0], n = (v.split('|')[1] || t).replace(/[\s-]*\([^)]*\)\s*$/, ''); return [c.trim().toLowerCase(), n.split(/\s+/).filter((w) => w.length > 2).map((w) => w[0]).join('').slice(0, 6).toLowerCase()].filter(Boolean); };
const hdr = () => page.run(() => document.getElementById('sv-reading')?.textContent.trim() || '');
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
const panelMini = () => page.run(() => Array.from(document.querySelectorAll('#sv-panel .sv-barrow')).map((li) => { const m = /(\d+) of (\d+) attended/.exec(li.querySelector('.sv-barrow-num').textContent); return { label: li.querySelector('.sv-barrow-label').textContent.trim(), taken: +m[2], present: +m[1] }; }));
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
await check('B0', 'rig runs the v1.2 build (#sv-reading context line, no Reading:/Viewing:, version footer)', async () => {
  const h = (await until(async () => { const x = await hdr(); return /^(Attendance · |CIA Overall|University Exam|Nothing to read on this page)/.test(x) && x; }, 8000)).v || (await hdr());
  const p = await panelText();
  const ok = /^Attendance · /.test(h) && !/Reading:|Viewing:/.test(p) && /v\d+\.\d+\.\d+/.test(p);
  return { ok, why: ok ? '' : `header="${h}" oldBannerText=${/Reading:|Viewing:/.test(p)} version=${/v\d+\.\d+\.\d+/.test(p)}` };
});

// ── A1 ──────────────────────────────────────────────────────────────
let baseline;
await check('A1', 'All Courses + ALL: header, verdict counts and stored totals = values computed from the page rows; storage written', async () => {
  await toAll(); await sleep(1500);
  const pg = (await settlePage('subjects'))?.pg || { rows: [] }; const p = await panelText();
  const m = /(\d+) of (\d+) subjects? below 75%/.exec(p);   // the verdict sentence, shown as the panel's answer
  const below = pg.rows.filter((r) => 100 * r.present < 75 * r.taken).length;
  const st = await getStore(); const subs = st.svyasaAttendance?.subjects || [];
  const T = sum(pg.rows, 'taken'), P = sum(pg.rows, 'present');
  await page.shot(path.join(EVID, 'mode-all.png'));
  baseline = { subjects: JSON.stringify(subs), snaps: st.svyasaLedger?.snaps?.length, T, P };
  const ok = pg.rows.length > 0 && T > 0 && (await hdr()) === 'Attendance · All courses' && m && +m[1] === below && +m[2] === pg.rows.length && sum(subs.map((s) => ({ t: s.total })), 't') === T && sum(subs.map((s) => ({ p: s.present })), 'p') === P && subs.length === pg.rows.length;
  return { ok, why: ok ? '' : `rows=${pg.rows.length} pageT=${T} pageP=${P} header="${await hdr()}" verdict=${m && m[1]}/${m && m[2]} expected=${below}/${pg.rows.length} stored=${subs.length} subjects` };
});

await check('A1b', 'All Courses bars: every bar % and need/skip number, the tile counts and the headline equal values computed from the page table', async () => {
  await toAll(); await sleep(800);
  const pg = (await settlePage('subjects'))?.pg || { rows: [] };
  // independent integer arithmetic: meets iff present*100 >= 75*taken; skip floored, need ceiled
  const exp = pg.rows.map((r) => { const d = 100 * r.present - 75 * r.taken; return { pct: (Math.floor((1000 * r.present) / r.taken) / 10).toFixed(1) + '%', w: String(Math.min(100, Math.floor((100 * r.present) / r.taken))), m: d < 0 ? '−' + Math.ceil(-d / 25) + ' need' : d >= 75 ? '+' + Math.floor(d / 75) + ' skip' : '0 spare', mar: d < 0 ? -Math.ceil(-d / 25) : Math.floor(d / 75), tone: d < 0 ? 'low' : d === 0 ? 'edge' : 'ok' }; });
  await until(async () => (await page.run(() => document.querySelectorAll('#sv-panel .sv-arow').length)) === exp.length, 4000, 200);
  const got = await page.run(() => ({ rows: Array.from(document.querySelectorAll('#sv-panel .sv-arow')).map((li) => ({ pct: li.querySelector('.sv-abar-pct').textContent.trim(), m: li.querySelector('.sv-amargin').textContent.trim(), w: li.querySelector('.sv-abar-fill').dataset.w, cls: li.className })), counts: Array.from(document.querySelectorAll('#sv-panel .sv-count-n')).map((e) => +e.textContent), head: document.querySelector('#sv-panel .sv-allmode .sv-headline')?.textContent.trim(), marker: !!document.querySelector('#sv-panel .sv-arow .sv-bar-target'), badge: !!document.querySelector('#sv-panel .sv-overall-pct') }));
  const key = (x) => x.pct + '|' + x.m;
  const same2 = JSON.stringify(exp.map(key).sort()) === JSON.stringify(got.rows.map(key).sort());
  const sorted = got.rows.every((r, i) => i === 0 || (+r.m.replace(/[^\d+−-]/g, '').replace('−', '-') || 0) >= (+got.rows[i - 1].m.replace(/[^\d+−-]/g, '').replace('−', '-') || 0));
  const widths = JSON.stringify(exp.map((e) => e.w).sort()) === JSON.stringify(got.rows.map((r) => r.w).sort());
  const n = { low: exp.filter((e) => e.tone === 'low').length, edge: exp.filter((e) => e.tone === 'edge').length, ok: exp.filter((e) => e.tone === 'ok').length };
  const counts = JSON.stringify(got.counts) === JSON.stringify([n.low, n.edge, n.ok]);
  const head = got.head === `${n.low} of ${exp.length} ${exp.length === 1 ? 'subject' : 'subjects'} below 75%`;
  await page.shot(path.join(EVID, 'mode-all-courses.png'));
  const ok = exp.length > 0 && same2 && sorted && widths && counts && head && got.marker && !got.badge;
  const ek = exp.map(key).sort(), gk = got.rows.map(key).sort(); return { ok, why: ok ? '' : `diff=${JSON.stringify(ek.filter((k, i) => k !== gk[i]).map((k) => 'page ' + k))}/${JSON.stringify(gk.filter((k, i) => k !== ek[i]).map((k) => 'panel ' + k))} rows=${exp.length}/${got.rows.length} valuesEqual=${same2} worstFirst=${sorted} barWidths=${widths} tileCounts=${counts} headline=${head} marker=${got.marker} overallBadgeGone=${!got.badge}` };
});

await check('A1c', 'Attend next / Miss next per subject equal values computed from the page table; the warning is on exactly the subjects that would drop below 75%', async () => {
  await toAll(); await sleep(800);
  const pg = (await settlePage('subjects'))?.pg || { rows: [] };
  const T = (p, q) => Math.floor((p * 1000) / q), sg = (n) => (n === 0 ? '0.0%' : (n > 0 ? '+' : '−') + (Math.abs(n) / 10).toFixed(1) + '%'), sh = (n) => (n / 10).toFixed(1) + '%';
  // what the student sees must add up: shown current + shown delta = shown new (all in whole tenths, cut not rounded)
  const exp = pg.rows.map((r) => { const c = T(r.present, r.taken), u = T(r.present + 1, r.taken + 1), d = T(r.present, r.taken + 1); return `Attend next → ${sh(u)} (${sg(u - c)}) | Miss next → ${sh(d)} (${sg(d - c)})` + (100 * r.present >= 75 * r.taken && 100 * r.present < 75 * (r.taken + 1) ? ' | WARN' : ''); }).sort();
  await until(async () => (await page.run(() => document.querySelectorAll('#sv-panel .sv-arow .sv-next-full').length)) === exp.length, 4000, 200);
  const got = (await page.run(() => Array.from(document.querySelectorAll('#sv-panel .sv-arow')).map((li) => { const n = li.querySelector('.sv-next-full'), c = li.querySelector('.sv-next'); if (!n || !c) return 'none'; const full = Array.from(n.querySelectorAll('.sv-nx')).map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join(' | '); const d = Array.from(n.querySelectorAll('strong')).map((x) => x.textContent.replace(/[()]/g, '')); const compact = c.querySelector('.sv-nx-label').textContent + ' attend ' + d[0] + ' · miss ' + d[1]; return (c.textContent.replace(/\s+/g, ' ').trim().startsWith(compact) ? '' : 'COMPACT-MISMATCH ') + full + (c.querySelector('.sv-nx-warn') ? ' | WARN' : ''); }))).sort();
  const addUp = await page.run(() => Array.from(document.querySelectorAll('#sv-panel .sv-arow')).every((li) => { const n = (x) => Math.round(parseFloat(x.replace('−', '-')) * 10); const cur = n(li.querySelector('.sv-abar-pct').textContent); const m = /Attend next → ([\d.]+)% \(([+−]?[\d.]+)%\)\s*Miss next → ([\d.]+)% \(([+−]?[\d.]+)%\)/.exec(li.querySelector('.sv-next-full').textContent.replace(/\s+/g, ' ')); return !!m && cur + n(m[2]) === n(m[1]) && cur + n(m[4]) === n(m[3]); }));
  const ok = exp.length > 0 && JSON.stringify(exp) === JSON.stringify(got) && addUp;
  await page.shot(path.join(EVID, 'mode-all-courses-next.png'));
  return { ok, why: ok ? '' : `rows=${exp.length}/${got.length} equal=${JSON.stringify(exp) === JSON.stringify(got)} addsUpOnScreen=${addUp}` };
});

// ── A2 ──────────────────────────────────────────────────────────────
for (const pick of [0, 1, 2]) {
  const id = `A2-${pick + 1}`;
  await check(id, 'course + Overall: context line within 3 s; selected-subject numbers = page cards; stored totals unchanged', async () => {
    await toAll();
    const opts = (await readPage()).sels[0].opts.filter((o) => o.v.toLowerCase() !== 'all');
    const o = opts[[0, Math.floor(opts.length / 2), opts.length - 1][pick]];
    const t0 = Date.now();
    await setSel(0, o.v);
    const gotMode = await until(async () => (await readPage()).sels[1]?.opts.some((x) => x.v.toLowerCase() === 'overall'), 4000, 100);
    if (!gotMode.v) return { ok: false, why: 'mode select never offered Overall' };
    await setSel(1, 'overall');
    const code = o.v.split('|')[0].trim().toLowerCase();
    const b = await until(async () => { const h = (await hdr()).toLowerCase(); return h.startsWith('attendance · ') && shortNames(o.v, o.t).some((x) => h.includes(x)) && h.endsWith('overall'); }, 3000, 100);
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
    if (pick === 0) await page.shot(path.join(EVID, 'mode-course.png'));
    const ok = pg.cards && pg.cards.taken > 0 && pg.cards.present >= 0 && pg.rows.length > 0 && !!b.v && bannerMs <= 3000 && !!follow.v && unchanged;
    return { ok, note: `banner ${bannerMs} ms, page settled ${set.ms} ms, panel followed ${follow.ms} ms`, why: ok ? '' : `header=${!!b.v} elapsed=${elapsed} panel=${m && m[1]}/${m && m[2]} cards=${pg.cards.present}/${pg.cards.taken} unchanged=${unchanged} monthRowsMatch=${monthsOk}` };
  });
}
await toAll();

// ── A3 ──────────────────────────────────────────────────────────────
await check('A3', 'All Courses + one month: month section numbers = page table', async () => {
  await toAll();
  const st0 = (await readPage()).sels[1].opts.filter((o) => !['all', 'overall', 'calendar'].includes(o.v.toLowerCase()));
  if (!st0.length) return { ok: false, why: 'no month option' };
  await setSel(1, st0[0].v);
  const ok1 = await until(async () => (await hdr()).toLowerCase() === `attendance · all courses · ${st0[0].t.toLowerCase()}`, 3000, 150);
  const set = await settlePage('subjects');
  if (!set) return { ok: false, why: 'page never settled on subject rows' };
  const pg = set.pg;
  await until(async () => /you attended (\d+) of (\d+) classes/.test(await panelText()) && (await panelMini()).length === pg.rows.length, 3000, 200);
  const p = await panelText(); const mini = await panelMini();
  const m = /you attended (\d+) of (\d+) classes/.exec(p); // headline: present of taken
  await page.shot(path.join(EVID, 'mode-month.png'));
  const ok = !!ok1.v && pg.cards.taken > 0 && !!m && +m[2] === pg.cards.taken && +m[1] === pg.cards.present && rowsMap(mini) === rowsMap(pg.rows) && mini.length === pg.rows.length && pg.rows.length > 0;
  return { ok, why: ok ? '' : `header=${!!ok1.v} headline=${m && m[1]}/${m && m[2]} cards=${pg.cards.present}/${pg.cards.taken} rows page=${pg.rows.length} panel=${mini.length}` };
});
await toAll();

// ── A4 ──────────────────────────────────────────────────────────────
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const reloadFresh = async () => { await page.run(() => location.reload()); await sleep(2500); await until(async () => page.run(() => !!document.querySelector('app-subject-wise-attendance select') && !!document.getElementById('sv-panel')), 15000, 300); await sleep(2500); await openPanel(); };
const setAuto = (on) => store.run((on) => new Promise((r) => chrome.storage.local.set({ svyasaSettings: { autoCalendar: on } }, r)), on);   // start every calendar check from a known setting
const clearDays = (code) => store.run((code) => new Promise((r) => chrome.storage.local.get('svyasaLedger', (o) => { const L = o.svyasaLedger; if (L && L.days) delete L.days[code]; chrome.storage.local.set({ svyasaLedger: L }, r); })), code);
const clickLog = () => page.run(() => { window.__vk = window.__vk || { times: [] }; if (!window.__vkHooked) { window.__vkHooked = true; document.addEventListener('click', (e) => { if (!e.isTrusted) window.__vk.times.push(Date.now()); }, true); } window.__vk.times = []; });
const clickTimes = () => page.run(() => window.__vk.times);
const calDays = () => page.run(() => Array.from(document.querySelectorAll('mwl-calendar-month-cell.cal-in-month.cal-has-events')).map((c) => ({ d: parseInt(c.querySelector('.cal-day-number').textContent, 10), n: parseInt(c.querySelector('.cal-day-badge')?.textContent, 10) })).filter((x) => x.n >= 1));
const calYM = () => page.run(() => { for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,span,div,p')) { if (el.children.length) continue; const m = /^(\w+)\s+(\d{4})$/.exec(el.textContent.replace(/\s+/g, ' ').trim()); if (m) return [m[1].toLowerCase(), +m[2]]; } return null; });
const prevMonth = async () => { const ok = await page.run(() => { const b = Array.from(document.querySelectorAll('button,div,span')).find((e) => e.children.length === 0 && e.textContent.trim() === 'Previous'); if (!b) return false; b.click(); return true; }); await sleep(2200); return ok; };  // the side panel covers the calendar's own Previous button, so it is pressed from the script (a navigation control, never a day cell)
const keyOf = (ym, d) => `${ym[1]}-${String(MONTHS.indexOf(ym[0]) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
let A4course = null;
async function openCalendarFor(course) { await setSel(0, course.v); await until(async () => (await readPage()).sels[1]?.opts.some((x) => x.v.toLowerCase() === 'calendar'), 4000, 100); await setSel(1, 'calendar'); }

await check('A4', 'Calendar auto-read: waits 2 s idle, >=400 ms between days, shows progress + Stop, fills every day, lists equal the page, nothing left open', async () => {
  A4course = (await readPage()).sels[0].opts.filter((o) => o.v.toLowerCase() !== 'all')[0];
  const code = A4course.v.split('|')[0].trim().toUpperCase();
  await setAuto(true); await clearDays(code); await reloadFresh(); await clickLog();
  await openCalendarFor(A4course);        // from here the script clicks NOTHING until the extension has finished
  await sleep(1500);
  const early = (await clickTimes()).length;
  await sleep(1200);
  const days = await calDays(), ym = await calYM();
  if (!days.length || !ym) return { ok: false, why: `no days with classes on screen (days=${days.length}, header=${!!ym})` };
  let sawProgress = false, sawStop = false;
  const full = await until(async () => {
    const t = await panelText();
    if (/Reading days… \d+ of \d+/.test(t)) { sawProgress = true; sawStop = sawStop || await page.run(() => !!document.getElementById('sv-cal-stop')); }
    const rec = (await getStore()).svyasaLedger?.days?.[code] || {};
    return days.every((x) => rec[keyOf(ym, x.d)]?.s?.length === x.n);
  }, 40000, 250);
  await sleep(1500);
  const times = await clickTimes(); const gaps = times.slice(1).map((t, i) => t - times[i]); const minGap = gaps.length ? Math.min(...gaps) : 9999;
  const openAfter = await page.run(() => document.querySelectorAll('mwl-calendar-month-cell.cal-open').length);
  await page.shot(path.join(EVID, 'mode-calendar.png'));
  if (!full.v) { const r0 = (await getStore()).svyasaLedger?.days?.[code] || {}; return { ok: false, why: `extension did not store every day within 40 s (${days.length} days on screen, header=${ym && ym.join(' ')}, stored keys=${Object.keys(r0).length}, keysMatching=${days.filter((x) => r0[keyOf(ym, x.d)]).length}, listsMatchingCount=${days.filter((x) => r0[keyOf(ym, x.d)]?.s?.length === x.n).length}, script-visible clicks=${(await clickTimes()).length}, panel='${(await panelText()).slice(0, 120)}')` }; }
  const rec = (await getStore()).svyasaLedger.days[code]; let mismatches = 0; var A4dbg;
  await page.run(() => { const t = document.getElementById('sv-toggle'); if (!document.getElementById('sv-panel').classList.contains('sv-panel-hidden')) t.click(); }); await sleep(500); // the browser window can be narrow: the side panel must not cover the cells the script clicks
  for (const x of days) {  // answer key: now the SCRIPT opens each day (a real click) and reads what the page shows
    const pos = await page.run((d) => { const c = Array.from(document.querySelectorAll('mwl-calendar-month-cell.cal-in-month.cal-has-events')).find((e) => parseInt(e.querySelector('.cal-day-number').textContent, 10) === d); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, x.d);
    // rows move while an earlier day's list is collapsing: click only where the cell has stayed put for 300 ms
    let still = pos; for (let k = 0; k < 20; k++) { await sleep(300); const q = await page.run((d) => { const c = Array.from(document.querySelectorAll('mwl-calendar-month-cell.cal-in-month.cal-has-events')).find((e) => parseInt(e.querySelector('.cal-day-number').textContent, 10) === d); const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, x.d); if (Math.abs(q.y - still.y) < 1 && Math.abs(q.x - still.x) < 1) { still = q; break; } still = q; }
    await page.click(still.x, still.y); await sleep(900);
    const shown = (await until(async () => { const r = await page.run((n) => { const c = document.querySelector('mwl-calendar-month-cell.cal-open'); const wrap = c && c.closest('.cal-cell-row') && c.closest('.cal-cell-row').parentElement; const blocks = wrap ? Array.from(wrap.querySelectorAll('.cal-open-day-events')).filter((b) => !b.closest('.ng-leave')) : []; const t = blocks.length ? Array.from(blocks[blocks.length - 1].querySelectorAll('.cal-event-title')).map((e) => e.textContent.trim()[0]).join('') : ''; return t.length === n ? t : null; }, x.n); return r; }, 3000, 150)).v || '';
    if (shown !== rec[keyOf(ym, x.d)].s) { mismatches++; (A4dbg ||= []).push(`d${x.d}: page="${shown}" stored="${rec[keyOf(ym, x.d)].s}" n=${x.n} at=${Math.round(pos.x)},${Math.round(pos.y)}`); }
    const again = await page.run(() => { const q = document.querySelector('mwl-calendar-month-cell.cal-open')?.getBoundingClientRect(); return q && { x: q.x + q.width / 2, y: q.y + q.height / 2 }; });
    if (again) { await page.click(again.x, again.y); await until(async () => !(await page.run(() => document.querySelector('mwl-calendar-month-cell.cal-open'))), 2000, 200); }
  }
  await openPanel();
  const ok = early === 0 && minGap >= 400 && openAfter === 0 && mismatches === 0 && sawProgress && sawStop && times.length >= days.length;
  return { ok, note: `${days.length} days, ${times.length} script clicks, smallest gap ${minGap} ms`, why: ok ? '' : `clicksInFirst1.5s=${early} minGap=${minGap} openAfter=${openAfter} mismatches=${mismatches}/${days.length} progressLine=${sawProgress} ${(A4dbg || []).slice(0, 3).join(' | ')} stopButton=${sawStop}` };
});

await check('A4b', 'Calendar auto-read: a click during the run stops it, and it does not restart', async () => {
  await clickLog();
  let days = [];
  for (let i = 0; i < 4 && days.length < 3; i++) { await prevMonth(); days = await calDays(); }   // a fresh earlier month with enough days to interrupt
  if (days.length < 3) return { ok: false, why: 'NOT TESTED: no earlier month with at least 3 days with classes' };
  const ym = await calYM(), code = A4course.v.split('|')[0].trim().toUpperCase();
  const started = await until(async () => /Reading days… \d+ of \d+/.test(await panelText()), 15000, 150);
  if (!started.v) return { ok: false, why: 'the run never started in the earlier month' };
  const pos = await page.run(() => { const e = document.querySelector('#sv-panel .sv-sync span'); const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; });
  await page.click(pos.x, pos.y);                      // a real click on a non-interactive part of the panel
  await sleep(1500); const n1 = (await clickTimes()).length; await sleep(4000); const n2 = (await clickTimes()).length;
  const gone = !(await panelText()).includes('Reading days');
  const rec = (await getStore()).svyasaLedger?.days?.[code] || {};
  const read = days.filter((x) => rec[keyOf(ym, x.d)]?.s).length;
  const openAfter = await page.run(() => document.querySelectorAll('mwl-calendar-month-cell.cal-open').length);
  const ok = gone && n2 === n1 && read < days.length && openAfter === 0;
  return { ok, why: ok ? '' : `progressLineGone=${gone} clicksAfterStop=${n2 - n1} read=${read}/${days.length} openAfter=${openAfter}` };
});

await check('A4c', 'Auto-read OFF: the extension clicks nothing', async () => {
  const code = A4course.v.split('|')[0].trim().toUpperCase();
  await setAuto(true); await clearDays(code); await reloadFresh();
  // the panel redraws itself while a calendar run is in progress, which can swallow a click: click until the box shows the wanted state
  const trace = [];
  const settle = async () => { for (let k = 0; k < 20; k++) { const y1 = await page.run(() => { const e = document.getElementById('sv-autocal'); return e ? Math.round(e.getBoundingClientRect().y) : -1; }); await sleep(400); const y2 = await page.run(() => { const e = document.getElementById('sv-autocal'); return e ? Math.round(e.getBoundingClientRect().y) : -1; }); if (y1 === y2 && y1 >= 0) return; } }; // the panel moves while the calendar mode draws
  const tick = async (wantChecked) => { for (let k = 0; k < 4; k++) { await settle(); const box = await page.run(() => { const e = document.getElementById('sv-autocal'); e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, on: e.checked, vw: innerWidth }; }); const top = await page.run((x, y) => { const e = document.elementFromPoint(x, y); return e ? (e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 30)) : 'none'; }, box.x, box.y); trace.push(`want=${wantChecked} on=${box.on} at=${Math.round(box.x)},${Math.round(box.y)} top=${top} view=${box.vw}`); if (box.on === wantChecked) break; await page.click(box.x, box.y); await sleep(300); trace.push(`vis=${await page.run(() => document.visibilityState + '/' + document.hasFocus())}`); trace.push(`after: checked=${await page.run(() => document.getElementById('sv-autocal')?.checked)} stored=${JSON.stringify((await getStore()).svyasaSettings)} scrollTop=${await page.run(() => document.getElementById('sv-panel').scrollTop)}`); await sleep(400); } };
  await tick(false);                                      // OFF
  const saved = (await getStore()).svyasaSettings?.autoCalendar === false;
  await clickLog();
  await openCalendarFor(A4course);
  await sleep(9000);                                      // far longer than the 2 s wait
  const clicks = (await clickTimes()).length;
  const note = (await panelText()).includes('Auto-read is off');
  await page.shot(path.join(EVID, 'A4c-off.png'));
  await tick(true);                                       // back ON
  const back = (await getStore()).svyasaSettings?.autoCalendar !== false;
  await toAll();
  const ok = saved && clicks === 0 && note && back;
  return { ok, why: ok ? '' : `trace=[${trace.join('; ')}] stored=${JSON.stringify((await getStore()).svyasaSettings)} settingSaved=${saved} scriptClicks=${clicks} noteShown=${note} restoredOn=${back}` };
});

// ── A5 ──────────────────────────────────────────────────────────────
const tablesOf = () => page.run(() => Array.from(document.querySelectorAll('table')).map((t) => ({ heads: Array.from(t.querySelectorAll('thead th')).map((h) => h.textContent.replace(/\s+/g, ' ').trim()), rows: Array.from(t.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent.replace(/\s+/g, ' ').trim())) })));
// Independent of the extension's parser on purpose: parseFloat on the text, nothing else. "22.0 /30" -> 22, "13.33" -> 13.33, "-" or "" -> null.
const num = (x) => { const n = parseFloat(String(x).replace(/,/g, '')); return Number.isNaN(n) ? null : n; };
const printed = (x) => String(x).split('/')[0].replace(/,/g, '').trim();                       // the number exactly as printed ("22.0", "13.33")
const isBlank = (x) => /^[\s\-\u2013\u2014]*$/.test(String(x));
const outOf = (head) => { const m = /out of\s*(\d+)/i.exec(head); return m ? m[1] : null; };
// What the panel must show for each CIA subject card, worked out from the page cells alone.
const ciaExpect = async () => {
  const out = [];
  for (const t of await tablesOf()) {
    const hh = t.heads.map((x) => x.toLowerCase()), iN = hh.findIndex((x) => /^subjects?$/.test(x)); if (iN < 0) continue;
    const col = (re) => hh.findIndex((x) => re.test(x));
    const c = { att: col(/^attendance/), a1: col(/^ia-?\s*1$/), a2: col(/^ia-?\s*2$/), ia: col(/^internal assessment/), cia: col(/^cia/), tot: col(/^total/) };
    const val = (r, i, of) => (i < 0 ? null : isBlank(r[i]) ? 'not published' : num(r[i]) === null ? r[i].trim() : printed(r[i]) + (of ? ' of ' + of : ''));
    for (const r of t.rows) {
      if (r.length !== t.heads.length) continue;
      const e = { name: r[iN], att: c.att < 0 ? null : isBlank(r[c.att]) ? 'not published' : num(r[c.att]) === null ? r[c.att].trim() : printed(r[c.att]) + '%' };
      if (c.a1 >= 0 || c.a2 >= 0) {
        const p1 = num(r[c.a1]), p2 = num(r[c.a2]);
        e.lines = [val(r, c.a1, 30), val(r, c.a2, 30)];
        const of = (c.ia >= 0 && outOf(t.heads[c.ia])) || '20';
        e.total = c.ia >= 0 && !isBlank(r[c.ia]) ? val(r, c.ia, of) : (p1 !== null && p2 !== null ? `${Math.round(((p1 + p2) / 60) * 20 * 100) / 100} of ${of}` : 'not published');
      } else if (c.cia >= 0 || c.tot >= 0) {
        e.none = 'No internal assessment for this subject';
        e.labs = [val(r, c.cia, c.cia >= 0 ? outOf(t.heads[c.cia]) : null), val(r, c.tot, c.tot >= 0 ? outOf(t.heads[c.tot]) : null)];
      } else e.none = c.att >= 0 ? 'No marks on this page' : 'No attendance or marks on this page';
      out.push(e);
    }
  }
  return out;
};
const ciaPanel = () => page.run(() => Array.from(document.querySelectorAll('#sv-panel .sv-score')).map((li) => {
  const e = { name: li.querySelector('.sv-score-name').textContent.trim(), att: li.querySelector('.sv-score-att strong')?.textContent.trim() ?? null };
  const lines = Array.from(li.querySelectorAll('.sv-score-line')).map((l) => l.lastElementChild.textContent.trim());
  const tot = li.querySelector('.sv-score-total'), none = li.querySelector('.sv-score-none');
  if (lines.length) { e.lines = lines; e.total = tot?.querySelector('strong')?.textContent.trim() ?? null; }
  if (none) { e.none = none.textContent.trim(); if (tot) e.labs = Array.from(tot.querySelectorAll('strong')).map((x) => x.textContent.trim()); }
  return e;
}));
// number of numeric IA cells on the page: the check must have something real to compare
const numericIaCells = async () => { let n = 0; for (const t of await tablesOf()) { const hh = t.heads.map((x) => x.toLowerCase()); const idx = hh.map((x, i) => (/^(ia-?\s*[12]|internal assessment)/.test(x) ? i : -1)).filter((i) => i >= 0); for (const r of t.rows) if (r.length === t.heads.length) for (const i of idx) if (num(r[i]) !== null) n++; } return n; };
const hi = (h, re) => h.findIndex((x) => re.test(x.toLowerCase()));
await check('A5', 'CIA Overall: every numeric cell on the page (as printed) is in the panel and in storage; only real "-" cells say not published', async () => {
  await goHash('#/assessment-angular/assessment/student/scores/overall');
  await sleep(2500); await panelText();
  const real = await numericIaCells();
  if (real === 0) return { ok: false, why: 'cannot verify: the page has no numeric IA cell, so this run proves nothing (not counted as a pass)' };
  const exp = await ciaExpect();
  await until(async () => same(exp, await ciaPanel()), 6000, 250);
  const got = await ciaPanel(), bad = [];
  if (exp.length !== got.length) bad.push(`cards ${got.length} vs page rows ${exp.length}`);
  exp.forEach((e, i) => { if (!same(e, got[i])) bad.push(`row ${i + 1} (${e.name.slice(0, 18)}): page expects ${JSON.stringify(e).slice(0, 160)} panel shows ${JSON.stringify(got[i]).slice(0, 160)}`); });
  // a numeric IA cell must never be shown as not published
  const falseNP = exp.filter((e, i) => e.lines && got[i] && (e.lines.some((x, j) => x !== 'not published' && got[i].lines && got[i].lines[j] === 'not published') || (e.total !== 'not published' && got[i].total === 'not published'))).length;
  if (!exp.some((e) => e.lines && e.lines.some((x) => x !== 'not published' && /^\d/.test(x)))) bad.push('no numeric IA value expected for any subject: nothing real to compare');
  if (!got.some((g) => g.lines && g.lines.some((x) => /^\d/.test(x)))) bad.push('the panel shows no numeric IA value at all');
  if (falseNP) bad.push(`${falseNP} subject(s): a numeric IA cell shown as "not published"`);
  // storage: every numeric cell, compared as numbers
  const stored = (await getStore()).svyasaScores?.cia?.rows || [];
  let i = 0;
  for (const t of await tablesOf()) {
    const hh = t.heads.map((x) => x.toLowerCase()); if (!hh.some((x) => /^subjects?$/.test(x))) continue;
    const col = (re) => hh.findIndex((x) => re.test(x));
    const keys = { att: col(/^attendance/), ia1: col(/^ia-?\s*1$/), ia2: col(/^ia-?\s*2$/), iaPage: col(/^internal assessment/), cia: col(/^cia/), total: col(/^total/) };
    for (const r of t.rows) { if (r.length !== t.heads.length) continue; const s1 = stored[i++]; if (!s1) { bad.push('stored row missing'); continue; } for (const [k, ci] of Object.entries(keys)) if (ci >= 0 && num(r[ci]) !== s1[k]) bad.push(`stored ${k} of row ${i}: page ${num(r[ci])} stored ${s1[k]}`); }
  }
  await page.shot(path.join(EVID, 'mode-cia-check.png'));
  return { ok: bad.length === 0, note: `${real} numeric IA cells compared`, why: bad.slice(0, 4).join(' | ') };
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
const nonAttSelects = () => page.run(() => Array.from(document.querySelectorAll('select')).filter((x) => !x.closest('app-subject-wise-attendance') && !x.closest('#sv-panel')).map((x) => ({ text: x.options[x.selectedIndex]?.textContent.trim() || '', n: x.options.length })));
const ciaFromPanel = ciaPanel;
const ciaFromPage = ciaExpect;

await check('A7a', 'Attendance -> CIA Overall -> University Exam -> Attendance: the header names each page and the panel values equal the page cells', async () => {
  const bad = [];
  // 1 attendance
  if (!/^Attendance · /.test(await hdr())) bad.push('attendance header=' + (await hdr()));
  // 2 CIA
  const t0 = Date.now();
  await page.run((h) => { location.hash = h; }, '#/assessment-angular/assessment/student/scores/overall');
  const sem = async () => (await nonAttSelects())[0]?.text || '';
  const cia = await until(async () => { const exp = await ciaFromPage(); const got = await ciaFromPanel(); return exp.length > 0 && same(exp, got) && (await hdr()) === `CIA Overall · ${await sem()}` && exp; }, 8000, 250);
  if (cia.v && (await numericIaCells()) === 0 && !(cia.v.some((e) => e.att && e.att !== 'not published'))) bad.push('CIA: nothing real to compare');
  if (!cia.v) bad.push(`CIA: header="${await hdr()}" semester="${await sem()}" panelRows=${(await ciaFromPanel()).length} pageRows=${(await ciaFromPage()).length} valuesEqual=${same(await ciaFromPage(), await ciaFromPanel())}`);
  await page.shot(path.join(EVID, 'mode-cia.png'));
  if (cia.v && !cia.v.some((e) => (e.att && e.att !== 'not published') || (e.lines && e.lines.some((x) => /^\d/.test(x))))) bad.push('CIA: every value empty, nothing real compared');
  // 3 University Exam
  await page.run((h) => { location.hash = h; }, '#/assessment-angular/assessment/student/scores/universityexam'); await sleep(1500);
  await page.run(() => { const s = document.querySelectorAll('select')[0]; s.selectedIndex = s.options.length - 1; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const uniExp = async () => { const tabs = await tablesOf(); const out = []; for (const t of tabs) { if (!t.heads.map((x) => x.toLowerCase()).includes('course code') || hi(t.heads, /^grade point/) < 0) continue; const ix = { code: hi(t.heads, /^course code/), gr: hi(t.heads, /^result\/grade/), gp: hi(t.heads, /^grade point/), cr: hi(t.heads, /^credits$/) }; for (const r of t.rows) if (r.length === t.heads.length) out.push({ code: r[ix.code], grade: r[ix.gr], meta: `${num(r[ix.gp]) === null ? 'not published' : num(r[ix.gp])} grade points · ${num(r[ix.cr]) === null ? 'not published' : num(r[ix.cr])} credits` }); } const cur = tabs.find((t) => /^current semester performance/i.test(t.heads[0] || '')); const cells = cur?.rows[0]?.length ?? -1, heads = cur?.heads.length ?? -1; const complete = cells === heads || cells === heads - 1; const si = cur ? hi(cur.heads, /sgpa/) : -1; const sg = complete && si >= 0 ? num(cur.rows[0][si - (cells === heads ? 0 : 1)]) : null; return { out, sg }; };
  const uniGot = () => page.run(() => ({ tiles: Array.from(document.querySelectorAll('#sv-panel .sv-tile')).map((li) => ({ code: li.querySelector('.sv-tile-code').textContent.trim(), grade: li.querySelector('.sv-tile-grade').textContent.trim(), meta: li.querySelector('.sv-tile-meta').textContent.trim() })), head: document.querySelector('#sv-panel .sv-headline')?.textContent || '' }));
  const uni = await until(async () => { const e = await uniExp(); const g = await uniGot(); const sels = (await nonAttSelects()).map((x) => x.text).filter(Boolean); return e.out.length > 0 && same(e.out, g.tiles) && g.head.includes(`SGPA: ${e.sg === null ? 'not published' : e.sg}.`) && (await hdr()) === 'University Exam · ' + sels.join(' · ') && e; }, 9000, 300);
  if (!uni.v) { const e = await uniExp(), g = await uniGot(); bad.push(`University Exam: header="${await hdr()}" pageCourses=${e.out.length} panelTiles=${g.tiles.length} equal=${same(e.out, g.tiles)} sgpaExpected=${e.sg === null ? 'not published' : 'a number'} headlineHasIt=${g.head.includes(`SGPA: ${e.sg === null ? 'not published' : e.sg}.`)}`); }
  await page.shot(path.join(EVID, 'mode-uni.png'));
  // 4 back to attendance
  await page.run((h) => { location.hash = h; }, SUBJECTWISE);
  const back = await until(async () => { const pg = await readPage(); const p = await panelText(); const m = /Overall [\d.]+% · (\d+) of (\d+)/.exec(p); return /^Attendance · /.test(await hdr()) && pg.rows.length > 0 && m && +m[1] === sum(pg.rows, 'present') && +m[2] === sum(pg.rows, 'taken'); }, 9000, 300);
  if (!back.v) bad.push('back on attendance: header=' + (await hdr()));
  return { ok: bad.length === 0, why: bad.join(' | ') };
});

await check('A7b', 'Any other ERP page: the panel collapses to the slim tab with the last verdict', async () => {
  const pos = await page.run(() => { const e = Array.from(document.querySelectorAll('a,li,span,div')).find((x) => x.children.length === 0 && x.textContent.trim() === 'My DashBoard'); if (!e) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; });
  if (!pos) return { ok: false, why: 'could not find the "My DashBoard" menu item' };
  await page.click(pos.x, pos.y);        // a menu click: it only navigates
  const slim = await until(async () => { const r = await page.run(() => ({ hash: location.hash, hidden: document.getElementById('sv-panel').classList.contains('sv-panel-hidden'), slim: document.getElementById('sv-toggle').classList.contains('sv-slim'), text: document.getElementById('sv-toggle').textContent.trim() })); return !/subjectwise|scores/.test(r.hash) && r.hidden && r.slim && r.text.length > 3 && r; }, 6000, 250);
  await page.shot(path.join(EVID, 'mode-slim.png'));
  const bad = slim.v ? null : await page.run(() => ({ hash: location.hash, hidden: document.getElementById('sv-panel').classList.contains('sv-panel-hidden'), slim: document.getElementById('sv-toggle').classList.contains('sv-slim') }));
  // open it once to see that it shows only the one-line verdict
  let only = true;
  if (slim.v) { await page.run(() => document.getElementById('sv-toggle').click()); await sleep(600); const t = await panelText(); only = (await hdr()) === 'Nothing to read on this page' && !/IA marks|Recent changes|present of|below 75%/.test(t); await page.run(() => document.getElementById('sv-toggle').click()); }
  await goHash(SUBJECTWISE); await openPanel();
  return { ok: !!slim.v && only, why: slim.v ? (only ? '' : 'the open panel showed more than the verdict') : 'slim tab not shown: ' + JSON.stringify(bad) };
});

await check('A7c', 'CIA semester dropdown: the panel follows within 3 s', async () => {
  await page.run((h) => { location.hash = h; }, '#/assessment-angular/assessment/student/scores/overall'); await sleep(3500);
  const opts = await page.run(() => { const s = Array.from(document.querySelectorAll('select')).find((x) => !x.closest('app-subject-wise-attendance')); return s ? { cur: s.value, all: Array.from(s.options).map((o) => ({ v: o.value, t: o.textContent.trim() })) } : null; });
  if (!opts || opts.all.length < 2) return { ok: false, why: 'NOT TESTED: the semester dropdown has fewer than 2 options' };
  const other = opts.all.find((o) => o.v !== opts.cur);
  const t0 = Date.now();
  await page.run((v) => { const s = Array.from(document.querySelectorAll('select')).find((x) => !x.closest('app-subject-wise-attendance')); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, other.v);
  const follow = await until(async () => (await hdr()) === `CIA Overall · ${other.t}` && same(await ciaFromPage(), await ciaFromPanel()), 3000, 150);
  const realIn = (await ciaFromPage()).some((e) => e.att && e.att !== 'not published');
  const ms = Date.now() - t0;
  await page.run((v) => { const s = Array.from(document.querySelectorAll('select')).find((x) => !x.closest('app-subject-wise-attendance')); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, opts.cur); await sleep(2500);
  await goHash(SUBJECTWISE);
  return { ok: !!follow.v && realIn, note: `followed in ${ms} ms`, why: follow.v && realIn ? '' : !realIn ? 'nothing real to compare in the other semester' : `header="${await hdr()}" expected semester="${other.t}"` };
});
await check('A8', 'own account: never a "Different student detected" prompt; guard stored as a hash', async () => {
  const st = await getStore(); const g = st.svyasaGuard;
  const noPrompt = !panelTexts.some((t) => /Different student detected/.test(t));
  const hashed = !!g && /^[0-9a-f]{64}$/.test(g.hash || '');
  const nameLeak = JSON.stringify(st).toLowerCase().includes((await page.run(() => (document.querySelector('header .role-menu')?.textContent || '').replace(/\[.*\]/, '').trim().toLowerCase())) || '\u0000');
  const ok = noPrompt && hashed && !nameLeak;
  return { ok, why: ok ? '' : `noPrompt=${noPrompt} hashStored=${hashed} nameInStorage=${nameLeak}` };
});
// ── A10 toolbar, A11 header per mode, A12 design screenshots ─────────
const CIA_HASH = '#/assessment-angular/assessment/student/scores/overall', UNI_HASH = '#/assessment-angular/assessment/student/scores/universityexam';
const toUni = async () => { await goHash(UNI_HASH); await page.run(() => { const s = document.querySelectorAll('select')[0]; s.selectedIndex = s.options.length - 1; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(4000); };
const toSlim = async () => { const pos = await page.run(() => { const e = Array.from(document.querySelectorAll('a,li,span,div')).find((x) => x.children.length === 0 && x.textContent.trim() === 'My DashBoard'); if (!e) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }); if (!pos) return false; await page.click(pos.x, pos.y); await sleep(2500); return true; };
const firstCourse = async () => (await readPage()).sels[0].opts.filter((o) => o.v.toLowerCase() !== 'all')[0];
// each mode: how to get there, and what the context line must be (computed from the page's own selects, not from the panel)
const MODES = {
  all: { go: async () => { await goHash(SUBJECTWISE); await toAll(); await sleep(1500); }, want: async () => 'Attendance · All courses' },
  month: { go: async () => { await goHash(SUBJECTWISE); await toAll(); const m = (await readPage()).sels[1].opts.find((o) => !['all', 'overall', 'calendar'].includes(o.v.toLowerCase())); await setSel(1, m.v); await sleep(3500); MODES.month.t = m.t; }, want: async () => `Attendance · All courses · ${MODES.month.t}` },
  course: { go: async () => { await goHash(SUBJECTWISE); await toAll(); const o = await firstCourse(); await setSel(0, o.v); await until(async () => (await readPage()).sels[1]?.opts.some((x) => x.v.toLowerCase() === 'overall'), 4000, 100); await setSel(1, 'overall'); await sleep(3500); MODES.course.c = shortNames(o.v, o.t); }, want: async () => MODES.course.c, loose: true },
  calendar: { go: async () => { await goHash(SUBJECTWISE); await toAll(); await openCalendarFor(await firstCourse()); await sleep(3500); }, want: async () => 'calendar', loose: true },
  cia: { go: async () => { await goHash(CIA_HASH); await sleep(4000); }, want: async () => `CIA Overall · ${(await nonAttSelects())[0]?.text || ''}` },
  uni: { go: toUni, want: async () => 'University Exam · ' + (await nonAttSelects()).map((x) => x.text).filter(Boolean).join(' · ') },
  slim: { go: async () => { await goHash(SUBJECTWISE); await sleep(1500); if (!(await toSlim())) throw new Error('no My DashBoard menu item'); await page.run(() => { if (document.getElementById('sv-panel').classList.contains('sv-panel-hidden')) document.getElementById('sv-toggle').click(); }); await sleep(800); }, want: async () => 'Nothing to read on this page' },
};
const hdrOk = async (k) => { const h = await hdr(), w = await MODES[k].want(), L = h.toLowerCase(); const ok = MODES[k].loose ? (L.startsWith('attendance · ') && (k === 'calendar' ? L.endsWith(' · calendar') : (Array.isArray(w) ? w : [w]).some((x) => L.includes(x)) && L.endsWith('overall'))) : h === w; return { ok: ok && !/Reading:|Viewing:/.test(h) && h.length > 0, h, w }; };

await check('A10', 'toolbar: after a full read the badge text, colour and tooltip match the verdict computed from the page', async () => {
  await goHash(SUBJECTWISE); await toAll(); await sleep(2500);
  const pg = (await settlePage('subjects'))?.pg || { rows: [] };
  if (!pg.rows.length || !pg.rows.some((r) => r.taken > 0)) return { ok: false, why: 'page table is empty: nothing to compare the badge with' };
  // independent of badge.js: badge rules from BRAIN, integer arithmetic only
  const below = pg.rows.filter((r) => 100 * r.present < 75 * r.taken);
  const edge = pg.rows.filter((r) => 100 * r.present >= 75 * r.taken && 100 * r.present < 75 * (r.taken + 1));
  const skips = pg.rows.map((r) => Math.floor((100 * r.present - 75 * r.taken) / 75));
  const exp = below.length ? { text: String(below.length), color: [226, 75, 74], line1: new RegExp(`^${below.length} subjects? below 75%`) }
    : edge.length ? { text: '!', color: [229, 161, 42], line1: /^One miss away/ }
    : { text: '+' + Math.min(...skips), color: [29, 158, 117], line1: /^All subjects safe/ };
  const sw = (await br.targets()).find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${EXT}/`));
  if (!sw) return { ok: false, why: 'extension service worker target not found (asleep?); open the popup once and retry' };
  const w = await br.attach(sw.targetId); await w.send('Runtime.enable');
  const bd = await until(async () => { const r = await w.run(() => Promise.all([chrome.action.getBadgeText({}), chrome.action.getBadgeBackgroundColor({}), chrome.action.getTitle({})]).then(([text, color, title]) => ({ text, color: Array.from(color), title }))); return r.text === exp.text && r; }, 6000, 400);
  const got = bd.v || await w.run(() => Promise.all([chrome.action.getBadgeText({}), chrome.action.getBadgeBackgroundColor({}), chrome.action.getTitle({})]).then(([text, color, title]) => ({ text, color: Array.from(color), title })));
  const lines = got.title.split('\n');
  const textOk = got.text === exp.text, colorOk = same(got.color.slice(0, 3), exp.color), tipOk = exp.line1.test(lines[0] || '') && lines.length >= 2 && lines.length <= 4 && /^Updated /.test(lines[lines.length - 1]);
  // the panel verdict sentence must agree with the badge
  const verdict = /(\d+) of (\d+) subjects? below 75%/.exec(await panelText());
  const panelOk = !!verdict && +verdict[1] === below.length;
  // limits: CDP cannot capture the browser toolbar, so toolbar.png is the extension popup (what the toolbar button opens); the badge values are saved as toolbar.json
  const x = await br.open(`chrome-extension://${EXT}/popup.html`); await x.send('Page.enable'); await sleep(1500);
  try { await x.shot(path.join(EVID, 'toolbar.png')); } catch (_) {}
  const popupText = await x.run(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
  await br.send('Target.closeTarget', { targetId: x.targetId }).catch(() => {});
  fs.writeFileSync(path.join(EVID, 'toolbar.json'), JSON.stringify({ expected: exp, got, note: 'toolbar pixels are not capturable over CDP; toolbar.png is the popup page' }, null, 1));
  const popupOk = /below 75%|safe|miss|skip|need/i.test(popupText);
  return { ok: textOk && colorOk && tipOk && panelOk && popupOk, note: 'toolbar.png = popup page (browser toolbar not capturable over CDP)', why: `badgeText=${got.text} want=${exp.text} colour=${got.color.slice(0, 3)} want=${exp.color} tooltipLine1="${lines[0]}" tipShapeOk=${tipOk} panelVerdictAgrees=${panelOk} popupShowsVerdict=${popupOk}` };
});

await check('A11', 'header context line (#sv-reading) names the page in every mode, never "Reading:" or "Viewing:"', async () => {
  const bad = [];
  for (const k of Object.keys(MODES)) { await MODES[k].go(); await until(async () => (await hdrOk(k)).ok, 8000, 300); const r = await hdrOk(k); if (!r.ok) bad.push(`${k}: "${r.h}" expected "${r.w}"`); }
  await goHash(SUBJECTWISE); await toAll(); await openPanel();
  return { ok: bad.length === 0, why: bad.join(' | ') };
});

// ── A13 accessibility, every panel mode (dark): contrast, keyboard order, focus ring, 200% zoom reflow, targets >= 24 px ──
const a11yProbe = () => {
  const panel = document.getElementById('sv-panel'); if (!panel) return { err: 'no panel' };
  document.getAnimations().forEach((a) => { try { a.finish(); } catch (_) { /* infinite animations */ } });
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
  const bgOf = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e); let base = [18, 18, 20]; for (const e of chain.reverse()) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) base = over(c, base); } return base; };
  const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const low = [];
  const w = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const txt = n.textContent.trim(); if (!txt) continue;
    const el = n.parentElement, cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[hidden],.sv-sr,[aria-hidden="true"] .sv-dot')) continue;
    let op = 1; for (let e = el; e && e !== panel.parentElement; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const bg = bgOf(el), fg0 = rgba(cs.color), fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg);
    const size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const cr = ratio(fg, bg);
    if (cr < (big ? 3 : 4.5)) low.push(`${(el.className && String(el.className).split(' ')[0]) || el.tagName}:"${txt.slice(0, 24)}" ${cr.toFixed(2)}`);
  }
  const foc = Array.from(panel.querySelectorAll('button,a[href],input,select,summary,[tabindex]:not([tabindex="-1"])')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest('[hidden],[inert]'); });
  const small = foc.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).map((e) => `${e.id || e.className || e.tagName} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  return { low: [...new Set(low)].slice(0, 8), focusables: foc.length, small, overflowX: panel.scrollWidth - panel.clientWidth };
};
const tabWalk = async () => {
  const out = []; const key = async (type) => page.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await page.run(() => { document.activeElement?.blur?.(); const f = document.getElementById('sv-panel').querySelector('button,select,input,summary,a[href]'); f && f.focus(); });
  await key('keyDown'); await key('keyUp'); await sleep(60); await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 }); await sleep(60); // Tab then Shift+Tab: the first stop is reached by keyboard, as a real user would
  for (let i = 0; i < 40; i++) {
    const st = await page.run(() => { const a = document.activeElement, p = document.getElementById('sv-panel'); if (!a || !p.contains(a)) return { out: true }; const cs = getComputedStyle(a), r = a.getBoundingClientRect(); return { y: Math.round(r.top + p.scrollTop), id: a.id || a.className || a.tagName, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1.5 && cs.outlineColor !== 'rgba(0, 0, 0, 0)', blue: /\(5[0-9], 1[34]\d, 22\d\)|\(55, 138, 221\)/.test(cs.outlineColor) }; });
    if (st.out) break; out.push(st); await key('keyDown'); await key('keyUp'); await sleep(60);
  }
  return out;
};
await check('A15', 'Corrections banner: a stored snapshot one present class lower, then a real full read, shows "<CODE>: 1 past class changed to present (+x.x%)" in the banner and in Recent changes, x.x from an independent calculation; the real ledger is restored', async () => {
  const original = (await getStore()).svyasaLedger;
  if (!original || !original.snaps || !original.snaps.length) return { ok: false, why: 'no stored ledger to seed from' };
  let why = '';
  try {
    await toAll(); await sleep(800);
    const pg = (await settlePage('subjects'))?.pg || { rows: [] };
    const last = original.snaps[original.snaps.length - 1];
    const key = Object.keys(last.s).find((k) => last.s[k][1] > 0 && pg.rows.some((r) => r.taken === last.s[k][0] && r.present === last.s[k][1]));
    if (!key) return { ok: false, why: 'the last stored snapshot does not match the page, so there is no subject to correct' };
    const [t, p] = last.s[key];
    const seeded = JSON.parse(JSON.stringify(original));
    const prev = seeded.snaps[seeded.snaps.length - 1]; prev.s[key] = [t, p - 1]; prev.pr -= 1; prev.t -= 60000;
    await store.run((L) => new Promise((r) => chrome.storage.local.set({ svyasaLedger: L }, r)), seeded);
    await reloadFresh(); await toAll();
    const x = Math.trunc(1000 / t) / 10;                         // independent: (p/t - (p-1)/t) * 100, cut to one decimal
    const want = `${key}: 1 past class changed to present (+${x.toFixed(1)}%)`;
    const banner = await until(async () => { const b = await page.run(() => (document.querySelector('#sv-panel .sv-correct') || {}).textContent || ''); return b.includes(want) ? b : null; }, 12000, 300);
    await page.run(() => { const d = document.querySelector('#sv-panel .sv-changes'); if (d) d.open = true; });
    const recent = await page.run(() => (document.querySelector('#sv-panel .sv-changes') || {}).textContent || '');
    await page.shot(path.join(EVID, 'corrections.png'));
    const ok = !!banner.v && recent.includes(want);
    why = ok ? '' : `want="${want}" banner="${banner.v || await page.run(() => (document.querySelector('#sv-panel .sv-correct') || {}).textContent || '(none)')}" inRecentChanges=${recent.includes(want)}`;
    return { ok, note: want, why };
  } finally {
    await store.run((L) => new Promise((r) => chrome.storage.local.set({ svyasaLedger: L }, r)), original);   // put the real snapshots back
    await reloadFresh(); await toAll();
  }
});

await check('A14', 'All Courses: the overall line under the headline equals the page totals (truncated %), appears once, nothing duplicated at the bottom', async () => {
  await toAll(); await sleep(800);
  let pg = { rows: [] };
  for (let k = 0; k < 6 && !pg.rows.length; k++) { pg = (await settlePage('subjects'))?.pg || { rows: [] }; if (!pg.rows.length) await sleep(1500); }
  const T = sum(pg.rows, 'taken'), P = sum(pg.rows, 'present');
  const want = `Overall ${(Math.floor((1000 * P) / T) / 10).toFixed(1)}% \u00b7 ${P} of ${T} classes`;
  await until(async () => (await page.run(() => document.querySelectorAll('#sv-panel .sv-overall').length)) === 1, 4000, 200);
  const got = await page.run(() => {
    const p = document.getElementById('sv-panel'), o = p.querySelectorAll('.sv-overall'), h = p.querySelector('.sv-headline'), c = p.querySelector('.sv-counts');
    const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    const r = o[0] && o[0].getBoundingClientRect();
    return { n: o.length, text: o[0] && o[0].textContent.trim(), underHeadline: after(h, o[0]) && after(o[0], c), bottom: /Each subject counts on its own/.test(p.textContent), help: /Attend next = a new class you attend\. A teacher correcting a past absence adds more \(\+1\/taken\)\./.test(p.textContent), top: r && Math.round(r.top) };
  });
  await page.shot(path.join(EVID, 'overall.png'));
  const ok = T > 0 && got.n === 1 && got.text === want && got.underHeadline && !got.bottom;
  return { ok, note: `${want} (page ${P} of ${T})`, why: ok ? '' : `want="${want}" got="${got.text}" count=${got.n} underHeadline=${got.underHeadline} duplicateAtBottom=${got.bottom}` };
});

await check('A13', 'accessibility in every panel mode (dark): AA contrast, tab order top to bottom, visible focus ring on every stop, no horizontal scroll at 320 px wide (reflow), targets >= 24 px', async () => {
  const bad = []; const detail = [];
  await openPanel();
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  for (const k of Object.keys(MODES)) {
    await MODES[k].go(); await sleep(800);
    const a = await page.run(a11yProbe);
    if (a.err) { bad.push(`${k}: ${a.err}`); continue; }
    if (a.low.length) bad.push(`${k} contrast: ${a.low.join('; ')}`);
    if (a.small.length) bad.push(`${k} small targets: ${a.small.slice(0, 4).join('; ')}`);
    const walk = k === 'slim' ? [] : await tabWalk();
    const noRing = walk.filter((x) => !x.ring).map((x) => x.id);
    if (noRing.length) bad.push(`${k} no focus ring: ${[...new Set(noRing)].slice(0, 4).join(', ')}`);
    if (walk.some((x, i) => i && x.y < walk[i - 1].y - 2 && !/^sv-(toggle|refresh)/.test(String(x.id)))) bad.push(`${k} tab order jumps up`);
    // reflow: a 320 px viewport (what 400% zoom gives) must not make the panel scroll sideways
    await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    const o = await page.run(() => { const p = document.getElementById('sv-panel'); return p ? p.scrollWidth - p.clientWidth : 0; });
    await page.send('Emulation.clearDeviceMetricsOverride');
    await sleep(300);
    if (o > 0) bad.push(`${k} scrolls sideways by ${o}px at 320 px`);
    detail.push(`${k}:${a.focusables}f/${walk.length}tab`);
  }
  return { ok: bad.length === 0, note: detail.join(' '), why: bad.join(' | ') };
});

await check('A12', 'design screenshots: design-<mode>-dark.png for all, month, course, calendar, cia, uni, slim (dark only); cia-coa.png shows 22.0/30, 18.0/30, 13.33', async () => {
  const bad = [];
  await page.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }).catch(() => {});
  for (const k of Object.keys(MODES)) {
    await MODES[k].go();
    for (const th of ['dark']) {
      await page.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: th }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
      await sleep(600);
      const bg = await page.run(() => { const p = document.getElementById('sv-panel'); return p ? getComputedStyle(p).backgroundColor : ''; });
      const lum = (bg.match(/\d+/g) || []).slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
      if (!bg || (th === 'dark' ? lum > 100 : lum < 150)) bad.push(`${k}/${th}: panel background ${bg || 'missing'} does not look ${th}`);
      await page.shot(path.join(EVID, `design-${k}-${th}.png`));
    }
  }
  await page.send('Emulation.setEmulatedMedia', { media: '', features: [] });
  await goHash(CIA_HASH); await sleep(4000); await openPanel(); await sleep(500);
  const t = await panelText();
  const missing = ['22.0', '18.0', '13.33'].filter((v) => !t.includes(v)), slash = /22\.0\s*(\/|of)\s*30/.test(t) && /18\.0\s*(\/|of)\s*30/.test(t);
  if (missing.length || !slash) bad.push(`cia-coa: panel lacks ${missing.join(', ') || '22.0/30 and 18.0/30 wording'}`);
  await page.shot(path.join(EVID, 'cia-coa.png'));
  return { ok: bad.length === 0, why: bad.slice(0, 5).join(' | ') };
});

await check('A9', 'no console errors from the extension during the run', async () => ({ ok: errors.length === 0, why: errors.slice(0, 4).join(' || ') }));

fs.writeFileSync(path.join(EVID, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.filter((r) => r.status !== 'PASS');
console.log(`\n${results.length - bad.length}/${results.length} PASS` + (bad.length ? `; FAIL: ${bad.map((r) => r.id).join(', ')}` : ''));
await br.send('Target.closeTarget', { targetId: store.targetId }).catch(() => {});
br.close(); process.exit(bad.length ? 1 : 0);
