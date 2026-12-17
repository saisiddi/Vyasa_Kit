// shared.js — logic + markup shared by content script, popup and service worker.
// No DOM access at load time, so it is safe in all three contexts.

// Must match the college's actual rule. 'per-subject': every subject needs MIN_PERCENT.
// 'overall': only the aggregate does.
// Confirmed 2026-12-15 by the student (per subject, 75%). Not read from official text, so
// re-check if the college changes its policy. The My Attendance page is the official source;
// other figures (CIA Overall, dashboard widget) are secondary and never feed the verdict.
const ATTENDANCE_RULE = 'per-subject'; // or 'overall'
const MIN_PERCENT = 75;

const SV_STATUS = {
  safe:   { label: 'Safe',     icon: 'check' },
  edge:   { label: 'Close',    icon: 'minus' },
  warn:   { label: 'Low',      icon: 'triangle' },
  danger: { label: 'Critical', icon: 'alert' },
};

// One consistent stroke icon set (24px grid, 1.75 stroke).
const SV_ICONS = {
  check:    'M4 12.5l5 5L20 6.5',
  minus:    'M5 12h14',
  triangle: 'M12 4.5l9 15.5H3zM12 10.5v4M12 17.5v.01',
  alert:    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5v5M12 16v.01',
  refresh:  'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  left:     'M15 6l-6 6 6 6',
  right:    'M9 6l6 6-6 6',
  down:     'M6 9l6 6 6-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  chart:    'M5 20V11M12 20V4M19 20v-6',
  plus:     'M12 5v14M5 12h14',
};

function svIcon(name, size = 16) {
  return `<svg class="sv-i" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${SV_ICONS[name]}"/></svg>`;
}

/** The Vyasa Kit mark, inline. Same drawing as assets/logo.svg (the source for the PNG icons); decorative, so aria-hidden. */
function svLogo(size = 28) {
  return `<svg class="sv-logo" viewBox="0 0 128 128" width="${size}" height="${size}" aria-hidden="true" focusable="false"><rect width="128" height="128" rx="28" fill="#17171a"/><circle cx="64" cy="64" r="36" fill="none" stroke="#3a3a42" stroke-width="10"/><circle cx="64" cy="64" r="36" fill="none" stroke="#1D9E75" stroke-width="10" stroke-linecap="round" stroke-dasharray="169.65 226.19" transform="rotate(-90 64 64)"/><path d="M50 65l10 10 19-22" fill="none" stroke="#f1f1f4" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function svEsc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/**
 * Validate + normalise subjects from any source (DOM, API, storage).
 * Counts are whole classes, so they are rounded; present is clamped to total.
 */
function svSanitize(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((s) => {
      if (!s || typeof s !== 'object') return null;
      const name = String(s.name || s.code || '').trim();
      const code = String(s.code || '').trim();
      const total = Math.round(Number(s.total));
      const present = Math.round(Number(s.present));
      if (!name || !Number.isFinite(present) || !Number.isFinite(total) || total <= 0 || present < 0) return null;
      const w = Math.round(Number(s.weight)); // classes one period counts for (lab / double period), only if the data says so
      return { name, code, present: Math.min(present, total), total, ...(w >= 2 && w <= 4 ? { weight: w } : {}) };
    })
    .filter(Boolean);
}

/**
 * Integer maths (no float drift), M = MIN_PERCENT:
 *   meets:         100p >= M t
 *   skip b more:   100p/(t+b) >= M  ->  b <= floor(100p/M) - t      (rounded DOWN)
 *   attend a more: (p+a)/(t+a) >= M/100 -> a >= ceil((M t - 100p)/(100-M))  (rounded UP)
 */
function svStats(present, total) {
  if (!(total > 0)) return { pct: 0, canBunk: 0, needToAttend: 0, status: 'safe', margin: 0 };
  const M = MIN_PERCENT;
  const meets = 100 * present >= M * total;
  const raw = Math.floor((1000 * present) / total) / 10; // truncated like every other percentage shown
  const canBunk = meets ? Math.floor((100 * present) / M) - total : 0;
  const needToAttend = meets ? 0 : Math.ceil((M * total - 100 * present) / (100 - M));
  return {
    // Never display the minimum while the student is actually below it.
    pct: meets ? raw : Math.min(M - 0.1, raw),
    canBunk,
    needToAttend,
    margin: canBunk > 0 ? canBunk : -needToAttend, // +n = can skip, −n = must attend
    status: meets ? (100 * present >= (M + 10) * total ? 'safe' : 'edge') : 100 * present >= (M - 10) * total ? 'warn' : 'danger',
  };
}

/** What ONE more class does to this subject's percentage (percentage points). Fewer total classes = bigger swing. */
function svImpact(present, total) {
  if (!(total > 0)) return { attend: 0, miss: 0 };
  const now = present / total;
  const r = (x) => Math.round(x * 1000) / 10; // one decimal, in points
  return { attend: r((present + 1) / (total + 1) - now), miss: r(present / (total + 1) - now) };
}
/**
 * Effect of the next period on one subject. w = classes the period counts for (1 unless the data says otherwise).
 * Percentages are cut (never rounded up) to one decimal, as everywhere else in the panel. The delta is the
 * difference of those SHOWN numbers, in whole tenths, so current + delta = new always adds up on screen.
 * dropsBelow: meets the threshold now, but missing the next period would put it below (integers: 100a < M(t+w)).
 */
function svNext(a, t, w = 1) {
  if (!(t > 0)) return { none: true };
  const wt = w >= 1 ? Math.round(w) : 1;
  const tenths = (p, q) => Math.floor((p * 1000) / q); // truncated, in tenths of a percent
  const cur = tenths(a, t), up = tenths(a + wt, t + wt), down = tenths(a, t + wt);
  return {
    none: false, w: wt,
    attend: (up - cur) / 10, attendTo: up / 10,
    miss: (down - cur) / 10 + 0, missTo: down / 10, // + 0 turns -0 into 0
    dropsBelow: 100 * a >= MIN_PERCENT * t && 100 * a < MIN_PERCENT * (t + wt),
  };
}

const svPts = (n) => (Math.abs(n) < 0.05 ? '0%' : `${n > 0 ? '+' : '\u2212'}${Math.abs(n).toFixed(1)}%`);

function svAbbr(sub) {
  if (sub.code && sub.code.length <= 8) return sub.code;
  return (
    sub.name.split(/\s+/).filter((w) => w.length > 2).map((w) => w[0].toUpperCase()).join('').slice(0, 6) ||
    sub.name.slice(0, 4).toUpperCase()
  );
}

function svAgo(ts) {
  if (!ts) return '';
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

const svPlural = (n, one, many) => (n === 1 ? one : many);
const svSigned = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

// ── Threshold ruler: every subject on one 40–100 scale, MIN_PERCENT fixed ──────────
const RULER_MIN = 40;
const rulerPos = (pct) => ((Math.min(100, Math.max(RULER_MIN, pct)) - RULER_MIN) / (100 - RULER_MIN)) * 100;

function svRulerHTML(items) {
  const PIN = 28; // lane height in px
  const GAP = 22; // min distance between pins in the same lane, in % of ruler width
  const sorted = [...items].sort((a, b) => a.pos - b.pos);
  const lastInLane = [];
  sorted.forEach((it) => {
    let lane = lastInLane.findIndex((p) => it.pos - p >= GAP);
    if (lane === -1) lane = lastInLane.length;
    lastInLane[lane] = it.pos;
    it.lane = lane;
  });
  const H = lastInLane.length * PIN;
  const pins = sorted
    .map((it) => `
      <span class="sv-pin sv-s-${it.status}" data-l="${it.pos.toFixed(2)}" data-t="${it.lane * PIN}" data-h="${H - it.lane * PIN - 22}">
        <span class="sv-pin-tag">${svEsc(it.abbr)}</span><span class="sv-pin-stem"></span>
      </span>`)
    .join('');
  const names = ['Critical', 'Low', 'Close', 'Safe'];
  const p1 = rulerPos(MIN_PERCENT - 10), p2 = rulerPos(MIN_PERCENT), p3 = rulerPos(MIN_PERCENT + 10);
  return `
    <div class="sv-ruler" role="img" aria-label="Every subject on a 40 to 100 percent scale with the ${MIN_PERCENT} percent line marked">
      <div class="sv-pins" data-h="${H}">${pins}</div>
      <div class="sv-axis"><span class="sv-axis-mark"></span></div>
      <div class="sv-axis-names" aria-hidden="true" data-cols="${[p1, p2 - p1, p3 - p2, 100 - p3].map((x) => x.toFixed(2)).join(' ')}">${names.map((n) => `<span>${n}</span>`).join('')}</div>
      <div class="sv-axis-nums" aria-hidden="true"><span data-l="${rulerPos(MIN_PERCENT - 10).toFixed(2)}">${MIN_PERCENT - 10}</span><span data-l="${rulerPos(MIN_PERCENT).toFixed(2)}">${MIN_PERCENT}%</span><span data-l="${rulerPos(MIN_PERCENT + 10).toFixed(2)}">${MIN_PERCENT + 10}</span></div>
    </div>`;
}

// ── What-if planner ───────────────────────────────────────────────────────
function svWhatIfHTML(p, t, n) {
  const skip = svStats(p, t + n);
  const att = svStats(p + n, t + n);
  const cls = svPlural(n, 'class', 'classes');
  const skipNote = skip.needToAttend > 0 ? `attend ${skip.needToAttend} to recover` : skip.canBunk > 0 ? `${skip.canBunk} more to spare` : `right on ${MIN_PERCENT}%`;
  return `
    <div class="sv-res sv-s-${skip.status}">
      <span class="sv-res-act">Skip ${n} ${cls}</span>
      <span class="sv-res-pct">${skip.pct}%</span>
      <span class="sv-res-note">${svIcon(SV_STATUS[skip.status].icon, 14)}${SV_STATUS[skip.status].label} · ${skipNote}</span>
    </div>
    <div class="sv-res sv-s-${att.status}">
      <span class="sv-res-act">Attend ${n} ${cls}</span>
      <span class="sv-res-pct">${att.pct}%</span>
      <span class="sv-res-note">${svIcon(SV_STATUS[att.status].icon, 14)}${SV_STATUS[att.status].label}</span>
    </div>`;
}

function svRow(sub, i) {
  const st = svStats(sub.present, sub.total);
  const m = SV_STATUS[st.status];
  const name = svEsc(sub.name);
  const imp = svImpact(sub.present, sub.total);
  const cap = st.margin > 0 ? 'can skip' : st.margin < 0 ? 'must attend' : 'no spare';
  const id = `sv-plan-${i}`;
  return `
    <li class="sv-row sv-s-${st.status}" data-p="${sub.present}" data-t="${sub.total}" data-n="1" data-i="${i}" data-k="${svEsc(sub.code || sub.name)}">
      <button class="sv-row-btn" type="button" aria-expanded="false" aria-controls="${id}">
        <span class="sv-row-main">
          <span class="sv-row-title"><span class="sv-badge">${svEsc(svAbbr(sub))}</span><span class="sv-row-name">${name}</span></span>
          <span class="sv-row-meta">${sub.present} of ${sub.total} attended · <strong>${st.pct}%</strong> · ${svIcon(m.icon, 14)}${m.label}</span>
        </span>
        <span class="sv-margin" aria-label="${cap} ${Math.abs(st.margin)}">
          <span class="sv-margin-num">${svSigned(st.margin)}</span>
          <span class="sv-margin-cap">${cap}</span>
        </span>
        <span class="sv-chev">${svIcon('down', 16)}</span>
      </button>
      <div class="sv-impact" aria-label="Effect of one more class">
        <span class="sv-imp sv-imp-up">${svIcon('plus', 14)}Attend next <b>${svPts(imp.attend)}</b></span>
        <span class="sv-imp sv-imp-down">${svIcon('minus', 14)}Miss next <b>${svPts(imp.miss)}</b></span>
      </div>
      <div class="sv-bar-track" role="progressbar" aria-label="${name} attendance"
           aria-valuemin="0" aria-valuemax="100" aria-valuenow="${st.pct}">
        <div class="sv-bar-fill" data-w="${Math.min(100, st.pct)}"></div>
        <div class="sv-bar-target"></div>
      </div>
      <div class="sv-plan" id="${id}" hidden>
        <div class="sv-stepper" role="group" aria-label="Number of classes">
          <button class="sv-step" type="button" data-d="-1" aria-label="Fewer classes">${svIcon('minus', 16)}</button>
          <span class="sv-n" aria-live="polite"><b>1</b> ${svPlural(1, 'class', 'classes')}</span>
          <button class="sv-step" type="button" data-d="1" aria-label="More classes">${svIcon('plus', 16)}</button>
        </div>
        <div class="sv-results" aria-live="polite">${svWhatIfHTML(sub.present, sub.total, 1)}</div>
      </div>
    </li>`;
}

/**
 * Headline logic. Pure: returns plain data, svReportHTML renders it.
 *   kind: 'none' | 'attend' | 'skip' | 'edge'
 *   subject: abbreviation the headline names (per-subject mode), n: the number in the headline
 *   sub / warn: secondary line (plain text pieces; escaped at render time)
 */
function svVerdict(input, rule = ATTENDANCE_RULE) {
  const subs = svSanitize(input); // drops missing data and zero-class subjects
  if (subs.length === 0) return { kind: 'none', rule };
  const rows = subs.map((s) => ({ abbr: svAbbr(s), st: svStats(s.present, s.total) }));
  const o = svStats(subs.reduce((a, s) => a + s.present, 0), subs.reduce((a, s) => a + s.total, 0));
  const below = rows.filter((r) => r.st.needToAttend > 0).sort((a, b) => b.st.needToAttend - a.st.needToAttend);
  const tight = rows.reduce((a, b) => (b.st.canBunk < a.st.canBunk ? b : a)); // least buffer (all meeting)
  const overallLine =
    o.needToAttend > 0 ? `attend ${o.needToAttend} more to reach ${MIN_PERCENT}%`
    : o.canBunk > 0 ? `${o.canBunk} ${svPlural(o.canBunk, 'class', 'classes')} to spare across all subjects`
    : `exactly on ${MIN_PERCENT}%`;

  if (rule === 'overall') {
    const base = o.canBunk > 0
      ? { kind: 'skip', n: o.canBunk }
      : o.needToAttend > 0 ? { kind: 'attend', n: o.needToAttend } : { kind: 'edge', n: 0 };
    return {
      rule, ...base, overall: o, belowCount: below.length,
      warn: below[0] ? { subject: below[0].abbr, n: below[0].st.needToAttend } : null,
      tight: below[0] ? null : { subject: tight.abbr, n: tight.st.canBunk },
    };
  }
  // per-subject: the worst subject decides
  const common = { rule, overall: o, overallLine, belowCount: below.length };
  if (below.length) return { ...common, kind: 'attend', subject: below[0].abbr, n: below[0].st.needToAttend };
  if (tight.st.canBunk > 0) return { ...common, kind: 'skip', subject: tight.abbr, n: tight.st.canBunk };
  return { ...common, kind: 'edge', subject: tight.abbr, n: 0 };
}

function svVerdictHTML(v, plain = false) {
  const hl = (n) => (plain ? String(n) : `<span class="sv-hl">${n}</span>`);
  const cls = (n) => svPlural(n, 'class', 'classes');
  const sj = (x) => (plain ? x : `<strong>${svEsc(x)}</strong>`);
  let head;
  let sub;
  if (v.rule === 'overall') {
    head = v.kind === 'skip' ? `Skip up to ${hl(v.n)} more ${cls(v.n)}`
      : v.kind === 'attend' ? `Attend ${hl(v.n)} more ${cls(v.n)}` : `Right on the line`;
    sub = v.warn
      ? `Warning: ${sj(v.warn.subject)} is below ${MIN_PERCENT}%, needs ${v.warn.n} more`
      : `Overall counts. Tightest subject: ${sj(v.tight.subject)}, ${v.tight.n} to spare`;
  } else {
    head = v.kind === 'attend' ? `Do not skip: ${sj(v.subject)} needs ${hl(v.n)} more ${cls(v.n)} to reach ${MIN_PERCENT}%`
      : v.kind === 'skip' ? `You can skip ${hl(v.n)} more ${cls(v.n)} in ${sj(v.subject)}`
      : `Do not skip: ${sj(v.subject)} is exactly at ${MIN_PERCENT}%`;
    sub = `Overall: ${v.overallLine}`;
  }
  return { head, sub };
}

/**
 * Toolbar badge, driven by the same verdict as the headline. Pure.
 * per-subject: red = count of subjects below the line; green = least-buffer skip count; amber 0 = no buffer.
 * overall: overall %, amber instead of green when any subject is below the line.
 */
function svBadge(input, rule = ATTENDANCE_RULE, opts = {}) {
  const v = svVerdict(input, rule);
  if (v.kind === 'none') return { text: '', color: '#6b7280', title: 'Vyasa Kit (Unofficial)' };
  const { head, sub } = svVerdictHTML(v, true);
  const note = Number.isFinite(opts.filteredFrom) ? `Filtered view on the portal: showing your last full read from ${svWhen(opts.filteredFrom)}. ` : '';
  const title = `${note}${head}. ${sub}`;
  // Muted (grey) while a filtered view is on screen: these are the last verified full numbers.
  if (note) return { text: svBadge(input, rule).text, color: '#6b7280', title };
  const GREEN = '#16a34a', AMBER = '#b45309', RED = '#dc2626';
  if (rule === 'overall') {
    const base = v.overall.status === 'safe' || v.overall.status === 'edge' ? GREEN : v.overall.status === 'warn' ? AMBER : RED;
    return { text: `${Math.floor(v.overall.pct)}%`, color: base === GREEN && v.belowCount > 0 ? AMBER : base, title };
  }
  if (v.belowCount > 0) return { text: String(v.belowCount), color: RED, title };
  return { text: String(v.n), color: v.n > 0 ? GREEN : AMBER, title };
}

const SV_STALE_MS = 10 * 60 * 1000;

/** The content script reports a filtered view; ignore the report once it has gone quiet for 10 minutes. */
const svViewFiltered = (v, now = Date.now()) => !!(v && v.filtered && Number.isFinite(v.at) && now - v.at < SV_STALE_MS);

function svRuleNote() {
  return `Rule: ${MIN_PERCENT}% ${ATTENDANCE_RULE === 'overall' ? 'overall' : 'per subject'} (confirmed)`;
}

/**
 * How old is the displayed data? `ts` is when these values were first read from the portal page.
 * Pure: pass `now` in tests. Stale = older than 10 minutes, since faculty save attendance instantly
 * and this extension only sees changes while the portal page is open.
 */
/** "14:32" for today, "15 Dec, 14:32" for another day. */
function svWhen(ts, now = Date.now()) {
  const d = new Date(ts);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

function svFreshness(ts, now = Date.now()) {
  if (!Number.isFinite(ts)) return { stale: true, label: 'Read time unknown · may be out of date' };
  const when = svWhen(ts, now);
  const stale = now - ts > SV_STALE_MS;
  return { stale, label: `Data read from the portal at ${when}${stale ? ' · may be out of date' : ''}` };
}

/** Verdict + ruler + subject rows. `subs` must already be sanitised and non-empty. */
function svReportHTML(subs, opts = {}) {
  const present = subs.reduce((a, s) => a + s.present, 0);
  const total = subs.reduce((a, s) => a + s.total, 0);
  const o = svStats(present, total);
  const rows = subs.map((s) => ({ s, st: svStats(s.present, s.total), abbr: svAbbr(s) }));
  const ORDER = { danger: 0, warn: 1, edge: 2, safe: 3 };
  rows.sort((a, b) => ORDER[a.st.status] - ORDER[b.st.status] || a.st.margin - b.st.margin);

  const worst = rows[0];
  const best = rows.reduce((a, b) => (b.st.margin > a.st.margin ? b : a));

  const { head, sub } = svVerdictHTML(svVerdict(subs));

  const callouts = [];
  if (worst.st.margin < 0) {
    callouts.push(`<li class="sv-call sv-s-${worst.st.status}">${svIcon(SV_STATUS[worst.st.status].icon, 16)}<span><strong>${svEsc(worst.abbr)}</strong> needs the most attention: attend ${-worst.st.margin} more</span></li>`);
  }
  if (best.st.margin > 0) {
    callouts.push(`<li class="sv-call sv-s-safe">${svIcon('check', 16)}<span><strong>${svEsc(best.abbr)}</strong> is the safest to skip: ${best.st.margin} to spare</span></li>`);
  }

  const swing = rows.reduce((a, b) => (svImpact(b.s.present, b.s.total).attend > svImpact(a.s.present, a.s.total).attend ? b : a));
  const sw = svImpact(swing.s.present, swing.s.total);
  if (sw.attend >= 0.05) {
    callouts.push(`<li class="sv-call sv-s-edge">${svIcon('chart', 16)}<span><strong>${svEsc(swing.abbr)}</strong> swings most: one class is ${svPts(sw.attend)} if attended, ${svPts(sw.miss)} if missed</span></li>`);
  }
  const costly = rows.reduce((a, b) => (svImpact(b.s.present, b.s.total).miss < svImpact(a.s.present, a.s.total).miss ? b : a));
  const cm = svImpact(costly.s.present, costly.s.total).miss;
  if (cm <= -0.05 && costly !== swing) {
    callouts.push(`<li class="sv-call sv-s-warn">${svIcon('triangle', 16)}<span><strong>${svEsc(costly.abbr)}</strong> is the costliest to miss: ${svPts(cm)} for a single class</span></li>`);
  }

  const items = rows.map((r) => ({ abbr: r.abbr, status: r.st.status, pos: rulerPos(r.st.pct) }));

  return `
    <section class="sv-verdict sv-s-${ATTENDANCE_RULE === 'overall' ? o.status : worst.st.status}" aria-label="Overall attendance">
      <div class="sv-verdict-top">
        <div>
          <h2 class="sv-verdict-head">${head}</h2>
          <p class="sv-verdict-sub">${sub}</p>
        </div>
        <div class="sv-overall-pct" aria-label="Overall ${o.pct} percent">${o.pct}<span>%</span></div>
      </div>
      <p class="sv-verdict-counts">${present} present of ${total} classes</p>
      ${svRulerHTML(items)}
      ${callouts.length ? `<ul class="sv-calls">${callouts.join('')}</ul>` : ''}
    </section>
    <div class="sv-section-hdr">
      <h2 class="sv-section-title">By subject</h2>
      <span class="sv-hint">Tap a subject to plan</span>
    </div>
    <ul class="sv-rows${opts.animate ? ' sv-enter' : ''}">${rows.map((r, i) => svRow(r.s, i)).join('')}</ul>
    <p class="sv-rule-note">${svRuleNote()}</p>`;
}

/** Positions/sizes go through CSSOM, not inline style attributes, so strict page CSPs can't block them. */
function svApplyWidths(root) {
  // Threshold positions for the CSS (axis gradient, 75% marks). Unitless; CSS multiplies by 1%.
  root.style.setProperty('--sv-p1', rulerPos(MIN_PERCENT - 10).toFixed(2));
  root.style.setProperty('--sv-p2', rulerPos(MIN_PERCENT).toFixed(2));
  root.style.setProperty('--sv-p3', rulerPos(MIN_PERCENT + 10).toFixed(2));
  root.style.setProperty('--sv-min', String(MIN_PERCENT));
  root.querySelectorAll('[data-cols]').forEach((el) => { el.style.gridTemplateColumns = el.dataset.cols.split(' ').map((x) => `${x}fr`).join(' '); });
  root.querySelectorAll('[data-w]').forEach((el) => { el.style.setProperty('--w', String(Number(el.dataset.w) / 100)); }); // bars scale from the left (transform), never animate width
  root.querySelectorAll('[data-l]').forEach((el) => { el.style.left = `${el.dataset.l}%`; });
  root.querySelectorAll('.sv-pin[data-t]').forEach((el) => { el.style.top = `${el.dataset.t}px`; });
  root.querySelectorAll('[data-h]').forEach((el) => { el.style.height = `${el.dataset.h}px`; });
  root.querySelectorAll('[data-i]').forEach((el) => { el.style.setProperty('--i', el.dataset.i); });
}

/** Open/closed + stepper value per subject, so a re-render can put them back. */
function svCaptureRows(root) {
  const state = {};
  root.querySelectorAll('.sv-row').forEach((r) => {
    const open = r.classList.contains('sv-open');
    const n = Number(r.dataset.n);
    if (open || n !== 1) state[r.dataset.k] = { open, n };
  });
  return state;
}

function svRestoreRows(root, state) {
  root.querySelectorAll('.sv-row').forEach((r) => {
    const st = state[r.dataset.k];
    if (!st) return;
    r.dataset.n = st.n;
    r.querySelector('.sv-n').innerHTML = `<b>${st.n}</b> ${svPlural(st.n, 'class', 'classes')}`;
    r.querySelector('.sv-results').innerHTML = svWhatIfHTML(Number(r.dataset.p), Number(r.dataset.t), st.n);
    if (st.open) {
      r.querySelector('.sv-row-btn').setAttribute('aria-expanded', 'true');
      r.querySelector('.sv-plan').hidden = false;
      r.classList.add('sv-open');
    }
  });
}

/** One delegated listener handles row expand + stepper. Safe to call once per container. */
function svBind(root) {
  if (root.__svBound) return;
  root.__svBound = true;
  root.addEventListener('click', (e) => {
    const toggle = e.target.closest('.sv-row-btn');
    const step = e.target.closest('.sv-step');
    const row = (toggle || step)?.closest('.sv-row');
    if (!row) return;

    if (toggle) {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      row.querySelector('.sv-plan').hidden = !open;
      row.classList.toggle('sv-open', open);
      return;
    }
    const n = Math.min(30, Math.max(1, Number(row.dataset.n) + Number(step.dataset.d)));
    row.dataset.n = n;
    row.querySelector('.sv-n').innerHTML = `<b>${n}</b> ${svPlural(n, 'class', 'classes')}`;
    row.querySelector('.sv-results').innerHTML = svWhatIfHTML(Number(row.dataset.p), Number(row.dataset.t), n);
  });
}

// ── Per-subject line, used by the course mode (modes.js) ───────────
function svSubjectLine(sub) {
  const st = svStats(sub.present, sub.total);
  const pts = `${sub.present} of ${sub.total} attended · ${st.pct}%`;
  const verdict = st.margin > 0
    ? `Can skip ${st.margin} more ${svPlural(st.margin, 'class', 'classes')}`
    : st.margin < 0
      ? `Attend ${-st.margin} more ${svPlural(-st.margin, 'class', 'classes')} to reach ${MIN_PERCENT}%`
      : `At ${MIN_PERCENT}%: no spare classes`;
  return { pts, verdict };
}

// ── Clear saved data ───────────────────────────────────────────────
/** Every storage key this extension owns. Clearing removes all of them. */
const SV_DATA_KEYS = ['svyasaAttendance', 'svyasaView', 'svyasaLedger', 'svyasaGuard', 'svyasaScores'];
/** "v1.1.7", read from the manifest so it can never drift from the real version. */
const svVersion = () => {
  try { return 'v' + chrome.runtime.getManifest().version; } catch (_) { return ''; }
};
const SV_EMPTY = { title: 'No saved data', hint: 'Open your attendance page to read it again.' };
const SV_CLEAR_NOTE = 'Clears the attendance data saved by this extension on this browser. It does not change anything on the portal. If you share this computer, log out of the portal and clear saved data when you are done. Clearing is a manual step: the extension cannot tell when a different student logs in.';

const SV_CLEAR_NOTE_SHORT = "Clears this extension's saved data on this browser only. If you share this computer, log out and clear it when done.";

/** The one clear action, used by both the popup and the panel. Listeners in every tab react to the removal. */
function svClearData() {
  const run = () => new Promise((resolve) => chrome.storage.local.remove(SV_DATA_KEYS, resolve));
  // same lock as ledger writes: a write that is already running finishes first, so it cannot land after the clear
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('svyasa-ledger', run) : run();
}

/** Two-step button: first click arms it, a second click within `delay` ms runs `clear`; otherwise it reverts. */
function svBindClear(btn, clear, opts = {}) {
  const { delay = 5000, setT = setTimeout, clearT = clearTimeout } = opts;
  const LABEL = 'Clear saved data';
  let timer = null;
  const disarm = () => { clearT(timer); timer = null; btn.textContent = LABEL; };
  btn.textContent = LABEL;
  btn.addEventListener('click', () => {
    if (timer === null) {
      btn.textContent = 'Click again to confirm';
      timer = setT(disarm, delay);
      return;
    }
    disarm();
    clear();
  });
}

/** After the data is cleared, the page must not write it straight back: blocked until a reload or an explicit Refresh. */
function svClearGate() {
  let blocked = false;
  return {
    isBlocked: () => blocked,
    // call with chrome.storage.onChanged `changes`; true if this was a clear (data key removed)
    onChange(changes) {
      const gone = changes && SV_DATA_KEYS.some((k) => changes[k] && changes[k].newValue === undefined && changes[k].oldValue !== undefined);
      if (gone) { blocked = true; return true; }
      return false;
    },
    release() { blocked = false; },
  };
}
