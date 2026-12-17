// Run: node tests/clear.test.js   (fake chrome.storage and fake timers; synthetic data only)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const k = vm.runInNewContext(read('shared.js') + '\n({ svClearData, SV_CLEAR_NOTE_SHORT, svVersion, SV_DATA_KEYS, SV_EMPTY, SV_CLEAR_NOTE, svBindClear, svClearGate })');

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

// fake chrome.storage.local with onChanged
function fakeStorage(init) {
  const data = { ...init }, listeners = [];
  return {
    data,
    onChanged: { addListener: (f) => listeners.push(f) },
    set(obj) { const ch = {}; for (const key in obj) { ch[key] = { oldValue: data[key], newValue: obj[key] }; data[key] = obj[key]; } listeners.forEach((f) => f(ch, 'local')); },
    remove(keys) { const ch = {}; for (const key of keys) if (key in data) { ch[key] = { oldValue: data[key] }; delete data[key]; } listeners.forEach((f) => f(ch, 'local')); },
  };
}
// fake button + fake timers
function fakeBtn() { const h = []; return { textContent: '', addEventListener: (_, f) => h.push(f), click: () => h.forEach((f) => f()) }; }
function fakeTimers() {
  let now = 0, id = 0, q = [];
  return {
    setT: (f, ms) => { q.push({ id: ++id, at: now + ms, f }); return id; },
    clearT: (i) => { q = q.filter((x) => x.id !== i); },
    advance(ms) { now += ms; const due = q.filter((x) => x.at <= now); q = q.filter((x) => x.at > now); due.forEach((x) => x.f()); },
  };
}
const SAMPLE = { subjects: [{ name: 'AA', code: 'AA', present: 5, total: 8 }], source: 'dom', scrapedAt: 1 };

t('keys: SV_DATA_KEYS covers every svyasa* storage key used by the extension code', () => {
  const used = new Set();
  for (const f of ['content.js', 'popup.js', 'background.js']) for (const m of read(f).matchAll(/['"](svyasa\w+)['"]|\b(svyasa\w+)\s*:/g)) used.add(m[1] || m[2]);
  // svyasaSettings is the student's preference (Auto-read calendar days), not saved student data: Clear leaves it alone on purpose
  for (const key of used) if (key !== 'svyasaSettings' && !k.SV_DATA_KEYS.includes(key)) throw new Error('not cleared: ' + key);
  if (k.SV_DATA_KEYS.includes('svyasaSettings')) throw new Error('the preference must survive Clear');
  if (!used.has('svyasaAttendance') || !used.has('svyasaView')) throw new Error('scan found nothing');
});
t('popup.js wires the button to svBindClear + svClearData', () => {
  const p = read('popup.js');
  if (!/svBindClear\(document\.getElementById\('clear-data'\), svClearData\)/.test(p)) throw new Error('not wired');
  if (/confirm\(/.test(p + read('content.js'))) throw new Error('window.confirm used');
});

t('two-step: first click only arms the button', () => {
  const b = fakeBtn(), tm = fakeTimers(); let n = 0;
  k.svBindClear(b, () => n++, tm);
  eq(b.textContent, 'Clear saved data');
  b.click(); eq(b.textContent, 'Click again to confirm'); eq(n, 0);
});
t('two-step: second click within 5 s clears and resets the label', () => {
  const b = fakeBtn(), tm = fakeTimers(); let n = 0;
  k.svBindClear(b, () => n++, tm);
  b.click(); tm.advance(4900); b.click();
  eq(n, 1); eq(b.textContent, 'Clear saved data');
  tm.advance(10000); eq(n, 1); // no stray timer
});
t('two-step: reverts after 5 s and a later click only re-arms', () => {
  const b = fakeBtn(), tm = fakeTimers(); let n = 0;
  k.svBindClear(b, () => n++, tm);
  b.click(); tm.advance(4999); eq(b.textContent, 'Click again to confirm');
  tm.advance(1); eq(b.textContent, 'Clear saved data');
  b.click(); eq(n, 0); eq(b.textContent, 'Click again to confirm');
});

t('clear removes both keys and nothing else', () => {
  const st = fakeStorage({ svyasaAttendance: SAMPLE, svyasaView: { filtered: false }, other: 1 });
  st.remove(k.SV_DATA_KEYS);
  eq(Object.keys(st.data), ['other']);
});
t('empty state text is the specified one', () => {
  eq(k.SV_EMPTY.title, 'No saved data');
  eq(k.SV_EMPTY.hint, 'Open your attendance page to read it again.');
});
t('clear note says it is manual and that the extension cannot tell who logs in', () => {
  for (const s of ['on this browser', 'does not change anything on the portal', 'log out of the portal and clear saved data', 'manual step', 'cannot tell when a different student logs in']) {
    if (!k.SV_CLEAR_NOTE.includes(s)) throw new Error('missing: ' + s);
  }
});

// content-script behaviour, modelled with the same gate content.js uses
function page(st) {
  const gate = k.svClearGate(); let mem = null;
  st.onChanged.addListener((ch) => { if (gate.onChange(ch)) mem = null; });
  return {
    get mem() { return mem; },
    scan(explicit) { if (explicit) gate.release(); if (gate.isBlocked()) return false; mem = SAMPLE; st.set({ svyasaAttendance: SAMPLE }); return true; },
    gate,
  };
}
t('page drops its in-memory data when saved data is cleared', () => {
  const st = fakeStorage({}); const p = page(st);
  p.scan(); eq(!!p.mem, true);
  st.remove(k.SV_DATA_KEYS); eq(p.mem, null); eq(p.gate.isBlocked(), true);
});
t('page does NOT re-save after a clear (timer/hashchange scans are blocked)', () => {
  const st = fakeStorage({}); const p = page(st);
  p.scan(); st.remove(k.SV_DATA_KEYS);
  eq(p.scan(), false); eq(p.scan(), false);
  eq('svyasaAttendance' in st.data, false); eq(p.mem, null);
});
t('an explicit Refresh saves again', () => {
  const st = fakeStorage({}); const p = page(st);
  p.scan(); st.remove(k.SV_DATA_KEYS);
  eq(p.scan(true), true); eq(!!st.data.svyasaAttendance, true); eq(p.gate.isBlocked(), false);
});
t('a new page load starts unblocked', () => {
  const st = fakeStorage({ svyasaAttendance: SAMPLE }); const p1 = page(st);
  p1.scan(); st.remove(k.SV_DATA_KEYS);
  const p2 = page(st); eq(p2.scan(), true); eq(!!st.data.svyasaAttendance, true);
});
t('the page saving its own data does not trip the gate', () => {
  const st = fakeStorage({}); const p = page(st);
  p.scan(); p.scan(); eq(p.gate.isBlocked(), false);
});
t('content.js uses the gate in commit, reportView, scanNow and pagehide, and clears memory on change', () => {
  const c = read('content.js');
  for (const s of ['if (writesAllowed()) { safeStorageSet({ svyasaAttendance', 'if (clearGate.isBlocked()) return;', 'scanNow(explicit = false)', 'scanNow(true)', '!clearGate.isBlocked() && safeStorageSet', 'attendanceData = null;', 'pendingData = null;']) {
    if (!c.includes(s)) throw new Error('missing in content.js: ' + s);
  }
});

t('svVersion reads the manifest version, and is empty if chrome is unavailable', () => {
  eq(k.svVersion(), '');
  const k2 = vm.runInNewContext(read('shared.js') + '\n({ svVersion })', { chrome: { runtime: { getManifest: () => ({ version: '9.8.7' }) } } });
  eq(k2.svVersion(), 'v9.8.7');
});
t('no hard-coded version string is left in the UI files', () => {
  for (const f of ['content.js', 'popup.html', 'popup.js']) if (/v1\.1(?!\.\d)\b|v1\.1\.\d/.test(read(f))) throw new Error('hard-coded version in ' + f);
});

// ── panel control ──
// shared.js loaded with a fake chrome so svClearData / svBindClear run for real
function panelEnv(st) {
  const ctx = vm.runInNewContext(read('shared.js') + '\n({ svClearData, svBindClear, svClearGate, SV_CLEAR_NOTE_SHORT })', { chrome: { storage: { local: st } } });
  const btn = fakeBtn(), tm = fakeTimers();
  ctx.svBindClear(btn, ctx.svClearData, tm);
  return { ctx, btn, tm };
}
t('svClearData removes exactly the extension keys (shared by popup and panel)', () => {
  const st = fakeStorage({ svyasaAttendance: SAMPLE, svyasaView: {}, other: 1 });
  panelEnv(st).ctx.svClearData();
  eq(Object.keys(st.data), ['other']);
});
t('panel: first click arms, reverts after 5 s, nothing cleared', () => {
  const st = fakeStorage({ svyasaAttendance: SAMPLE }); const { btn, tm } = panelEnv(st);
  btn.click(); eq(btn.textContent, 'Click again to confirm');
  tm.advance(5000); eq(btn.textContent, 'Clear saved data'); eq(!!st.data.svyasaAttendance, true);
});
t('panel: two clicks within 5 s clear the data; the page goes empty and does not re-save', () => {
  const st = fakeStorage({}); const p = page(st); p.scan();
  const { btn, tm } = panelEnv(st);
  btn.click(); tm.advance(1000); btn.click();
  eq('svyasaAttendance' in st.data, false); eq(p.mem, null); eq(p.gate.isBlocked(), true);
  eq(p.scan(), false); eq('svyasaAttendance' in st.data, false);
});
t('panel: an explicit Refresh (or reload) saves again after a panel clear', () => {
  const st = fakeStorage({}); const p = page(st); p.scan();
  const { btn } = panelEnv(st); btn.click(); btn.click();
  eq(p.scan(true), true); eq(!!st.data.svyasaAttendance, true);
  const st2 = fakeStorage({}); const q = page(st2); q.scan(); const e2 = panelEnv(st2); e2.btn.click(); e2.btn.click();
  eq(page(st2).scan(), true); // a reload is a new page object
});
t('content.js: the footer has the control and the short note; the empty state offers "Read this page again"', () => {
  const c = read('content.js');
  for (const s of ['id="sv-clear"', 'SV_CLEAR_NOTE_SHORT', "svBindClear(clearBtn, svClearData)", 'Read this page again', 'SV_EMPTY.title', 'SV_EMPTY.hint']) if (!c.includes(s)) throw new Error('missing in content.js: ' + s);
});
t('short panel note is the specified wording', () => {
  eq(panelEnv(fakeStorage({})).ctx.SV_CLEAR_NOTE_SHORT, "Clears this extension's saved data on this browser only. If you share this computer, log out and clear it when done.");
});

t('clear gate trips when only scores or the ledger were saved (no attendance record)', () => {
  const g = k.svClearGate();
  eq(g.onChange({ svyasaScores: { oldValue: { a: 1 } } }), true); eq(g.isBlocked(), true); g.release();
  eq(g.onChange({ svyasaLedger: { oldValue: { v: 1 }, newValue: { v: 1 } } }), false); eq(g.isBlocked(), false);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
