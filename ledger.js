// ledger.js — Attendance Book (v1.2): snapshots of each full read, diffs, banners, the passive per-date record and the
// "different student" guard. Loaded after shared.js and detect-view.js. Pure logic first; the small storage helpers at the end.
// Labels: per-date records are "seen on portal" (exact); anything derived from snapshots is "inferred".

const SV_LEDGER_KEY = 'svyasaLedger';
const SV_GUARD_KEY = 'svyasaGuard';
const SV_LEDGER_CAP = 3000000; // bytes of JSON
const SV_NDAY_BANNER = 3;      // working days without a change before the "N working days" banner

const svLedgerEmpty = () => ({ v: 1, snaps: [], days: {}, seen: 0 });
/** Anything that is not a well-formed ledger becomes an empty one (never trust stored data blindly). */
/** Keep only well-formed days: date key, 1 to 12 classes, a P/A string whose length equals the count. */
function svSaneDays(days) {
  const out = {};
  for (const [course, m] of Object.entries(days)) {
    if (!m || typeof m !== 'object') continue;
    const o = {};
    for (const [k, v] of Object.entries(m)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || !Number.isInteger(v.n) || v.n < 1 || v.n > 12) continue;
      o[k] = typeof v.s === 'string' && /^[PA]+$/.test(v.s) && v.s.length === v.n ? { n: v.n, s: v.s } : { n: v.n };
    }
    if (Object.keys(o).length) out[course] = o;
  }
  return out;
}
function svLedgerSane(x) {
  if (!x || x.v !== 1 || !Array.isArray(x.snaps) || typeof x.days !== 'object' || x.days === null) return svLedgerEmpty();
  return { v: 1, snaps: x.snaps.filter((s) => s && Number.isFinite(s.t) && Number.isFinite(s.tk) && Number.isFinite(s.pr) && s.s && typeof s.s === 'object'), days: svSaneDays(x.days), seen: Number.isFinite(x.seen) ? x.seen : 0 };
}

// ── Snapshots and diffs ────────────────────────────────────────────
function svMakeSnap(subjects, cards, now) {
  const s = {};
  let tk = 0, pr = 0;
  for (const x of subjects) { s[x.code || x.name] = [x.total, x.present]; tk += x.total; pr += x.present; }
  return { t: now, tk, pr, na: cards && Number.isFinite(cards.notApplicable) ? cards.notApplicable : null, s };
}
const svSnapSame = (a, b) => a.tk === b.tk && a.pr === b.pr && (a.na === null || b.na === null || a.na === b.na) && JSON.stringify(a.s) === JSON.stringify(b.s);

/** Ordered decision table over (new held classes, new present, change in Not Applicable). First match wins. */
function svClassify(dT, dP, dNA = 0) {
  if (dT < 0 || dP < 0) return 'decrease';
  if (dNA !== 0) return 'not-applicable';
  if (dT === 0 && dP === 0) return 'unchanged';
  if (dT === 0) return 'present-only';
  if (dP === dT) return 'all-present';
  if (dP === 0) return 'all-absent';
  return 'mixed';
}

function svDiff(prev, next) {
  const dT = next.tk - prev.tk, dP = next.pr - prev.pr;
  const dNA = prev.na !== null && next.na !== null ? next.na - prev.na : 0;
  const subs = [];
  for (const k of new Set([...Object.keys(prev.s), ...Object.keys(next.s)])) {
    const p = prev.s[k] || [0, 0], n = next.s[k] || [0, 0];
    const dt = n[0] - p[0], dp = n[1] - p[1];
    if (dt || dp) subs.push({ k, dT: dt, dP: dp, rule: svClassify(dt, dp), was: p, now: n });
  }
  return { t: next.t, from: prev.t, dT, dP, dNA, rule: svClassify(dT, dP, dNA), before: svPctDown(prev.pr, prev.tk), after: svPctDown(next.pr, next.tk), subs };
}

const svCount = (n, w) => `${n} ${w}${n === 1 ? '' : 'es'}`;
/** One plain sentence: what changed and, when it matters, why the percentage did not move. Facts only. */
function svWhy(d) {
  const same = d.before === d.after ? ` The percentage did not change at one decimal (${d.after}).` : '';
  switch (d.rule) {
    case 'decrease': return 'The numbers went down. The portal may have corrected earlier attendance.';
    case 'not-applicable': return `Classes marked Not Applicable changed by ${d.dNA > 0 ? '+' : ''}${d.dNA}. The portal does not say how these count.`;
    case 'unchanged': return 'No change.';
    case 'present-only': return `Present rose by ${d.dP} with no new classes held (a correction).${same}`;
    case 'all-present': return `${svCount(d.dT, 'new class')} held, all attended.${same}`;
    case 'all-absent': return `${svCount(d.dT, 'new class')} held, none attended.${same}`;
    default: return d.dP > d.dT ? `${svCount(d.dT, 'new class')} held; present rose by ${d.dP}, more than the new classes (a past correction too).${same}` : `${svCount(d.dT, 'new class')} held, ${d.dP} attended.${same}`;
  }
}

/** Percentage-point change of one subject, exact integer maths, cut toward zero at one decimal: 43/59 -> 44/59 is +1.6 (not +1.7). -> "+1.6%" / "\u22121.6%" / "0.0%". */
function svDeltaPct(was, now) {
  if (!(was[0] > 0) || !(now[0] > 0)) return '';
  const t = Math.trunc((1000 * (now[1] * was[0] - was[1] * now[0])) / (was[0] * now[0]));
  return `${t > 0 ? '+' : t < 0 ? '\u2212' : ''}${(Math.abs(t) / 10).toFixed(1)}%`;
}

/** One line per subject whose past numbers were corrected: held classes unchanged and present up or down, or held classes down. Uses the decision table (svClassify). */
function svCorrections(diff) {
  const out = [];
  for (const x of diff ? diff.subs : []) {
    const pct = svDeltaPct(x.was, x.now), tail = pct ? ` (${pct})` : '';
    if (x.rule === 'present-only') out.push(`${x.k}: ${x.dP} past ${x.dP === 1 ? 'class' : 'classes'} changed to present${tail}`);
    else if (x.rule === 'decrease' && x.dT === 0) out.push(`${x.k}: ${-x.dP} past ${x.dP === -1 ? 'class' : 'classes'} changed to absent${tail}`);
    else if (x.rule === 'decrease' && x.dT < 0) out.push(`${x.k}: ${-x.dT} ${x.dT === -1 ? 'class' : 'classes'} removed or marked Not Applicable${tail}`);
  }
  return out;
}

/** The corrections of the latest read, shown until the next full read: only while the ledger's last read is the one that made the latest snapshot. */
function svLatestCorrections(ledger) {
  const n = ledger && ledger.snaps.length;
  if (!n || n < 2 || ledger.seen !== ledger.snaps[n - 1].t) return [];
  return svCorrections(svDiff(ledger.snaps[n - 2], ledger.snaps[n - 1]));
}

/** Newest first, consecutive snapshots only, unchanged pairs left out. Inferred from snapshots. */
function svRecentChanges(ledger, limit = 8) {
  const out = [];
  for (let i = ledger.snaps.length - 1; i > 0 && out.length < limit; i--) {
    const d = svDiff(ledger.snaps[i - 1], ledger.snaps[i]);
    if (d.rule !== 'unchanged') out.push({ ...d, why: svWhy(d), fixes: svCorrections(d) });
  }
  return out;
}

/** Add this read to the ledger. -> {added, diff} (diff = against the previous snapshot, null for the first). */
function svRecordSnapshot(ledger, snap) {
  const last = ledger.snaps[ledger.snaps.length - 1];
  ledger.seen = snap.t;
  if (last && svSnapSame(last, snap)) return { added: false, diff: null };
  ledger.snaps.push(snap);
  return { added: true, diff: last ? svDiff(last, snap) : null };
}

// ── Working days and banners ───────────────────────────────────────
/** Mon to Fri days after the date of `from`, up to and including the date of `to` (local time). */
function svWorkingDays(from, to) {
  const a = new Date(from); a.setHours(0, 0, 0, 0);
  const b = new Date(to); b.setHours(0, 0, 0, 0);
  let n = 0;
  for (const d = new Date(a); ; ) {
    d.setDate(d.getDate() + 1);
    if (d > b) break;
    if (d.getDay() !== 0 && d.getDay() !== 6) n++;
  }
  return n;
}

/** The single most important banner, or null. Priority: stale, Not Applicable, unchanged, N working days. */
function svBanner({ scrapedAt, ledger, visit, now = Date.now() }) {
  if (Number.isFinite(scrapedAt) && now - scrapedAt >= SV_STALE_MS) return { kind: 'stale', text: `These numbers were read at ${svWhen(scrapedAt)} and may be out of date. Press Refresh.` };
  if (visit && visit.added && visit.diff && visit.diff.dNA > 0) return { kind: 'not-applicable', text: `${svCount(visit.diff.dNA, 'class')} marked Not Applicable since your last visit. The portal does not say how these count.` };
  if (visit && visit.added === false) {
    const last = ledger.snaps[ledger.snaps.length - 1];
    const wd = last ? svWorkingDays(last.t, now) : 0;
    if (wd >= SV_NDAY_BANNER) return { kind: 'nday', text: `No change for ${wd} working days. Faculty may not have marked attendance, or no class was held.` };
    return { kind: 'unchanged', text: 'No change since your last visit.' };
  }
  return null;
}

// ── Passive per-date record ("seen on portal") ─────────────────────
const svPad = (n) => String(n).padStart(2, '0');
/** Replace what we hold for this course and month with what is on screen. Keeps a day's Present/Absent list when the badge count still matches. */
function svMergeDays(ledger, course, cal) {
  if (!course || !cal) return false;
  const before = JSON.stringify(ledger.days[course] || {});
  const old = ledger.days[course] || {};
  const prefix = `${cal.year}-${svPad(cal.month)}-`;
  const next = {};
  for (const k of Object.keys(old)) if (!k.startsWith(prefix)) next[k] = old[k];
  for (const d of cal.days) {
    const key = prefix + svPad(d.d);
    const prev = old[key];
    const rec = { n: d.n };
    if (d.s) rec.s = d.s; else if (prev && prev.s && prev.n === d.n) rec.s = prev.s;
    next[key] = rec;
  }
  if (Object.keys(next).length) ledger.days[course] = next; else delete ledger.days[course];
  return JSON.stringify(ledger.days[course] || {}) !== before;
}

/** Keep the ledger under `cap` bytes: thin the oldest half of the snapshots (first one kept), then drop the oldest dates. */
function svThin(ledger, cap = SV_LEDGER_CAP) {
  const size = () => JSON.stringify(ledger).length;
  while (size() > cap && ledger.snaps.length > 2) {
    const half = Math.max(2, Math.floor(ledger.snaps.length / 2));
    ledger.snaps = ledger.snaps.filter((_, i) => i === 0 || i >= half || i % 2 === 0);
    if (ledger.snaps.length === 2) break;
  }
  while (size() > cap) {
    const all = Object.entries(ledger.days).flatMap(([c, ds]) => Object.keys(ds).map((d) => [d, c]));
    if (!all.length) break;
    all.sort();
    delete ledger.days[all[0][1]][all[0][0]];
    if (!Object.keys(ledger.days[all[0][1]]).length) delete ledger.days[all[0][1]];
  }
  return ledger;
}

// ── "Different student" guard ──────────────────────────────────────
// A salted one-way hash of the top-bar display name, used ONLY to notice that another student logged in on this browser.
// The name itself is never stored. The USN is never read.
const svReadDisplayName = (doc) => String(doc.querySelector('header .role-menu')?.textContent || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();

async function svHashName(name, salt) {
  const norm = String(name).replace(/\s+/g, ' ').trim().toLowerCase();
  if (!norm) return '';
  const buf = new TextEncoder().encode(`${salt}|${norm}`);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (b) => b.toString(16).padStart(2, '0')).join('');
}
function svNewSalt() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); }

/** -> {state: 'noname'|'new'|'same'|'different', record}. `stored` is {salt, hash} or undefined. */
async function svGuardCheck(stored, name) {
  if (!String(name).trim()) return { state: 'noname', record: stored || null };
  if (!stored || !stored.salt || !stored.hash) {
    const salt = svNewSalt();
    return { state: 'new', record: { salt, hash: await svHashName(name, salt) } };
  }
  return { state: (await svHashName(name, stored.salt)) === stored.hash ? 'same' : 'different', record: stored };
}

// ── Storage (callback API wrapped once; the lock keeps two tabs from overwriting each other) ──
function svLedgerUpdate(mutator, blocked) {
  const run = () => new Promise((resolve) => {
    chrome.storage.local.get(SV_LEDGER_KEY, (r) => {
      const ledger = svLedgerSane(r && r[SV_LEDGER_KEY]);
      if (blocked && blocked()) { resolve({ ledger, result: null }); return; } // the student just cleared the data: write nothing back
      const result = mutator(ledger);
      svThin(ledger);
      chrome.storage.local.set({ [SV_LEDGER_KEY]: ledger }, () => { void chrome.runtime?.lastError; resolve({ ledger, result }); });
    });
  });
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('svyasa-ledger', run) : run();
}

// ── Panel markup (strings only; page text is escaped) ──────────────
function svChangesHTML(ledger, limit = 5) {
  const list = svRecentChanges(ledger, limit);
  if (!list.length) return '';
  const sign = (n) => (n >= 0 ? '+' : '') + n;
  const items = list.map((c) => `<li><div class="sv-chg-when">${svEsc(svWhen(c.t))} · ${svEsc(c.before === c.after ? c.after : `${c.before} → ${c.after}`)}</div>
    <div>${svEsc(c.why)}</div>${c.fixes.length ? `<div class="sv-chg-subs">${c.fixes.map(svEsc).join(' · ')}</div>` : ''}${c.subs.length ? `<div class="sv-chg-subs">${c.subs.map((x) => svEsc(`${x.k} ${sign(x.dT)} held, ${sign(x.dP)} present`)).join(' · ')}</div>` : ''}</li>`).join('');
  return `<details class="sv-changes"><summary>Recent changes <span class="sv-tag">inferred from your visits</span></summary><ol>${items}</ol></details>`;
}
